// scripts/fetch-banlist.js
// Tải danh sách thẻ bị cấm (ban list) từ Rules Hub chính thức của Riot:
//   https://playriftbound.com/en-us/rules-hub/
// rồi ghi ra data/banned.json.
//
// Chạy: node scripts/fetch-banlist.js            (tải trang)
//       node scripts/fetch-banlist.js trang.html (đọc HTML đã lưu, để thử)
//       node scripts/fetch-banlist.js --offline  (không tải, chỉ gắn lại ID từ tên trong banned.json)
//
// Rules Hub có 2 bảng:
//   - "Constructed Format Legality": ban list Standard (1v1), cột Cards và Battlefields
//   - "2v2 Constructed Legality": ban list 2v2, có thêm cột Legends
// Mỗi ô ghi tên thẻ, mỗi tên một dòng (vd "Riven, Broken Blade").
//
// Ban áp dụng theo TÊN thẻ, nên mọi bản in (Alternate Art, Overnumbered, Signature)
// của thẻ đó đều bị cấm. Script tự tìm ID của mọi bản in trong data/cards.json.
//
// Sửa tay: thêm/bớt tên trong "names" của data/banned.json rồi chạy
//   node scripts/fetch-banlist.js --offline
// để cập nhật "ids". (Lần chạy tự động sau sẽ lấy lại theo trang của Riot.)

const fs = require('fs');
const path = require('path');
const https = require('https');

const RULES_HUB_URL = 'https://playriftbound.com/en-us/rules-hub/';
const DATA_DIR = path.join(__dirname, '..', 'data');
const CARDS_PATH = path.join(DATA_DIR, 'cards.json');
const OUTPUT_PATH = path.join(DATA_DIR, 'banned.json');

const STANDARD_HEADING = /^constructed format legality$/i;
const TWO_V_TWO_HEADING = /^2v2 constructed legality$/i;
const END_HEADING = /^core rules$/i;
const MAX_SECTION_LINES = 120;
const MIN_STANDARD_BANS = 5;   // ít hơn → coi như đọc trang lỗi, không ghi đè

// ============================================
// TẢI TRANG
// ============================================
function httpGetText(url, redirects = 5) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { headers: { 'User-Agent': 'RB-web ban list fetcher' } }, (res) => {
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
        req.setTimeout(60000, () => req.destroy(new Error('Hết thời gian chờ')));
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
// HTML → các dòng chữ
// ============================================
function decodeEntities(s) {
    return s
        .replace(/&nbsp;|&#160;/g, ' ')
        .replace(/&#x27;|&#39;|&rsquo;|&#8217;|&lsquo;/g, "'")
        .replace(/&quot;|&#34;/g, '"')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

function htmlToLines(html) {
    const text = html
        .replace(/<script[\s\S]*?<\/script>/gi, '\n')
        .replace(/<style[\s\S]*?<\/style>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/?(p|div|li|ul|ol|tr|td|th|table|thead|tbody|h[1-6]|section)\b[^>]*>/gi, '\n')
        .replace(/<[^>]+>/g, '');
    return decodeEntities(text).split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// Dự phòng: nếu HTML không có sẵn bảng, lấy mọi chuỗi trong __NEXT_DATA__
function nextDataLines(html) {
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) return [];
    const out = [];
    const walk = (node, depth) => {
        if (depth > 40 || node == null) return;
        if (typeof node === 'string') {
            const s = /<[a-z][\s\S]*>/i.test(node) ? htmlToLines(node) : node.split('\n');
            s.forEach(l => { l = decodeEntities(l).replace(/\s+/g, ' ').trim(); if (l) out.push(l); });
        } else if (Array.isArray(node)) node.forEach(v => walk(v, depth + 1));
        else if (typeof node === 'object') Object.values(node).forEach(v => walk(v, depth + 1));
    };
    walk(JSON.parse(m[1]), 0);
    return out;
}

// ============================================
// KHỚP TÊN TRONG BAN LIST VỚI THẺ
// ============================================
// "Riven, Broken Blade" / "Riven - Broken Blade (Alternate Art)" / "Draven Vanquisher" → "riven broken blade"
// Bỏ "The" ở đầu vì Riot ghi "Dreaming Tree" cho thẻ "The Dreaming Tree".
function nameKey(name) {
    return String(name || '')
        .replace(/\s*\((Signature|Overnumbered|Alternate Art)\)\s*$/i, '')
        .toLowerCase()
        .replace(/[’‘`]/g, "'")
        .replace(/[^a-z0-9']+/g, ' ')
        .trim()
        .replace(/^the /, '');
}

// Legend trong dữ liệu không có tên tướng: "Master Yi, Wuju Bladesman" là thẻ "Wuju Bladesman - Starter".
// Nên với Legend, so thêm phần sau dấu phẩy với tên Legend (bỏ phần " - ...").
function legendKey(card) {
    return nameKey(String(card.name || '').replace(/\s*\(.*\)\s*$/, '').split(' - ')[0]);
}

function buildMatcher(cards) {
    const byKey = new Map();
    const legendByKey = new Map();
    const add = (map, key, id) => {
        if (!key) return;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(id);
    };
    cards.forEach(c => {
        add(byKey, nameKey(c.name), c.id);
        if (c.type === 'Legend') add(legendByKey, legendKey(c), c.id);
    });
    // Trả về danh sách ID của mọi bản in khớp tên, hoặc [] nếu không khớp
    return (entry) => {
        const ids = byKey.get(nameKey(entry));
        if (ids) return ids;
        const comma = entry.indexOf(',');
        if (comma > 0) return legendByKey.get(nameKey(entry.slice(comma + 1))) || [];
        return legendByKey.get(nameKey(entry)) || [];
    };
}

// ============================================
// ĐỌC 1 BẢNG BAN LIST
// ============================================
const HEADER_LINES = /^(cards?|battlefields?|legends?|banned|name)$/i;

function looksLikeCardName(line) {
    return line.length <= 50 && !/[.:!?]$/.test(line) && !/^last updated/i.test(line) && !HEADER_LINES.test(line);
}

// Đọc từ dòng tiêu đề tới tiêu đề kế tiếp
function readSection(lines, start, endRe, match) {
    const names = [];
    const ids = [];
    const unmatched = [];
    let updated = null;
    for (let i = start + 1; i < lines.length && i <= start + MAX_SECTION_LINES; i++) {
        const line = lines[i];
        if (endRe.test(line) || STANDARD_HEADING.test(line) || TWO_V_TWO_HEADING.test(line)) break;
        const d = line.match(/last updated:?\s*([A-Za-z]+ \d{1,2}, \d{4})/i);
        if (d) { updated = updated || d[1]; continue; }
        if (!looksLikeCardName(line)) continue;
        const found = match(line);
        if (found.length) {
            if (!names.includes(line)) names.push(line);
            found.forEach(id => { if (!ids.includes(id)) ids.push(id); });
        } else {
            unmatched.push(line);
        }
    }
    return { names, ids, unmatched, updated };
}

// Một tiêu đề có thể xuất hiện nhiều lần (mục lục, menu...): chọn chỗ đọc được nhiều thẻ nhất
function bestSection(lines, headingRe, endRe, match) {
    let best = null;
    lines.forEach((line, i) => {
        if (!headingRe.test(line)) return;
        const s = readSection(lines, i, endRe, match);
        if (!best || s.ids.length > best.ids.length) best = s;
    });
    return best;
}

function parseBanList(html, cards) {
    const match = buildMatcher(cards);
    const tryLines = lines => ({
        standard: bestSection(lines, STANDARD_HEADING, TWO_V_TWO_HEADING, match),
        twoVTwo: bestSection(lines, TWO_V_TWO_HEADING, END_HEADING, match),
    });
    let result = tryLines(htmlToLines(html));
    if (!result.standard || result.standard.names.length < MIN_STANDARD_BANS) {
        result = tryLines(nextDataLines(html));
    }
    const { standard, twoVTwo } = result;
    if (!standard || standard.names.length < MIN_STANDARD_BANS) {
        throw new Error(`Chỉ đọc được ${standard ? standard.names.length : 0} thẻ bị cấm ở bảng Standard ` +
            '(trang Rules Hub đã đổi cấu trúc?). Không ghi đè data/banned.json.');
    }
    return { standard, twoVTwo };
}

// ============================================
// GHI FILE
// ============================================
function resolveIds(names, cards) {
    const match = buildMatcher(cards);
    const ids = [];
    const unmatched = [];
    names.forEach(n => {
        const found = match(n);
        if (!found.length) unmatched.push(n);
        found.forEach(id => { if (!ids.includes(id)) ids.push(id); });
    });
    return { ids, unmatched };
}

function writeBanned(data) {
    fs.writeFileSync(OUTPUT_PATH, JSON.stringify(data, null, 2) + '\n');
    console.log(`💾 Đã lưu: ${OUTPUT_PATH}`);
}

function report(label, names, ids, unmatched) {
    console.log(`\n🚫 ${label}: ${names.length} thẻ (${ids.length} bản in)`);
    names.forEach(n => console.log(`   - ${n}`));
    if (unmatched.length) {
        console.log(`⚠️  Không tìm thấy trong cards.json (có thể là thẻ promo hoặc tên viết khác): ${unmatched.join(' | ')}`);
    }
}

// Gắn lại ID theo tên đang có trong banned.json (khi cards.json có bản in mới, hoặc sau khi sửa tay)
function refreshIdsOffline(cards) {
    const old = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf8'));
    for (const key of ['standard', '2v2']) {
        if (!old[key]) continue;
        const { ids, unmatched } = resolveIds(old[key].names || [], cards);
        old[key].ids = ids;
        report(key, old[key].names || [], ids, unmatched);
    }
    writeBanned(old);
}

async function main(arg) {
    console.log('═══════════════════════════════════════');
    console.log('  RIFTBOUND BAN LIST');
    console.log('  Nguồn: Rules Hub chính thức của Riot');
    console.log('═══════════════════════════════════════\n');

    const cards = JSON.parse(fs.readFileSync(CARDS_PATH, 'utf8'));

    if (arg === '--offline') return refreshIdsOffline(cards);

    let html;
    try {
        console.log(`📡 Đang tải ${arg || RULES_HUB_URL}`);
        html = arg ? fs.readFileSync(arg, 'utf8') : await httpGetTextWithRetry(RULES_HUB_URL);
        const { standard, twoVTwo } = parseBanList(html, cards);

        // Bảng 2v2 gồm cả ban list Standard; nếu đọc thiếu thì vẫn chắc chắn có đủ phần Standard
        const tv = twoVTwo || { names: [], ids: [], unmatched: [], updated: null };
        const twoNames = [...tv.names];
        const twoIds = [...tv.ids];
        standard.ids.forEach(id => { if (!twoIds.includes(id)) twoIds.push(id); });

        report('Standard', standard.names, standard.ids, standard.unmatched);
        report('2v2', twoNames, twoIds, tv.unmatched);

        writeBanned({
            source: RULES_HUB_URL,
            updated: standard.updated || tv.updated || null,
            note: 'Ban áp dụng theo tên thẻ: mọi bản in (Alternate Art, Overnumbered, Signature) đều bị cấm. ' +
                '"names" ghi theo trang Riot; "ids" do scripts/fetch-banlist.js tự điền.',
            standard: { names: standard.names, ids: standard.ids },
            '2v2': { names: twoNames, ids: twoIds },
        });
    } catch (err) {
        // Vẫn gắn ID cho bản in mới theo danh sách cũ, rồi báo lỗi để thấy trong tab Actions
        if (fs.existsSync(OUTPUT_PATH)) {
            console.log('\n↩️  Dùng lại danh sách tên đã lưu, chỉ cập nhật ID:');
            refreshIdsOffline(cards);
        }
        throw err;
    }
}

module.exports = { nameKey, buildMatcher, parseBanList, htmlToLines };

if (require.main === module) {
    main(process.argv[2]).catch(err => {
        console.error('\n❌ Lỗi:', err.message);
        process.exit(1);
    });
}
