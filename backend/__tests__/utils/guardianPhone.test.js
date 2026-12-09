const { guardianFirstPhone } = require('../../utils/guardianPhone');

describe('알림톡 받을 번호', () => {
    test('학부모 번호가 하나라도 있으면 학생에게 보내지 않는다(대표 → 어머니 → 아버지)', () => {
        const student = '010-1111-1111';
        expect(guardianFirstPhone({ parent_phone: '010-2222-2222', mother_phone: '010-3333-3333' }, student)).toBe('010-2222-2222');
        expect(guardianFirstPhone({ parent_phone: null, mother_phone: '010-3333-3333', father_phone: '010-4444-4444' }, student)).toBe('010-3333-3333');
        expect(guardianFirstPhone({ parent_phone: '', mother_phone: null, father_phone: '010-4444-4444' }, student)).toBe('010-4444-4444');
    });

    test('학부모 번호가 하나도 없을 때만 학생, 학생도 없으면 null', () => {
        expect(guardianFirstPhone({ parent_phone: null }, '010-1111-1111')).toBe('010-1111-1111');
        expect(guardianFirstPhone({ parent_phone: '02-123' }, null)).toBeNull();
    });
});
