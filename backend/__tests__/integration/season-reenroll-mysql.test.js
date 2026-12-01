/**
 * 졸업·퇴원으로 끝난(is_cancelled) 시즌 등록을 다시 등록하는 일을 일회용 MySQL 8 에서 실제로 돌린다.
 * 끝난 등록은 지우고 새로 등록하며, 받은 돈 없이 취소된 같은 달 시즌비는 새 금액으로 다시 연다(운영처럼 학생·월·종류 고유 키).
 * RUN_MAX_ENGINE_MYSQL=1 TEST_MYSQL_PORT=<10000 이상 전용 포트> 일 때만 돈다. 운영 자격 증명·실제 학생 없음.
 */
const run = process.env.RUN_MAX_ENGINE_MYSQL === '1' ? describe : describe.skip;
jest.mock('../../config/database', () => global.__seasonReenrollMysql);
jest.mock('../../middleware/auth', () => ({
    verifyToken: (req, res, next) => { req.user = { academyId: 1, userId: 1, role: 'owner' }; next(); },
    checkPermission: () => (req, res, next) => next(),
    requireRole: () => (req, res, next) => next(),
}));
jest.mock('../../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const express = require('express');
const request = require('supertest');
const schema = require('./max-engine-schema.json');

const database = 'season_reenroll_mysql_test';
const TABLES = ['academies', 'academy_settings', 'students', 'student_payments', 'classes', 'seasons', 'student_seasons', 'consultations'];
const MIGRATIONS = ['20260930_add_student_prospect_status.mysql', '20261001_add_season_aftercare.mysql', '20261112_add_branches_and_student_class.mysql',
    '20261113_add_student_payment_branch.mysql', '20261118_add_season_branch.mysql'];
const koreaMonth = offset => {
    const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()).split('-').map(Number);
    return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7);
};

run('끝난 시즌 등록 다시 등록 — 실제 MySQL 8', () => {
    let admin, pool, app, month;
    beforeAll(async () => {
        const port = Number(process.env.TEST_MYSQL_PORT);
        if (!Number.isSafeInteger(port) || port < 10000) throw new Error('Dedicated TEST_MYSQL_PORT >=10000 required');
        const options = { host: '127.0.0.1', port, user: 'root', password: '', dateStrings: true, timezone: '+09:00' };
        admin = await mysql.createConnection(options);
        await admin.query(`DROP DATABASE IF EXISTS ${database}`);
        await admin.query(`CREATE DATABASE ${database} CHARACTER SET utf8mb4`);
        for (const table of TABLES) {
            const defs = schema[`paca.${table}`].map(([col, type, nullable]) => `\`${col}\` ${type} ${col === 'id' ? 'NOT NULL AUTO_INCREMENT PRIMARY KEY'
                : col === 'is_prorated' ? 'NOT NULL DEFAULT 0' : nullable === 'NO' ? 'NOT NULL' : 'NULL'}`);
            await admin.query(`CREATE TABLE ${database}.\`${table}\` (${defs.join(',')}) ENGINE=InnoDB`);
        }
        await admin.query(`USE ${database}`);
        for (const file of MIGRATIONS) {
            const sql = fs.readFileSync(path.join(__dirname, '../../migrations', file), 'utf8');
            for (const statement of sql.replace(/^--.*$/gm, '').split(';').filter(s => s.trim())) await admin.query(statement);
        }
        await admin.query('ALTER TABLE student_payments ADD UNIQUE KEY uq_student_month_type (student_id, `year_month`, payment_type)');
        pool = mysql.createPool({ ...options, database });
        global.__seasonReenrollMysql = pool;

        month = koreaMonth(2);
        await pool.query("INSERT INTO academies (id, owner_user_id, name, tuition_due_day) VALUES (1, 1, '합성 학원', 5)");
        await pool.query("INSERT INTO academy_settings (id, academy_id, tuition_due_day, settings) VALUES (1, 1, 5, '{}')");
        await pool.query(`INSERT INTO seasons (id, academy_id, season_name, season_type, non_season_end_date, season_start_date, season_end_date,
            operating_days, default_season_fee, season_monthly_policy, status) VALUES (30, 1, 'QA-정시', 'regular', ?, ?, ?, '[1,3,5]', 3700000, 'season_replaces_monthly', 'active')`,
        [`${month}-01`, `${month}-02`, `${month}-28`]);
        await pool.query(`INSERT INTO seasons (id, academy_id, season_name, season_type, non_season_end_date, season_start_date, season_end_date,
            operating_days, default_season_fee, season_monthly_policy, status) VALUES (31, 1, 'QA-다른시즌', 'regular', ?, ?, ?, '[1,3,5]', 3700000, 'season_replaces_monthly', 'active')`,
        [`${month}-01`, `${month}-02`, `${month}-28`]);
        app = express(); app.use(express.json());
        const seasons = express.Router(); require('../../routes/seasons/enroll')(seasons); app.use('/paca/seasons', seasons);
    });
    afterAll(async () => {
        await admin?.query(`DROP DATABASE IF EXISTS ${database}`);
        await pool?.end(); await admin?.end();
    });

    // 졸업으로 끝난 등록 + 정산으로 취소된 시즌비(운영 이인규 학생과 같은 모양)
    async function endedStudent(id, { billStatus = 'cancelled', paid = 0, endedEnrollment = true, status = 'active', seasonId = 30 } = {}) {
        await pool.query(`INSERT INTO students (id, academy_id, name, student_type, grade, admission_type, class_days, weekly_count,
            monthly_tuition, discount_rate, status, is_trial, time_slot, enrollment_date, payment_due_day)
            VALUES (?, 1, '합성', 'exam', '고3', 'regular', '[1,4]', 2, 300000, 0, ?, 0, 'evening', '2026-01-02', 5)`, [id, status]);
        await pool.query(`INSERT INTO student_seasons (student_id, season_id, season_fee, registration_date, payment_status, paid_amount,
            after_season_action, is_cancelled, cancellation_date) VALUES (?, ?, 3700000, ?, 'pending', 0, 'terminate', ?, ?)`,
        [id, seasonId, `${month}-01`, endedEnrollment ? 1 : 0, endedEnrollment ? `${month}-03` : null]);
        await pool.query(`INSERT INTO student_payments (student_id, academy_id, \`year_month\`, payment_type, season_id, base_amount, discount_amount,
            additional_amount, final_amount, paid_amount, due_date, payment_status, description, branch_id) VALUES (?, 1, ?, 'season', ?, 3700000, 0, 0, ?, ?, ?, ?, 'QA-정시 시즌비', 5)`,
        [id, month, seasonId, billStatus === 'cancelled' ? 0 : 3700000, paid, `${month}-07`, billStatus]);
    }
    const bills = async id => (await pool.query("SELECT id, final_amount, payment_status, notes, branch_id FROM student_payments WHERE student_id = ? AND payment_type = 'season'", [id]))[0];
    const enrollments = async id => (await pool.query('SELECT id, is_cancelled, season_fee FROM student_seasons WHERE student_id = ?', [id]))[0];
    const enroll = id => request(app).post('/paca/seasons/30/enroll').send({ student_id: id, season_fee: 3700000, registration_date: `${month}-02` });

    test('끝난 등록은 새 등록으로 바뀌고, 취소된 시즌비는 같은 청구가 3,700,000원 미납으로 다시 열린다', async () => {
        await endedStudent(1);
        const [before] = await bills(1);
        const res = await enroll(1);
        expect(res.status).toBe(201);
        const rows = await enrollments(1);
        expect(rows.map(row => [Number(row.is_cancelled), Number(row.season_fee)])).toEqual([[0, 3700000]]);
        expect(res.body.enrollment.id).toBe(rows[0].id);
        const after = await bills(1);
        expect(after.map(row => [row.id, Number(row.final_amount), row.payment_status])).toEqual([[before.id, 3700000, 'pending']]);
        expect(after[0].notes).toContain('시즌 다시 등록');
        expect(after[0].branch_id).toBeNull();
        const [[student]] = await pool.query('SELECT is_season_registered, current_season_id FROM students WHERE id = 1');
        expect([Number(student.is_season_registered), student.current_season_id]).toEqual([1, 30]);
    });

    test('끝난 등록이라도 시즌비를 낸 기록이 있으면 다시 청구하지 않고 막는다(아무것도 안 바뀜)', async () => {
        await endedStudent(2, { billStatus: 'paid', paid: 3700000 });
        const res = await enroll(2);
        expect(res.status).toBe(409);
        expect((await enrollments(2)).map(row => Number(row.is_cancelled))).toEqual([1]);
        expect((await bills(2)).map(row => [Number(row.final_amount), row.payment_status])).toEqual([[3700000, 'paid']]);
    });

    test('살아 있는 등록에 취소된 시즌비가 있으면 예전처럼 막는다(일부러 뺀 시즌비를 다시 청구하지 않는다)', async () => {
        await endedStudent(3, { endedEnrollment: false });
        const res = await enroll(3);
        expect(res.status).toBe(400);
        expect((await bills(3)).map(row => [Number(row.final_amount), row.payment_status])).toEqual([[0, 'cancelled']]);
    });

    test('졸업 상태 그대로면 다시 등록하지 않고 재원으로 먼저 바꾸라고 막는다(아무것도 안 바뀜)', async () => {
        await endedStudent(4, { status: 'graduated' });
        const res = await enroll(4);
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('재원으로');
        expect((await enrollments(4)).map(row => Number(row.is_cancelled))).toEqual([1]);
        expect((await bills(4)).map(row => [Number(row.final_amount), row.payment_status])).toEqual([[0, 'cancelled']]);
    });

    test('같은 달 다른 시즌의 취소된 시즌비는 다시 열지 않는다(면제 기록이 다른 시즌 청구로 섞이지 않음)', async () => {
        await endedStudent(5, { seasonId: 31 });
        const res = await enroll(5);
        expect(res.status).toBe(409);
        expect((await bills(5)).map(row => [Number(row.final_amount), row.payment_status])).toEqual([[0, 'cancelled']]);
        expect((await pool.query('SELECT season_id FROM student_seasons WHERE student_id = 5'))[0].map(row => row.season_id)).toEqual([31]);
    });
});
