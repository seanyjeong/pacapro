const { isValidPhoneNumber } = require('./naverSens');

/**
 * 알림톡 받을 번호 — 학부모 번호가 하나라도 있으면 학부모에게(대표 학부모 → 어머니 → 아버지),
 * 학부모 번호가 하나도 없을 때만 학생에게.
 */
function guardianFirstPhone(row, studentPhone) {
    for (const phone of [row.parent_phone, row.mother_phone, row.father_phone, studentPhone]) {
        if (isValidPhoneNumber(phone)) return phone;
    }
    return null;
}

module.exports = { guardianFirstPhone };
