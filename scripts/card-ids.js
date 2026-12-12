// scripts/card-ids.js
// Chuyển riftbound_id của Riftcodex thành mã in trên thẻ.
//
//   unl-121-219   → UNL-121      (thẻ thường)
//   unl-116a-219  → UNL-116a     (alternate art, giữ chữ thường như trên thẻ)
//   unl-229*-219  → UNL-229*     (signature)
//   sfd-t03       → SFD-T03      (token / rune / starter)
//   opp-183-298   → OGN-183-P    (thẻ promo: in mã của set gốc kèm "P")
//
// Thẻ promo (OPP, PR, JDG) không có mã set riêng trên thẻ: chúng in mã
// của set gốc, nhận ra qua tổng số thẻ ở cuối (298 = OGN, 221 = SFD, ...).

const PROMO_PREFIXES = new Set(['opp', 'pr', 'jdg']);

function parseRiftboundId(riftboundId) {
    const parts = String(riftboundId || '').toLowerCase().split('-');
    const prefix = parts[0] || '';
    let number = parts[1] || '';
    let total = parts[2] || '';
    // Một số ID không có tổng số thẻ ở cuối (token, rune...)
    if (!/^\d+$/.test(total)) total = '';
    return { prefix, number, total };
}

// Phần số: "116a" → "116a", "t03" → "T03", "sp1" → "SP1", "229*" → "229*"
function formatNumber(number) {
    const m = number.match(/^([a-z]*)(\d+)([a-z]*)(\*?)$/);
    if (!m) return number.toUpperCase();
    const [, lead, digits, tail, star] = m;
    return `${lead.toUpperCase()}${digits}${tail}${star}`;
}

// Ghép tổng số thẻ → mã set, từ các thẻ không phải promo (vd: 298 → OGN)
function buildTotalToSet(rawCards) {
    const map = {};
    for (const raw of rawCards) {
        const { prefix, total } = parseRiftboundId(raw.riftbound_id);
        if (prefix && total && !PROMO_PREFIXES.has(prefix) && !map[total]) {
            map[total] = prefix.toUpperCase();
        }
    }
    return map;
}

function printedId(riftboundId, totalToSet) {
    const { prefix, number, total } = parseRiftboundId(riftboundId);
    const num = formatNumber(number);
    if (PROMO_PREFIXES.has(prefix)) {
        const setCode = totalToSet[total] || prefix.toUpperCase();
        return `${setCode}-${num}-P`;
    }
    return `${prefix.toUpperCase()}-${num}`;
}

module.exports = { PROMO_PREFIXES, parseRiftboundId, buildTotalToSet, printedId };
