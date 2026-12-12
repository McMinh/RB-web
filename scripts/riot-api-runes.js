// Thử API Riftbound chính thức của Riot (cần RIOT_API_KEY) để tìm ảnh cho
// các thẻ trong data/cards-supplement.json (vd: Rune Showcase VEN/UNL/SFD).
// Ghi báo cáo vào data/riot-api-report.json và điền ảnh/họa sĩ vào file bổ sung
// nếu tìm thấy. Không bao giờ in khóa API.
// Chạy tay: tab Actions → "Thử API Riot (ảnh Rune Showcase)" → Run workflow.
const fs = require('fs');
const path = require('path');

const KEY = (process.env.RIOT_API_KEY || '').trim().replace(/^["']|["']$/g, '');
const DATA = path.join(__dirname, '..', 'data');
const SUPP = path.join(DATA, 'cards-supplement.json');
const REPORT = path.join(DATA, 'riot-api-report.json');
const REGIONS = ['americas', 'europe', 'asia'];

async function main() {
    const report = { checkedAt: new Date().toISOString(), attempts: [] };
    if (!KEY) {
        report.error = 'RIOT_API_KEY trống';
        return finish(report);
    }

    // Chỉ ghi dạng khóa (không ghi khóa) để dò lỗi
    report.keyShape = { startsWithRGAPI: KEY.startsWith('RGAPI-'), length: KEY.length };

    // Gọi thử một API LoL đơn giản: khóa phát triển luôn dùng được ở đây.
    // Nếu cái này OK mà Riftbound lỗi thì khóa không có quyền Riftbound.
    try {
        const ctl = await fetch('https://na1.api.riotgames.com/lol/status/v4/platform-data', { headers: { 'X-Riot-Token': KEY } });
        report.controlLolStatus = ctl.status;
    } catch (err) {
        report.controlLolStatus = String(err.message || err);
    }

    let data = null;
    for (const region of REGIONS) {
        const url = `https://${region}.api.riotgames.com/riftbound/content/v1/contents?locale=en`;
        try {
            const res = await fetch(url, { headers: { 'X-Riot-Token': KEY } });
            const text = await res.text();
            report.attempts.push({ region, status: res.status, body: res.ok ? undefined : text.slice(0, 300) });
            if (res.ok) { data = JSON.parse(text); break; }
        } catch (err) {
            report.attempts.push({ region, error: String(err.message || err) });
        }
    }
    if (!data) return finish(report);

    const sets = data.sets || [];
    const allCards = sets.flatMap(s => (s.cards || []).map(c => ({ ...c, _set: s.name || s.id })));
    report.version = data.version;
    report.lastUpdated = data.lastUpdated;
    report.sets = sets.map(s => ({ id: s.id, name: s.name, cards: (s.cards || []).length }));
    report.cardKeys = allCards[0] ? Object.keys(allCards[0]).filter(k => k !== '_set') : [];
    report.sampleCard = allCards[0] || null;

    // Mọi thẻ Rune (để xem API có bản alt art không)
    const isRune = c => /rune/i.test(c.name || '') || /rune/i.test(JSON.stringify(c.type || c.cardType || ''));
    report.runes = allCards.filter(isRune).map(c => ({
        name: c.name, set: c._set, id: c.id, collectorNumber: c.collectorNumber,
        rarity: c.rarity, art: c.art,
        other: Object.fromEntries(Object.entries(c).filter(([k]) =>
            !['name', '_set', 'id', 'collectorNumber', 'rarity', 'art', 'description', 'text'].includes(k))),
    }));

    // Ghép với thẻ bổ sung: cùng tên rune, cùng set, ảnh khác với bản thường
    const supp = JSON.parse(fs.readFileSync(SUPP, 'utf8'));
    const prefix = { VEN: 'Vendetta', UNL: 'Unleashed', SFD: 'Spiritforged' };
    report.matches = [];
    for (const card of supp) {
        const setName = prefix[card.id.split('-')[0]];
        const base = card.name.replace(' (Alternate Art)', '');
        const cands = report.runes.filter(r =>
            (r.name || '').startsWith(base) && String(r.set || '').toLowerCase().includes(setName.toLowerCase()));
        const alt = cands.find(r => /alt|showcase|overnumber/i.test(JSON.stringify(r)) ) ||
                    (cands.length > 1 ? cands[cands.length - 1] : null);
        report.matches.push({ id: card.id, candidates: cands.length, picked: alt ? alt.art : null });
        if (alt && alt.art && alt.art.fullURL && !card.image) {
            card.image = alt.art.fullURL;
            card.artist = alt.art.artist || card.artist;
        }
    }
    fs.writeFileSync(SUPP, JSON.stringify(supp, null, 2) + '\n');
    finish(report);
}

function finish(report) {
    fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n');
    console.log('Lần thử:', JSON.stringify(report.attempts));
    console.log('Số set:', (report.sets || []).length, '| Rune:', (report.runes || []).length);
}

main().catch(err => { console.error(err.message); process.exit(1); });
