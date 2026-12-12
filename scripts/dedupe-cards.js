// scripts/dedupe-cards.js
// Đảm bảo mỗi thẻ trong data/cards.json có một ID duy nhất.
//
// Dùng trong fetch-cards.js, hoặc chạy riêng để sửa file hiện có:
//   node scripts/dedupe-cards.js

const fs = require('fs');
const path = require('path');

const CARDS_PATH = path.join(__dirname, '..', 'data', 'cards.json');

function groupById(cards) {
    const groups = new Map();
    for (const card of cards) {
        if (!groups.has(card.id)) groups.set(card.id, []);
        groups.get(card.id).push(card);
    }
    return groups;
}

function dedupeCards(cards) {
    // Bước 1: Bỏ bản ghi lặp hoàn toàn (cùng ID và cùng ảnh)
    const seen = new Set();
    let dropped = 0;
    const kept = cards.filter(c => {
        const key = `${c.id}|${c.image}`;
        if (seen.has(key)) { dropped++; return false; }
        seen.add(key);
        return true;
    });

    // Bước 2: Các bản in khác nhau nhưng trùng mã in.
    // Bản Metal thêm -M; các bản khác thêm -v2, -v3... theo thứ tự ảnh,
    // để ID không phụ thuộc thứ tự dữ liệu trả về.
    let renamed = 0;
    for (const group of groupById(kept).values()) {
        if (group.length === 1) continue;
        const base = group[0].id;
        const metal = group.filter(c => /\(Metal\)\s*$/i.test(c.name));
        metal.forEach(c => { c.id = `${base}-M`; renamed++; });
        const rest = group.filter(c => !metal.includes(c))
            .sort((a, b) => String(a.image).localeCompare(String(b.image)));
        rest.slice(1).forEach((c, i) => { c.id = `${base}-v${i + 2}`; renamed++; });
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
    console.log(`Bỏ bản ghi lặp: ${result.dropped}`);
    console.log(`Đổi ID để không trùng: ${result.renamed}`);
    console.log(`Sau: ${result.cards.length} thẻ, tất cả ID đều duy nhất`);
}
