// ============================================
// RIFTBOUND COLLECTION MANAGER
// ============================================

const STORAGE_KEY = 'riftbound_collection';            // id -> số lượng bản thường
const FOIL_KEY = 'riftbound_collection_foil';           // id -> số lượng bản foil (chỉ Common/Uncommon)
const FOIL_RARITIES = ['Common', 'Uncommon'];
// Set không có bản foil (theo mã đầu ID). Thêm mã vào đây nếu có set khác như vậy.
const NO_FOIL_SETS = ['OGS'];   // OGS = Proving Grounds
let cardDatabase = [];  // Toàn bộ database thẻ
let cardMap = {};       // id -> card object
let idMigration = {};   // ID cũ -> ID mới (mã in trên thẻ)
let cardIdLower = {};   // id viết thường -> id, để nhập không phân biệt hoa/thường
// Ban list (data/banned.json, lấy từ Rules Hub của Riot): ID của mọi bản in bị cấm
let bannedIds = new Set();      // cấm ở Standard (và cả 2v2)
let banned2v2Ids = new Set();   // chỉ cấm ở 2v2
let bannedUpdated = '';

// Phiên bản quy tắc ID. Tăng số này khi đổi ID thẻ, để bộ sưu tập đã lưu
// được chuyển sang ID mới đúng một lần.
const ID_VERSION_KEY = 'riftbound_ids_version';
const ID_VERSION = 2;   // 2 = mã in trên thẻ (vd: UNL-116a, OGN-183-P)

// ============================================
// KHỞI TẠO
// ============================================
document.addEventListener('DOMContentLoaded', async () => {
    document.body.style.overflow = '';
    await loadCardDatabase();
    await loadBanList();
    await loadIdMigration();
    migrateCollectionIds();
    removeExcludedCards();
    moveInvalidFoil();
    setupTabs();
    setupEventListeners();
    populateFilters();
    setupModal();
    renderCollection();
    renderStats();
    renderSearchResults();
    if (typeof initDecks === 'function') initDecks();   // deck.js
});

// ============================================
// LOAD DATABASE THẺ
// ============================================
async function loadCardDatabase() {
    try {
        const res = await fetch('data/cards.json');
        if (!res.ok) throw new Error('Không tải được data/cards.json');
        cardDatabase = await res.json();
        cardDatabase.forEach(c => {
            cardMap[c.id] = c;
            cardIdLower[c.id.toLowerCase()] = c.id;
        });
        console.log(`Đã tải ${cardDatabase.length} thẻ.`);
    } catch (err) {
        console.warn('Không tải được database thẻ:', err);
        console.warn('Bạn cần đặt file data/cards.json.');
        cardDatabase = [];
        cardMap = {};
    }
}

// ============================================
// BAN LIST
// ============================================
async function loadBanList() {
    try {
        const res = await fetch('data/banned.json', { cache: 'no-cache' });
        if (!res.ok) throw new Error('Không tải được data/banned.json');
        const data = await res.json();
        bannedIds = new Set(data.standard?.ids || []);
        banned2v2Ids = new Set((data['2v2']?.ids || []).filter(id => !bannedIds.has(id)));
        bannedUpdated = data.updated || '';
    } catch (err) {
        console.warn('Không tải được ban list:', err);
    }
}

// Tag "Banned" (Standard + 2v2) hoặc "Banned 2v2" (chỉ cấm ở 2v2)
function banTagHTML(id) {
    const when = bannedUpdated ? ` (cập nhật ${bannedUpdated})` : '';
    if (bannedIds.has(id)) return `<span class="tag tag-banned" title="Bị cấm ở Standard và 2v2${when}">Banned</span>`;
    if (banned2v2Ids.has(id)) return `<span class="tag tag-banned-2v2" title="Chỉ bị cấm ở 2v2${when}">Banned 2v2</span>`;
    return '';
}

// ============================================
// CHUYỂN ID CŨ SANG ID MỚI
// ============================================
async function loadIdMigration() {
    try {
        const res = await fetch('data/id-migration.json');
        if (res.ok) idMigration = await res.json();
    } catch (err) {
        console.warn('Không tải được data/id-migration.json:', err);
    }
}

// Chuyển bộ sưu tập đã lưu theo ID cũ sang ID mới, chỉ chạy một lần.
// Đổi tất cả cùng lúc (không đổi từng thẻ) vì có ID cũ trùng với ID mới
// của thẻ khác (vd: Signature/Overnumbered từng bị đảo).
function migrateCollectionIds() {
    const version = parseInt(localStorage.getItem(ID_VERSION_KEY)) || 1;
    if (version >= ID_VERSION) return;

    const collection = loadCollection();
    if (Object.keys(collection).length === 0) {
        // Chưa có thẻ nào: không có gì để chuyển, đánh dấu luôn là ID mới
        localStorage.setItem(ID_VERSION_KEY, String(ID_VERSION));
        return;
    }
    if (Object.keys(idMigration).length === 0) return;  // chưa tải được bảng chuyển đổi, để lần sau

    const migrated = {};
    let changed = 0;
    for (const [id, qty] of Object.entries(collection)) {
        const newId = idMigration[id] || id;
        if (newId !== id) changed++;
        migrated[newId] = (migrated[newId] || 0) + qty;
    }
    saveCollection(migrated);
    localStorage.setItem(ID_VERSION_KEY, String(ID_VERSION));
    if (changed) console.log(`Đã chuyển ${changed} thẻ sang ID mới.`);
}

// Thẻ đã bị bỏ khỏi danh sách thẻ (Token, Rune Common): xóa khỏi bộ sưu tập đã lưu (nếu có)
const REMOVED_CARD_IDS = [
    // Token
    'UNL-T01', 'UNL-T02', 'UNL-T03', 'UNL-T04', 'UNL-T05', 'UNL-T06', 'UNL-T07', 'UNL-T08',
    'SFD-T03', 'VEN-T04', 'OGN-271', 'OGN-272', 'OGN-273', 'OGN-274',
    // Rune Common
    'OGN-007', 'OGN-042', 'OGN-089', 'OGN-126', 'OGN-166', 'OGN-214',
    'VEN-R01', 'VEN-R02', 'VEN-R03', 'VEN-R04', 'VEN-R05', 'VEN-R06',
    'RAD-R01', 'RAD-R02', 'RAD-R03', 'RAD-R04', 'RAD-R05', 'RAD-R06',
];

function removeExcludedCards() {
    const collection = loadCollection();
    const foil = loadFoil();
    const found = REMOVED_CARD_IDS.filter(id => id in collection || id in foil);
    if (!found.length) return;
    found.forEach(id => { delete collection[id]; delete foil[id]; });
    saveCollection(collection);
    saveFoil(foil);
    console.log(`Đã bỏ ${found.length} thẻ không còn trong danh sách: ${found.join(', ')}`);
}

// Tìm ID chuẩn cho ID người dùng nhập (CSV, thêm tay):
// chấp nhận ID cũ và không phân biệt hoa/thường.
function resolveCardId(id) {
    if (cardMap[id]) return id;
    if (idMigration[id]) return idMigration[id];
    return cardIdLower[id.toLowerCase()] || id;
}

// ============================================
// LOCALSTORAGE
// ============================================
function loadCollection() {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
}

function saveCollection(collection) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(collection));
}

function loadFoil() {
    const raw = localStorage.getItem(FOIL_KEY);
    return raw ? JSON.parse(raw) : {};
}

function saveFoil(foil) {
    localStorage.setItem(FOIL_KEY, JSON.stringify(foil));
}

// Chỉ thẻ Common và Uncommon có bản foil riêng (Rare trở lên vốn đã là foil)
function canFoil(id) {
    if (NO_FOIL_SETS.includes(id.split('-')[0])) return false;
    return FOIL_RARITIES.includes(cardMap[id]?.rarity);
}

// Thẻ không có bản foil mà vẫn có số foil đã lưu: chuyển sang bản thường
function moveInvalidFoil() {
    const foil = loadFoil();
    const ids = Object.keys(foil).filter(id => cardMap[id] && !canFoil(id));
    if (!ids.length) return;
    const collection = loadCollection();
    ids.forEach(id => {
        collection[id] = (collection[id] || 0) + foil[id];
        delete foil[id];
    });
    saveCollection(collection);
    saveFoil(foil);
    console.log(`Đã chuyển số foil sang bản thường cho: ${ids.join(', ')}`);
}

// Mọi thẻ đang có, gộp bản thường và foil: [{ id, reg, foil, qty, card }]
function ownedEntries() {
    const reg = loadCollection();
    const foil = loadFoil();
    const ids = new Set([...Object.keys(reg), ...Object.keys(foil)]);
    return [...ids].map(id => {
        const r = reg[id] || 0, f = foil[id] || 0;
        return { id, reg: r, foil: f, qty: r + f, card: cardMap[id] || null };
    });
}

// ============================================
// TABS
// ============================================
function setupTabs() {
    document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            document.getElementById('tab-' + tab.dataset.tab).classList.add('active');
            window.scrollTo({ top: 0 });
        });
    });
}

// ============================================
// EVENT LISTENERS
// ============================================
function setupEventListeners() {
    // Collection
    document.getElementById('filter-collection').addEventListener('input', renderCollection);
    document.getElementById('sort-collection').addEventListener('change', renderCollection);
    document.getElementById('export-json').addEventListener('click', exportJSON);
    document.getElementById('export-csv').addEventListener('click', exportCSV);
    document.getElementById('clear-collection').addEventListener('click', clearCollection);

    // Đóng menu "Thao tác" sau khi chọn, hoặc khi bấm ra ngoài
    document.querySelectorAll('.menu').forEach(menu => {
        menu.querySelectorAll('.menu-item').forEach(b =>
            b.addEventListener('click', () => menu.removeAttribute('open')));
    });
    document.addEventListener('click', e => {
        document.querySelectorAll('.menu[open]').forEach(menu => {
            if (!menu.contains(e.target)) menu.removeAttribute('open');
        });
    });

    // Search: đổi bộ lọc thì quay về trang đầu
    const newSearch = () => { searchLimit = SEARCH_PAGE; renderSearchResults(); };
    document.getElementById('search-input').addEventListener('input', newSearch);
    document.getElementById('filter-set').addEventListener('change', newSearch);
    document.getElementById('filter-domain').addEventListener('change', newSearch);
    document.getElementById('filter-rarity').addEventListener('change', newSearch);
    document.getElementById('filter-type').addEventListener('change', newSearch);
    document.getElementById('load-more').addEventListener('click', () => {
        searchLimit += SEARCH_PAGE;
        renderSearchResults();
    });

    // Import
    document.getElementById('import-btn').addEventListener('click', handleImport);
    document.getElementById('manual-add').addEventListener('click', handleManualAdd);
    document.getElementById('download-template').addEventListener('click', downloadTemplate);
}

// ============================================
// RENDER COLLECTION
// ============================================
function renderCollection() {
    const owned = ownedEntries();
    const filter = document.getElementById('filter-collection').value.toLowerCase();
    const sortBy = document.getElementById('sort-collection').value;
    const container = document.getElementById('collection-list');
    const statsBar = document.getElementById('collection-stats');

    // Tổng số thẻ trên header (không phụ thuộc bộ lọc)
    const allQty = owned.reduce((s, e) => s + e.qty, 0);
    document.getElementById('header-count').innerHTML =
        `<strong>${allQty}</strong> thẻ · <strong>${owned.length}</strong> loại`;

    let entries = owned;

    // Filter
    if (filter) {
        entries = entries.filter(e =>
            e.id.toLowerCase().includes(filter) ||
            (e.card && e.card.name.toLowerCase().includes(filter))
        );
    }

    // Sort
    entries.sort((a, b) => {
        if (sortBy === 'quantity') return b.qty - a.qty;
        if (sortBy === 'domain') {
            const da = a.card?.domain || '';
            const db = b.card?.domain || '';
            return da.localeCompare(db);
        }
        if (sortBy === 'rarity') {
            const ra = a.card?.rarity || '';
            const rb = b.card?.rarity || '';
            return ra.localeCompare(rb);
        }
        const na = a.card?.name || a.id;
        const nb = b.card?.name || b.id;
        return na.localeCompare(nb);
    });

    // Stats
    const totalQty = entries.reduce((s, e) => s + e.qty, 0);
    const foilQty = entries.reduce((s, e) => s + e.foil, 0);
    const uniqueCount = entries.length;
    statsBar.innerHTML = `
        <div class="stat-item">
            <span class="stat-label">Loại thẻ</span>
            <span class="stat-value">${uniqueCount}</span>
        </div>
        <div class="stat-item">
            <span class="stat-label">Tổng số thẻ</span>
            <span class="stat-value">${totalQty}</span>
        </div>
        ${foilQty ? `<div class="stat-item">
            <span class="stat-label">Foil ✨</span>
            <span class="stat-value">${foilQty}</span>
        </div>` : ''}
    `;

    // Render
    if (entries.length === 0) {
        container.innerHTML = filter
            ? `<div class="empty">Không có thẻ nào khớp “${escapeHTML(filter)}”.</div>`
            : `<div class="empty">Bộ sưu tập trống. Vào tab <strong>Tìm thẻ</strong> hoặc <strong>Import</strong> để thêm thẻ.</div>`;
        return;
    }

    container.innerHTML = entries.map(e => cardHTML(e.card, e.id, e.reg, e.foil)).join('');
    // Sự kiện click được xử lý tập trung ở cuối file (event delegation)
}

// ============================================
// HTML CHO 1 CARD
// ============================================
function cardHTML(card, id, reg, foil) {
    const qty = reg + foil;
    const name = card?.name || id;
    const domain = card?.domain || '';
    const rarity = card?.rarity || '';
    const type = card?.type || '';
    const image = card?.image || '';

    // Tags (Banned đứng đầu cho dễ thấy)
    const tags = [];
    const ban = banTagHTML(id);
    if (ban) tags.push(ban);
    if (domain) {
        domain.split('/').forEach(d => {
            if (d) tags.push(`<span class="tag domain-${d}">${d}</span>`);
        });
    }
    if (rarity) tags.push(`<span class="tag rarity-${rarity}">${rarity}</span>`);
    if (type) tags.push(`<span class="tag">${escapeHTML(type)}</span>`);

    // Ảnh hoặc placeholder
    const imageHTML = image
        ? `<img src="${escapeHTML(image)}" 
                alt="${escapeHTML(name)}" 
                loading="lazy"
                data-card-id="${escapeHTML(id)}"
                class="card-thumb${isLandscape(image) ? ' rotated' : ''}"
                onload="fitOrientation(this)"
                onerror="this.parentElement.innerHTML='<div class=\\'card-image-placeholder\\'>🃏</div>'">`
        : `<div class="card-image-placeholder">🃏</div>`;

    const actionsHTML = qtyControls(id, reg, foil, false);
    const badges = qty > 0
        ? `<div class="card-badges">
                <div class="card-qty-badge">${qty}</div>
                ${foil > 0 ? `<div class="card-foil-badge" title="Foil">✨${foil}</div>` : ''}
            </div>`
        : '';

    return `
        <div class="card-item" data-card-id="${escapeHTML(id)}">
            <div class="card-image">
                ${imageHTML}
                ${badges}
            </div>
            <div class="card-body">
                <div class="card-name" title="${escapeHTML(name)}">${escapeHTML(name)}</div>
                <div class="card-id">${escapeHTML(id)}</div>
                <div class="card-meta">${tags.join('')}</div>
                ${actionsHTML}
            </div>
        </div>
    `;
}

// ============================================
// NÚT THÊM/BỚT (to, dễ bấm trên điện thoại)
// Thẻ Common/Uncommon có 2 hàng: bản thường và bản foil.
// ============================================
function qtyControls(id, reg, foil, inModal) {
    const safeId = escapeHTML(id);
    const qty = reg + foil;
    const delBtn = `<button data-action="del" data-id="${safeId}" class="qty-btn btn-del" aria-label="Xóa">🗑️${inModal ? ' Xóa hết' : ''}</button>`;

    if (!canFoil(id)) {
        if (qty === 0) {
            return `<div class="card-actions">
                <button data-action="inc" data-id="${safeId}" class="btn-add">＋ ${inModal ? 'Thêm vào bộ sưu tập' : 'Thêm'}</button>
            </div>`;
        }
        // Thẻ không có foil riêng: gộp mọi số lượng vào bản thường
        return `<div class="card-actions">
                <button data-action="dec" data-id="${safeId}" class="qty-btn" aria-label="Giảm">−</button>
                <span class="qty-display">${qty}</span>
                <button data-action="inc" data-id="${safeId}" class="qty-btn" aria-label="Tăng">+</button>
                ${delBtn}
            </div>`;
    }

    // Chưa có: chọn thêm bản thường hay bản foil
    if (qty === 0) {
        return `<div class="card-actions">
                <button data-action="inc" data-id="${safeId}" class="btn-add">＋ Thường</button>
                <button data-action="inc" data-foil="1" data-id="${safeId}" class="btn-add btn-add-foil">＋ Foil ✨</button>
            </div>`;
    }

    const row = (label, n, isFoil) => `
            <div class="card-actions variant-row${isFoil ? ' is-foil' : ''}">
                <span class="variant-label">${label}</span>
                <button data-action="dec" ${isFoil ? 'data-foil="1"' : ''} data-id="${safeId}" class="qty-btn" aria-label="Giảm ${label}">−</button>
                <span class="qty-display">${n}</span>
                <button data-action="inc" ${isFoil ? 'data-foil="1"' : ''} data-id="${safeId}" class="qty-btn" aria-label="Tăng ${label}">+</button>
            </div>`;
    return `<div class="variant-rows">
            ${row('Thường', reg, false)}
            ${row('✨ Foil', foil, true)}
            ${inModal ? `<div class="card-actions">${delBtn}</div>` : ''}
        </div>`;
}

// ============================================
// THAY ĐỔI SỐ LƯỢNG
// foil = true: đổi số bản foil; ngược lại đổi bản thường.
// delta = -9999: xóa thẻ khỏi bộ sưu tập (cả bản thường và foil).
// ============================================
function changeQty(id, delta, foil = false) {
    const collection = loadCollection();
    const foilColl = loadFoil();

    if (delta === -9999) {
        delete collection[id];
        delete foilColl[id];
    } else {
        const target = foil ? foilColl : collection;
        const newQty = (target[id] || 0) + delta;
        if (newQty <= 0) delete target[id];
        else target[id] = newQty;
    }

    saveCollection(collection);
    saveFoil(foilColl);
    renderAll();
}

function renderAll() {
    renderCollection();
    renderSearchResults();
    renderStats();
    if (typeof renderDeck === 'function') renderDeck();   // cập nhật thẻ thiếu trong tab Deck
}

// ============================================
// XÓA HẾT
// ============================================
function clearCollection() {
    if (!confirm('Bạn có chắc muốn xóa toàn bộ bộ sưu tập?')) return;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(FOIL_KEY);
    localStorage.setItem(ID_VERSION_KEY, String(ID_VERSION));
    renderAll();
}

// ============================================
// EXPORT
// ============================================
function exportJSON() {
    // qty = bản thường, foil = bản foil
    const data = ownedEntries().map(e => ({
        id: e.id, qty: e.reg, foil: e.foil, card: e.card
    }));
    downloadFile(JSON.stringify(data, null, 2), 'collection.json', 'application/json');
}

function exportCSV() {
    // quantity = bản thường, foil_quantity = bản foil
    const lines = ['card_id,quantity,foil_quantity,name,domain,rarity'];
    for (const e of ownedEntries()) {
        const c = e.card;
        const name = (c?.name || '').replace(/"/g, '""');
        const domain = c?.domain || '';
        const rarity = c?.rarity || '';
        lines.push(`${e.id},${e.reg},${e.foil},"${name}",${domain},${rarity}`);
    }
    downloadFile(lines.join('\n'), 'collection.csv', 'text/csv;charset=utf-8');
}

function downloadFile(content, filename, type) {
    const blob = new Blob(['\uFEFF' + content], { type });  // BOM cho UTF-8
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

// ============================================
// SEARCH
// ============================================
const SEARCH_PAGE = 60;      // số thẻ hiện mỗi lần (bấm "Xem thêm" để hiện tiếp)
let searchLimit = SEARCH_PAGE;

function renderSearchResults() {
    const q = document.getElementById('search-input').value.toLowerCase().trim();
    const set = document.getElementById('filter-set').value;
    const domain = document.getElementById('filter-domain').value;
    const rarity = document.getElementById('filter-rarity').value;
    const type = document.getElementById('filter-type').value;
    const container = document.getElementById('search-results');
    const countEl = document.getElementById('search-count');
    const moreBtn = document.getElementById('load-more');

    // Lấy bộ sưu tập để check số lượng thực tế
    const collection = loadCollection();
    const foilColl = loadFoil();

    const results = cardDatabase.filter(c => {
        if (q && !c.name.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) return false;
        if (set && c.set !== set) return false;
        if (domain && !c.domain.split('/').map(d => d.trim()).includes(domain)) return false;
        if (rarity && c.rarity !== rarity) return false;
        if (type && !matchesType(c, type)) return false;
        return true;
    });

    if (results.length === 0) {
        countEl.textContent = '';
        moreBtn.hidden = true;
        container.innerHTML = `<div class="empty">Không tìm thấy thẻ nào.</div>`;
        return;
    }

    // Chỉ hiện từng phần để trang không bị lag
    const display = results.slice(0, searchLimit);
    countEl.textContent = `Hiện ${display.length} / ${results.length} thẻ`;
    container.innerHTML = display.map(c => cardHTML(c, c.id, collection[c.id] || 0, foilColl[c.id] || 0)).join('');

    const left = results.length - display.length;
    moreBtn.hidden = left <= 0;
    moreBtn.textContent = `Xem thêm (${left} thẻ)`;
    // Sự kiện click được xử lý tập trung ở cuối file (event delegation)
}

// ============================================
// IMPORT CSV
// ============================================
function handleImport() {
    const file = document.getElementById('csv-file').files[0];
    if (!file) {
        alert('Vui lòng chọn file CSV.');
        return;
    }

    const replace = document.getElementById('import-replace').checked;
    const reader = new FileReader();
    const log = document.getElementById('import-log');

    reader.onload = (e) => {
        let text = e.target.result;
        // Bỏ BOM
        if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

        const lines = text.split(/\r?\n/).filter(l => l.trim());
        let collection = replace ? {} : loadCollection();
        let foilColl = replace ? {} : loadFoil();

        let imported = 0, totalQty = 0, errors = 0;
        let logLines = [];
        let foilCol = -1;   // cột số bản foil, nếu header có (foil_quantity / foil)

        lines.forEach((line, idx) => {
            line = line.trim();
            if (!line || line.startsWith('#')) return;

            // Bỏ header
            if (idx === 0) {
                const header = parseCSVLine(line).map(h => h.trim().toLowerCase());
                if (['card_id', 'id', 'cardid', 'mã thẻ'].includes(header[0])) {
                    foilCol = header.findIndex(h => ['foil_quantity', 'foil_qty', 'foil'].includes(h));
                    logLines.push('⏭️  Bỏ qua header');
                    return;
                }
            }

            const fields = parseCSVLine(line);
            if (fields.length < 2) {
                errors++;
                logLines.push(`❌ Dòng ${idx + 1}: thiếu cột`);
                return;
            }

            const id = resolveCardId(fields[0].trim());
            const foilQty = foilCol >= 0 ? (parseInt(fields[foilCol]) || 0) : 0;
            // Có cột foil thì quantity có thể là 0 (chỉ có bản foil)
            let qty = parseInt(fields[1].trim());
            if (isNaN(qty)) qty = foilCol >= 0 ? 0 : 1;

            if (!id) {
                errors++;
                logLines.push(`❌ Dòng ${idx + 1}: card_id trống`);
                return;
            }

            // Thẻ không phải Common/Uncommon: tính foil vào bản thường
            let reg = qty, foil = foilQty;
            if (foil && !canFoil(id)) { reg += foil; foil = 0; }
            if (reg > 0) collection[id] = (collection[id] || 0) + reg;
            if (foil > 0) foilColl[id] = (foilColl[id] || 0) + foil;
            imported++;
            totalQty += reg + foil;
            logLines.push(`✅ ${id} × ${reg}${foil ? ` + ${foil} foil ✨` : ''}`);
        });

        saveCollection(collection);
        saveFoil(foilColl);
        renderAll();

        logLines.push('');
        logLines.push(`=== KẾT QUẢ ===`);
        logLines.push(`Thành công: ${imported} dòng`);
        logLines.push(`Tổng số thẻ: ${totalQty}`);
        logLines.push(`Lỗi: ${errors}`);

        log.textContent = logLines.join('\n');
    };

    reader.readAsText(file, 'UTF-8');
}

function parseCSVLine(line) {
    const result = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') {
            if (inQuotes && line[i + 1] === '"') {
                field += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (c === ',' && !inQuotes) {
            result.push(field);
            field = '';
        } else {
            field += c;
        }
    }
    result.push(field);
    return result;
}

// ============================================
// MANUAL ADD
// ============================================
function handleManualAdd() {
    const id = resolveCardId(document.getElementById('manual-id').value.trim());
    const qty = parseInt(document.getElementById('manual-qty').value) || 1;
    if (!id) return alert('Nhập Card ID');

    // Bản foil chỉ áp dụng cho Common/Uncommon
    const foil = document.getElementById('manual-foil').checked && canFoil(id);
    const target = foil ? loadFoil() : loadCollection();
    target[id] = (target[id] || 0) + qty;
    if (foil) saveFoil(target); else saveCollection(target);
    renderAll();

    document.getElementById('manual-id').value = '';
    document.getElementById('manual-qty').value = 1;
}

// ============================================
// DOWNLOAD TEMPLATE
// ============================================
function downloadTemplate() {
    const csv = `card_id,quantity,foil_quantity,note
UNL-060,1,0,Ví dụ
OGN-001,2,1,"Ví dụ: 2 bản thường, 1 bản foil"
`;
    downloadFile(csv, 'template.csv', 'text/csv;charset=utf-8');
}

// ============================================
// STATS
// ============================================
function renderStats() {
    const container = document.getElementById('stats-content');

    const owned = ownedEntries();
    const entries = owned.map(e => [e.id, e.qty]);
    const foilTotal = owned.reduce((s, e) => s + e.foil, 0);
    if (entries.length === 0) {
        container.innerHTML = `<div class="empty">Chưa có dữ liệu.</div>`;
        return;
    }

    const byDomain = {};
    const byRarity = {};
    const byType = {};
    let total = 0;
    let unknown = 0;

    for (const [id, qty] of entries) {
        total += qty;
        const c = cardMap[id];
        if (!c) { unknown += qty; continue; }
        byDomain[c.domain || 'Unknown'] = (byDomain[c.domain || 'Unknown'] || 0) + qty;
        byRarity[c.rarity || 'Unknown'] = (byRarity[c.rarity || 'Unknown'] || 0) + qty;
        byType[c.type || 'Unknown'] = (byType[c.type || 'Unknown'] || 0) + qty;
    }

    container.innerHTML = `
        <div class="panel">
            <h2>Tổng quan</h2>
            <div class="stats-bar">
                <div class="stat-item"><span class="stat-label">Tổng thẻ</span><span class="stat-value">${total}</span></div>
                <div class="stat-item"><span class="stat-label">Loại thẻ</span><span class="stat-value">${entries.length}</span></div>
                <div class="stat-item"><span class="stat-label">Không rõ</span><span class="stat-value">${unknown}</span></div>
                <div class="stat-item"><span class="stat-label">Foil ✨</span><span class="stat-value">${foilTotal}</span></div>
            </div>
        </div>

        <div class="panel">
            <h2>Theo Domain</h2>
            ${renderBarChart(byDomain, total)}
        </div>

        <div class="panel">
            <h2>Theo Rarity</h2>
            ${renderBarChart(byRarity, total)}
        </div>

        <div class="panel">
            <h2>Theo Type</h2>
            ${renderBarChart(byType, total)}
        </div>
    `;
}

function renderBarChart(data, total) {
    const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
    return entries.map(([key, val]) => {
        const pct = total ? (val / total * 100).toFixed(1) : 0;
        return `
            <div class="bar-row">
                <div class="bar-head">
                    <span>${escapeHTML(key)}</span>
                    <span>${val} (${pct}%)</span>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width: ${pct}%"></div></div>
            </div>
        `;
    }).join('');
}

// ============================================
// ẢNH NẰM NGANG (Battlefield)
// Ảnh ngang được xoay thành dọc bằng CSS (class "rotated").
// Hướng xoay chỉnh ở biến --landscape-rotate trong style.css.
// ============================================

// Đoán từ kích thước trong URL ảnh (vd: ...-1039x744.png) để xoay ngay, không bị nháy
function isLandscape(url) {
    const m = String(url || '').match(/-(\d+)x(\d+)\.\w+(\?|$)/);
    return !!m && Number(m[1]) > Number(m[2]);
}

// Kiểm tra lại bằng kích thước thật sau khi ảnh tải xong
function fitOrientation(img) {
    if (img.naturalWidth && img.naturalHeight) {
        img.classList.toggle('rotated', img.naturalWidth > img.naturalHeight);
    }
}

// ============================================
// UTIL
// ============================================
function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// ============================================
// SINH DROPDOWN TỰ ĐỘNG TỪ DỮ LIỆU
// ============================================
function populateFilters() {
    const domains = new Set();
    const rarities = new Set();
    const sets = [];
    
    cardDatabase.forEach(card => {
        // Domain có thể là "Fury" hoặc "Fury/Order"
        if (card.domain) {
            card.domain.split('/').forEach(d => {
                if (d) domains.add(d.trim());
            });
        }
        if (card.rarity) rarities.add(card.rarity);
        if (card.set && !sets.includes(card.set)) sets.push(card.set);
    });
    
    // Sắp xếp
    const domainList = [...domains].sort();
    const rarityList = [...rarities].sort();
    
    // Fill dropdown Set (theo thứ tự trong dữ liệu)
    const setSelect = document.getElementById('filter-set');
    setSelect.innerHTML = '<option value="">Set</option>';
    sets.forEach(name => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        setSelect.appendChild(opt);
    });

    // Fill dropdown Domain
    const domainSelect = document.getElementById('filter-domain');
    domainSelect.innerHTML = '<option value="">Domain</option>';
    domainList.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d;
        opt.textContent = d;
        domainSelect.appendChild(opt);
    });
    
    // Fill dropdown Rarity
    const raritySelect = document.getElementById('filter-rarity');
    raritySelect.innerHTML = '<option value="">Rarity</option>';
    rarityList.forEach(r => {
        const opt = document.createElement('option');
        opt.value = r;
        opt.textContent = r;
        raritySelect.appendChild(opt);
    });

    // Fill dropdown Type (thứ tự cố định, chỉ hiện loại có trong dữ liệu)
    const typeSelect = document.getElementById('filter-type');
    typeSelect.innerHTML = '<option value="">Type</option>';
    TYPE_FILTERS.filter(t => cardDatabase.some(c => matchesType(c, t))).forEach(t => {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = t;
        typeSelect.appendChild(opt);
    });
}

// Loại thẻ cho bộ lọc Type. "Champion" = Champion Unit; "Unit" gồm cả Champion Unit
const TYPE_FILTERS = ['Legend', 'Champion', 'Unit', 'Spell', 'Gear', 'Rune', 'Battlefield'];

function matchesType(card, type) {
    if (type === 'Champion') return card.type === 'Unit' && card.supertype === 'Champion';
    return card.type === type;
}

// ============================================
// MODAL XEM ẢNH LỚN
// ============================================
function openImageModal(cardId) {
    const card = cardMap[cardId];
    if (!card) return;

    const modal = document.getElementById('image-modal');
    const modalImg = document.getElementById('modal-img');
    const title = document.getElementById('modal-title');
    const idEl = document.getElementById('modal-id');
    const tagsEl = document.getElementById('modal-tags');
    const actionsEl = document.getElementById('modal-actions');

    modalImg.classList.toggle('rotated', isLandscape(card.image));
    modalImg.onload = () => fitOrientation(modalImg);
    modalImg.src = card.image || '';
    modalImg.alt = card.name;
    title.textContent = card.name;
    idEl.textContent = card.id;

    // Tags
    const tags = [];
    const ban = banTagHTML(card.id);
    if (ban) tags.push(ban);
    if (card.domain) {
        card.domain.split('/').forEach(d => {
            if (d) tags.push(`<span class="tag domain-${d}">${d}</span>`);
        });
    }
    if (card.rarity) tags.push(`<span class="tag rarity-${card.rarity}">${card.rarity}</span>`);
    if (card.type) tags.push(`<span class="tag">${escapeHTML(card.type)}</span>`);
    if (card.set) tags.push(`<span class="tag">${escapeHTML(card.set)}</span>`);
    tagsEl.innerHTML = tags.join('');

    // Nút hành động trong modal
    const reg = loadCollection()[cardId] || 0;
    const foil = loadFoil()[cardId] || 0;
    const qty = reg + foil;
    const owned = qty === 0
        ? `<p class="modal-owned muted">Chưa có trong bộ sưu tập</p>`
        : `<p class="modal-owned">Đang có: ${qty} thẻ${canFoil(cardId) ? ` (${reg} thường, ${foil} foil ✨)` : ''}</p>`;
    actionsEl.innerHTML = owned + qtyControls(cardId, reg, foil, true);

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeImageModal() {
    const modal = document.getElementById('image-modal');
    modal.classList.remove('active');
    document.body.style.overflow = '';
}

function setupModal() {
    const modal = document.getElementById('image-modal');
    const closeBtn = modal.querySelector('.modal-close');

    // Click nút X
    closeBtn.addEventListener('click', closeImageModal);

    // Click background
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeImageModal();
    });

    // ESC
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeImageModal();
    });
}

// ============================================
// EVENT DELEGATION - GLOBAL CLICK HANDLER
// Đây là NƠI DUY NHẤT xử lý click cho nút +/−/xóa và ảnh thẻ
// (kể cả trong modal). Đừng gắn thêm addEventListener cho từng nút,
// nếu không mỗi lần bấm sẽ bị xử lý nhiều lần.
// ============================================
document.addEventListener('click', function(e) {
    // Xử lý nút thêm/bớt/xóa
    const btn = e.target.closest('[data-action]');
    if (btn) {
        e.preventDefault();
        e.stopPropagation();
        
        const id = btn.dataset.id;
        const action = btn.dataset.action;

        const foil = btn.dataset.foil === '1';
        if (action === 'inc') changeQty(id, 1, foil);
        else if (action === 'dec') changeQty(id, -1, foil);
        else if (action === 'del') {
            if (confirm(`Xóa thẻ ${id} khỏi bộ sưu tập?`)) changeQty(id, -9999);
        }

        // Nếu bấm trong modal thì cập nhật lại modal
        if (btn.closest('#image-modal')) openImageModal(id);
        return;
    }
    
    // Xử lý click ảnh mở modal
    const img = e.target.closest('.card-thumb');
    if (img && img.dataset.cardId) {
        e.stopPropagation();
        openImageModal(img.dataset.cardId);
    }
});