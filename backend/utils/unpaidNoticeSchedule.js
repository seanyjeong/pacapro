/**
 * 미납 알림톡 자동 발송 때 정하기 (이번 달 청구, 오늘 수업 있는 학생만 들어온다).
 *
 * 납부일은 학생 납부일이 먼저, 없으면 학원 납부일.
 * - 납부 안내: 납부일 전 마지막 수업일에 한 번(그 사이 수업이 없으면 납부일 지난 첫 수업일)
 * - 미납 알림: 납부일이 지난 뒤, 이 청구로 마지막 알림을 보낸 지 7일이 지났을 때만(주 1회)
 */

const OVERDUE_INTERVAL_DAYS = 7;

function noticeDueDay(studentDueDay, academyDueDay) {
    return Number(studentDueDay) || Number(academyDueDay) || 1;
}

// class_days 는 [1,3] 또는 [{ day: 1, timeSlot }] 모양
function classWeekdays(classDays) {
    let days = classDays;
    if (typeof days === 'string') {
        try { days = JSON.parse(days); } catch { return []; }
    }
    if (!Array.isArray(days)) return [];
    return days.map(day => Number(day && typeof day === 'object' ? day.day : day));
}

/**
 * @param {string} today 한국 날짜 YYYY-MM-DD
 * @param {number} dueDay noticeDueDay 결과
 * @param {*} classDays students.class_days
 * @param {number|null} daysSinceSent 이 청구로 마지막 보낸 알림에서 지난 날 수(없으면 null)
 * @returns {'notice'|'overdue'|null}
 */
function unpaidNoticeKind({ today, dueDay, classDays, daysSinceSent }) {
    const [year, month, date] = today.split('-').map(Number);
    const dueDate = Math.min(dueDay, new Date(Date.UTC(year, month, 0)).getUTCDate());

    if (daysSinceSent === null || daysSinceSent === undefined) {
        const weekdays = classWeekdays(classDays);
        for (let day = date + 1; day <= dueDate; day++) {
            if (weekdays.includes(new Date(Date.UTC(year, month - 1, day)).getUTCDay())) return null;
        }
        return 'notice';
    }
    if (date <= dueDate || Number(daysSinceSent) < OVERDUE_INTERVAL_DAYS) return null;
    return 'overdue';
}

module.exports = { noticeDueDay, unpaidNoticeKind };
