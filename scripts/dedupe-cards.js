// scripts/dedupe-cards.js
// Đảm bảo mỗi thẻ trong data/cards.json có một ID duy nhất.
//
// Dùng trong fetch-cards.js, hoặc chạy riêng để sửa file hiện có:
//   node scripts/dedupe-cards.js

const fs = require('fs');
const path = require('path');

const CARDS_PATH = path.join(__dirname, '..', 'data', 'cards.json');

// Bỏ dấu * ở cuối ID (dấu hiệu Signature)
function baseOf(id) {
    return id.replace(/\*$/, '');
}

// Gán ID theo loại bản in, dựa vào hậu tố trong tên thẻ
function variantId(card) {
    const base = baseOf(card.id);
    if (/\(Signature\)\s*$/i.test(card.name)) return `${base}*`;
    if (/\(Overnumbered\)\s*$/i.test(card.name)) return base;
    // Bản Metal in cùng mã với bản thường → thêm -M để phân biệt
    if (/\(Metal\)\s*$/i.test(card.name)) return `${card.id}-M`;
    return card.id;
}

function groupById(cards) {
    const groups = new Map();
    for (const card of cards) {
        if (!groups.has(card.id)) groups.set(card.id, []);
        groups.get(card.id).push(card);
    }
    return groups;
}

function dedupeCards(cards) {
    // Bước 1: Bỏ bản ghi trùng lặp mà API trả về (cùng ID, cùng nội dung,
    // một bản thiếu tcgplayerId). Hay gặp ở set Vendetta.
    const copies = new Set();
    for (const group of groupById(cards).values()) {
        if (group.length === 1) continue;
        const withTcg = group.filter(c => c.tcgplayerId);
        for (const card of group) {
            if (!card.tcgplayerId && withTcg.some(c => c.text === card.text)) {
                copies.add(card);
            }
        }
    }
    const kept = cards.filter(c => !copies.has(c));
    const dropped = copies.size;

    // Bước 2: Các bản in khác nhau nhưng trùng ID
    // (Signature / Overnumbered / Metal) → gán ID theo loại bản in.
    // Signature/Overnumbered thường đã khác nhau nhờ dấu * trong mã in.
    for (const group of groupById(kept).values()) {
        if (group.length === 1) continue;
        for (const card of group) {
            card.id = variantId(card);
            card.isSignature = card.id.endsWith('*');
        }
    }

    // Bước 3: Nếu vẫn còn trùng (vd: thẻ promo khác nhau cùng số),
    // thẻ có tcgplayerId nhỏ nhất giữ ID cũ, các thẻ khác thêm hậu tố
    // -<tcgplayerId>. Không phụ thuộc thứ tự API trả về, nên ID ổn định
    // giữa các lần tải.
    let renamed = 0;
    const tcgKey = c => c.tcgplayerId || Number.MAX_SAFE_INTEGER;
    for (const group of groupById(kept).values()) {
        if (group.length === 1) continue;
        const [, ...others] = [...group].sort((a, b) => tcgKey(a) - tcgKey(b));
        others.forEach((card, i) => {
            card.id = `${card.id}-${card.tcgplayerId || `v${i + 2}`}`;
            renamed++;
        });
    }

    // Kiểm tra lần cuối
    const ids = new Set();
    for (const card of kept) {
        if (ids.has(card.id)) throw new Error(`ID vẫn bị trùng: ${card.id}`);
        ids.add(card.id);
    }

    return { cards: kept, dropped, renamed };
}

module.exports = { dedupeCards };

if (require.main === module) {
    const cards = JSON.parse(fs.readFileSync(CARDS_PATH, 'utf8'));
    const result = dedupeCards(cards);
    fs.writeFileSync(CARDS_PATH, JSON.stringify(result.cards, null, 2) + '\n');
    console.log(`Trước: ${cards.length} thẻ`);
    console.log(`Bỏ bản ghi trùng: ${result.dropped}`);
    console.log(`Đổi ID để không trùng: ${result.renamed}`);
    console.log(`Sau: ${result.cards.length} thẻ, tất cả ID đều duy nhất`);
}
