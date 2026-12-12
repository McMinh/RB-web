// scripts/fetch-cards.js
// Chạy: node scripts/fetch-cards.js

const fs = require('fs');
const path = require('path');
const https = require('https');
const { dedupeCards } = require('./dedupe-cards');

const API_BASE = 'https://api.riftcodex.com/cards';
const OUTPUT_PATH = path.join(__dirname, '..', 'data', 'cards.json');
const PAGE_SIZE = 100; // tối đa API cho phép
const DELAY = 150; // ms giữa các request

// ============================================
// HTTP GET
// ============================================
function httpGet(url) {
    return new Promise((resolve, reject) => {
        https.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                if (res.statusCode !== 200) {
                    return reject(new Error(`HTTP ${res.statusCode}`));
                }
                try { resolve(JSON.parse(data)); }
                catch (e) { reject(new Error(`JSON parse error: ${e.message}`)); }
            });
        }).on('error', reject);
    });
}

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

// ============================================
// FETCH TẤT CẢ THẺ TỪ RIFTCODEX
// ============================================
async function httpGetWithRetry(url, tries = 3) {
    for (let i = 1; ; i++) {
        try {
            return await httpGet(url);
        } catch (err) {
            if (i >= tries) throw err;
            console.log(`⚠️  ${err.message}, thử lại (${i}/${tries - 1})...`);
            await sleep(1000 * i);
        }
    }
}

async function fetchAllCards() {
    console.log('📡 Đang tải thẻ từ Riftcodex...');

    const allCards = [];
    let page = 1;
    let totalPages = 1;
    let total = 0;

    // Lỗi mạng sẽ dừng hẳn script (không ghi file),
    // để không bao giờ ghi đè cards.json bằng dữ liệu thiếu.
    while (page <= totalPages) {
        const url = `${API_BASE}?page=${page}&size=${PAGE_SIZE}`;
        process.stdout.write(`   Trang ${page}/${totalPages}... `);

        const data = await httpGetWithRetry(url);
        const items = data.items || [];
        totalPages = data.pages || totalPages;
        total = data.total || total;

        allCards.push(...items);
        console.log(`${items.length} thẻ (tổng: ${allCards.length})`);

        page++;
        await sleep(DELAY);
    }

    if (total && allCards.length !== total) {
        throw new Error(`API báo ${total} thẻ nhưng chỉ tải được ${allCards.length}`);
    }

    console.log(`\n✅ Đã tải ${allCards.length} thẻ\n`);
    return allCards;
}

// ============================================
// CHUẨN HÓA DỮ LIỆU
// ============================================
function normalizeCard(raw) {
    // === ID thẻ: giữ dấu * cho thẻ signature ===
    let id = raw.riftbound_id || raw.id || '';
    
    // Bước 1: Tách phần signature (trước dấu *)
    // "unl-229*-219" → ["unl-229", "-219"]
    // "unl-121-219"  → ["unl-121-219"]
    const starParts = id.split('*');
    const isSignature = starParts.length > 1;  // có dấu * → signature
    let baseId = starParts[0];                 // "unl-229"
    let suffix = starParts[1] || '';           // "-219"
    
    // Bước 2: Bỏ hậu tố -NNN ở cuối baseId nếu có
    // "unl-121-219" → "unl-121"
    // "unl-229"     → "unl-229" (không đổi)
    const parts = baseId.split('-');
    if (parts.length >= 3 && /^\d+$/.test(parts[parts.length - 1])) {
        baseId = parts.slice(0, -1).join('-');
    }
    
    // Bước 3: Uppercase
    baseId = baseId.toUpperCase();
    
    // Bước 4: Nếu là signature → thêm dấu * vào cuối
    id = isSignature ? `${baseId}*` : baseId;
    
    // === Domain ===
    let domain = raw.classification?.domain || [];
    if (!Array.isArray(domain)) domain = [domain];
    const domainStr = domain.length > 1 
        ? domain.join('/')
        : (domain[0] || '');
    
    return {
        id: id,
        name: raw.name || '',
        type: raw.classification?.type || '',
        supertype: raw.classification?.supertype || '',
        domain: domainStr,
        rarity: raw.classification?.rarity || '',
        set: raw.set?.label || '',
        energy: raw.attributes?.energy ?? null,
        might: raw.attributes?.might ?? null,
        power: raw.attributes?.power ?? null,
        text: raw.text?.plain || '',
        image: raw.media?.image_url || '',
        artist: raw.media?.artist || '',
        tcgplayerId: raw.tcgplayer_id ? parseInt(raw.tcgplayer_id) : null,
        collectorNumber: raw.collector_number ?? null,
        tags: raw.tags || [],
        isSignature: isSignature,
        isAlternateArt: raw.metadata?.alternate_art || false,
    };
}

// ============================================
// MAIN
// ============================================
(async () => {
    console.log('═══════════════════════════════════════');
    console.log('  RIFTBOUND CARD FETCHER');
    console.log('  Nguồn: Riftcodex API (miễn phí)');
    console.log('═══════════════════════════════════════\n');
    
    try {
        const rawCards = await fetchAllCards();
        
        if (rawCards.length === 0) {
            throw new Error('Không có thẻ nào được tải');
        }
        
        // Chuẩn hóa
        console.log('🔀 Đang chuẩn hóa dữ liệu...');
        const normalized = rawCards.map(normalizeCard);

        // Đảm bảo ID không trùng
        const { cards, dropped, renamed } = dedupeCards(normalized);
        console.log(`   Bỏ ${dropped} bản ghi trùng, đổi ${renamed} ID trùng`);
        
        // Chặn trường hợp API trả thiếu dữ liệu: không ghi đè nếu số thẻ giảm mạnh
        if (fs.existsSync(OUTPUT_PATH)) {
            const oldCount = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf8')).length;
            if (cards.length < oldCount * 0.95) {
                throw new Error(`Số thẻ giảm từ ${oldCount} xuống ${cards.length}, không ghi đè. ` +
                    `Kiểm tra lại API trước khi cập nhật.`);
            }
        }

        // Ghi file
        fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
        fs.writeFileSync(OUTPUT_PATH, JSON.stringify(cards, null, 2) + '\n');
        
        console.log(`💾 Đã lưu: ${OUTPUT_PATH}`);
        console.log(`📦 Tổng số thẻ: ${cards.length}\n`);
        
        // Thống kê theo set
        const sets = {};
        cards.forEach(c => { sets[c.set] = (sets[c.set] || 0) + 1; });
        console.log('📊 Phân bố theo set:');
        Object.entries(sets)
            .sort((a, b) => b[1] - a[1])
            .forEach(([set, count]) => console.log(`   ${set}: ${count}`));
        
        // Thẻ mẫu
        console.log('\n🔍 Thẻ mẫu:');
        console.log(JSON.stringify(cards[0], null, 2));
        
    } catch (err) {
        console.error('\n❌ Lỗi:', err.message);
        process.exit(1);
    }
})();