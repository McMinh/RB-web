// scripts/fetch-cards.js
// Tải toàn bộ thẻ từ thư viện thẻ chính thức của Riot:
//   https://playriftbound.com/en-us/card-gallery/
//
// Chạy: node scripts/fetch-cards.js
//
// Trang thư viện là một trang Next.js: toàn bộ danh sách thẻ nằm sẵn trong
// thẻ <script id="__NEXT_DATA__"> của HTML, nên chỉ cần tải 1 trang và đọc JSON.
//
// Lưu ý: thư viện chính thức không có thẻ promo (OPP, PR, Judge).

const fs = require('fs');
const path = require('path');
const https = require('https');
const { dedupeCards } = require('./dedupe-cards');

const GALLERY_URL = 'https://playriftbound.com/en-us/card-gallery/';
const DATA_DIR = path.join(__dirname, '..', 'data');
const OUTPUT_PATH = path.join(DATA_DIR, 'cards.json');
const OVERRIDES_PATH = path.join(DATA_DIR, 'card-overrides.json');
// Thẻ có thật nhưng thư viện chính thức chưa có (Rune Showcase của VEN, UNL, SFD; ảnh từ RiftAtlas và Face to Face Games).
// Được gộp vào sau dữ liệu chính thức; thẻ nào thư viện đã có thì dùng bản chính thức.
const SUPPLEMENT_PATH = path.join(DATA_DIR, 'cards-supplement.json');

// ============================================
// TẢI TRANG
// ============================================
function httpGetText(url, redirects = 5) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { headers: { 'User-Agent': 'RB-web card fetcher' } }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
                res.resume();
                return resolve(httpGetText(new URL(res.headers.location, url).href, redirects - 1));
            }
            let data = '';
            res.setEncoding('utf8');
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
                resolve(data);
            });
        });
        req.on('error', reject);
        req.setTimeout(90000, () => req.destroy(new Error('Hết thời gian chờ')));
    });
}

async function httpGetTextWithRetry(url, tries = 3) {
    for (let i = 1; ; i++) {
        try {
            return await httpGetText(url);
        } catch (err) {
            if (i >= tries) throw err;
            console.log(`⚠️  ${err.message}, thử lại (${i}/${tries - 1})...`);
            await new Promise(r => setTimeout(r, 2000 * i));
        }
    }
}

// ============================================
// ĐỌC DANH SÁCH THẺ TỪ __NEXT_DATA__
// ============================================
function extractNextData(html) {
    const m = html.match(/<script id="__NEXT_DATA__" type="application\/json"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) throw new Error('Không tìm thấy __NEXT_DATA__ (trang thư viện đã đổi cấu trúc?)');
    return JSON.parse(m[1]);
}

// Gom mọi danh sách có phần tử chứa "publicCode" (thẻ bài), bỏ trùng theo id
function findGalleryCards(nextData) {
    const found = new Map();
    const walk = (node, depth) => {
        if (!node || typeof node !== 'object' || depth > 15) return;
        if (Array.isArray(node)) {
            if (node.length && node[0] && typeof node[0] === 'object' && 'publicCode' in node[0]) {
                for (const c of node) if (c && c.id && !found.has(c.id)) found.set(c.id, c);
                return;
            }
            node.forEach(v => walk(v, depth + 1));
        } else {
            Object.values(node).forEach(v => walk(v, depth + 1));
        }
    };
    walk(nextData.props || nextData, 0);
    if (found.size === 0) throw new Error('Không tìm thấy thẻ nào trong __NEXT_DATA__');
    return [...found.values()];
}

// ============================================
// CHUẨN HÓA
// ============================================
const firstLabel = list => (Array.isArray(list) && list[0] ? list[0].label : '') || '';

function htmlToText(html) {
    if (!html || html === '<p>[NO TEXT]</p>') return '';
    return html
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>\s*<p>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
        .split('\n').map(l => l.trim()).filter(Boolean).join('\n');
}

// "UNL-116a/219" → { id: "UNL-116a", number: 116, total: 219, alt, signature, overnumbered }
function parsePublicCode(publicCode) {
    const [head, totalStr] = String(publicCode || '').split('/');
    const m = head.match(/^[A-Z0-9]+-([A-Z]*)(\d+)([a-z]*)(\*?)$/i);
    const total = totalStr ? parseInt(totalStr, 10) : null;
    if (!m) return { id: head, alt: false, signature: false, overnumbered: false };
    const [, prefix, num, letters, star] = m;
    const signature = star === '*';
    return {
        id: head,
        alt: letters.includes('a'),
        signature,
        overnumbered: !signature && !prefix && total != null && Number(num) > total,
    };
}

function normalizeCard(g) {
    const code = parsePublicCode(g.publicCode);
    const type = firstLabel(g.cardType?.type);
    const supertype = firstLabel(g.cardType?.superType);

    // Tên hiển thị: "Ahri - Alluring", kèm loại bản in
    let name = g.name || '';
    if (g.subtitle && supertype !== 'Signature') name = `${name} - ${g.subtitle}`;
    if (code.signature) name += ' (Signature)';
    else if (code.overnumbered) name += ' (Overnumbered)';
    else if (code.alt) name += ' (Alternate Art)';

    const text = [g.text?.richText?.body, g.effect?.richText?.body]
        .map(htmlToText).filter(Boolean).join('\n');
    const num = v => (v?.value?.id ?? null);

    return {
        id: code.id,
        name,
        type,
        supertype,
        domain: (g.domain?.values || []).map(d => d.label).join('/'),
        rarity: g.rarity?.value?.label || '',
        set: g.set?.value?.label || '',
        energy: num(g.energy),
        might: g.mightBonus ? null : num(g.might),
        power: num(g.power),
        text,
        image: g.cardImage?.url || '',
        artist: (g.illustrator?.values || []).map(a => a.label).filter(Boolean).join(', '),
        tcgplayerId: null,
        collectorNumber: g.collectorNumber ?? null,
        tags: g.tags?.tags || [],
        isSignature: code.signature,
        isAlternateArt: code.alt,
    };
}

// Thẻ không đưa vào danh sách
function isExcluded(card) {
    if (card.supertype === 'Token') return true;
    if (card.type === 'Rune' && card.rarity === 'Common') return true;
    return false;
}

// Sửa dữ liệu Riot bằng data/card-overrides.json.
// Mặc định chỉ điền ô trống, nên khi Riot bổ sung dữ liệu thì dữ liệu Riot được dùng.
// Thẻ có "force": true thì luôn ghi đè (dùng khi Riot ghi sai).
function applyOverrides(cards, overrides) {
    let filled = 0;
    cards.forEach(card => {
        const o = overrides[card.id];
        if (!o) return;
        Object.entries(o).forEach(([key, value]) => {
            if (key === 'force') return;
            if ((o.force || !card[key]) && card[key] !== value) { card[key] = value; filled++; }
        });
    });
    return filled;
}

function readJson(file, fallback) {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;
}

// ============================================
// MAIN
// ============================================
async function main(htmlFile) {
    console.log('═══════════════════════════════════════');
    console.log('  RIFTBOUND CARD FETCHER');
    console.log('  Nguồn: thư viện thẻ chính thức của Riot');
    console.log('═══════════════════════════════════════\n');

    // Cho phép đọc HTML đã lưu sẵn để thử: node scripts/fetch-cards.js trang.html
    console.log(`📡 Đang tải ${htmlFile || GALLERY_URL}`);
    const html = htmlFile ? fs.readFileSync(htmlFile, 'utf8') : await httpGetTextWithRetry(GALLERY_URL);

    const galleryCards = findGalleryCards(extractNextData(html));
    console.log(`✅ Tìm thấy ${galleryCards.length} thẻ trong thư viện\n`);

    // Bỏ thẻ không theo dõi: Token (Recruit, Sprite, Gold...) và Rune Common (rune cơ bản)
    const normalized = galleryCards.map(normalizeCard);
    const kept = normalized.filter(c => !isExcluded(c));
    console.log(`   Bỏ ${normalized.length - kept.length} thẻ Token và Rune Common`);

    const { cards, renamed } = dedupeCards(kept);
    if (renamed) console.log(`   Đổi ${renamed} ID trùng`);

    // Gộp thẻ bổ sung (không ghi đè thẻ thư viện chính thức đã có)
    const officialIds = new Set(cards.map(c => c.id));
    const supplement = readJson(SUPPLEMENT_PATH, []).filter(c => !officialIds.has(c.id));
    cards.push(...supplement);
    if (supplement.length) console.log(`   Thêm ${supplement.length} thẻ từ cards-supplement.json`);

    const filled = applyOverrides(cards, readJson(OVERRIDES_PATH, {}));
    if (filled) console.log(`   Sửa ${filled} ô theo card-overrides.json`);

    // Không ghi đè nếu số thẻ giảm mạnh (trang lỗi hoặc đổi cấu trúc)
    const old = readJson(OUTPUT_PATH, []);
    if (cards.length < old.length * 0.95) {
        throw new Error(`Số thẻ giảm từ ${old.length} xuống ${cards.length}, không ghi đè. ` +
            'Kiểm tra lại trang thư viện trước khi cập nhật.');
    }

    // Báo các ID cũ không còn (thẻ đã lưu với ID này sẽ hiện "Không rõ")
    const newIds = new Set(cards.map(c => c.id));
    const missing = old.map(c => c.id).filter(id => !newIds.has(id));
    if (missing.length) {
        console.log(`⚠️  ${missing.length} ID không còn trong dữ liệu mới: ${missing.join(', ')}`);
    }

    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(OUTPUT_PATH, JSON.stringify(cards, null, 2) + '\n');

    console.log(`💾 Đã lưu: ${OUTPUT_PATH}`);
    console.log(`📦 Tổng số thẻ: ${cards.length}\n`);

    const sets = {};
    cards.forEach(c => { sets[c.set] = (sets[c.set] || 0) + 1; });
    console.log('📊 Phân bố theo set:');
    Object.entries(sets)
        .sort((a, b) => b[1] - a[1])
        .forEach(([set, count]) => console.log(`   ${set}: ${count}`));
}

module.exports = { extractNextData, findGalleryCards, normalizeCard, parsePublicCode, isExcluded, applyOverrides };

if (require.main === module) {
    main(process.argv[2]).catch(err => {
        console.error('\n❌ Lỗi:', err.message);
        process.exit(1);
    });
}
