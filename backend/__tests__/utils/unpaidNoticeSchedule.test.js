const { noticeDueDay, unpaidNoticeKind } = require('../../utils/unpaidNoticeSchedule');

// 한 달 동안 수업 요일마다 자동 발송이 돈다고 보고, 실제로 나가는 날과 종류를 모은다
function simulateMonth(yearMonth, dueDay, classDays) {
    const [year, month] = yearMonth.split('-').map(Number);
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const weekdays = (typeof classDays === 'string' ? JSON.parse(classDays) : classDays).map(day => (typeof day === 'object' ? day.day : day));
    const sent = [];
    let lastSentDay = null;
    for (let day = 1; day <= last; day++) {
        if (!weekdays.includes(new Date(Date.UTC(year, month - 1, day)).getUTCDay())) continue;
        const today = `${yearMonth}-${String(day).padStart(2, '0')}`;
        const kind = unpaidNoticeKind({ today, dueDay, classDays, daysSinceSent: lastSentDay === null ? null : day - lastSentDay });
        if (kind) {
            sent.push([day, kind]);
            lastSentDay = day;
        }
    }
    return sent;
}

describe('미납 알림 자동 발송 때', () => {
    test('학생 납부일이 먼저, 없으면 학원 납부일, 둘 다 없으면 1일', () => {
        expect(noticeDueDay(10, 1)).toBe(10);
        expect(noticeDueDay(null, 5)).toBe(5);
        expect(noticeDueDay(null, null)).toBe(1);
    });

    test('수·토 수업, 납부일 10일 — 9일(수) 안내 한 번, 납부일 지나고 주 1회 미납 알림', () => {
        const classDays = [{ day: 3, timeSlot: 'evening' }, { day: 6, timeSlot: 'evening' }];
        expect(simulateMonth('2026-12', 10, classDays)).toEqual([
            [9, 'notice'], [16, 'overdue'], [23, 'overdue'], [30, 'overdue'],
        ]);
    });

    test('납부일에 수업이 있으면 그날 안내', () => {
        // 2026-12-10 은 목요일
        expect(simulateMonth('2026-12', 10, '[1,4]').slice(0, 2)).toEqual([[10, 'notice'], [17, 'overdue']]);
    });

    test('납부일이 1일이고 1일에 수업이 없으면 첫 수업일에 안내', () => {
        // 2026-12-01 은 화요일
        expect(simulateMonth('2026-12', 1, [3]).slice(0, 2)).toEqual([[2, 'notice'], [9, 'overdue']]);
    });

    test('납부일이 달 마지막 날보다 크면 마지막 날로 본다', () => {
        // 2027-02-28 은 일요일 — 26일(금) 안내, 3월로 넘어가면 다음 달 청구라 여기서 끝
        expect(simulateMonth('2027-02', 31, [5])).toEqual([[26, 'notice']]);
    });

    test('납부일 전에 이미 안내를 보냈으면 납부일까지 다시 보내지 않는다', () => {
        expect(unpaidNoticeKind({ today: '2026-12-10', dueDay: 10, classDays: [4], daysSinceSent: 8 })).toBeNull();
        expect(unpaidNoticeKind({ today: '2026-12-11', dueDay: 10, classDays: [5], daysSinceSent: 7 })).toBe('overdue');
    });
});
