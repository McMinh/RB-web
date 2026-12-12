// ============================================
// RIFTBOUND COLLECTION MANAGER
// ============================================

const STORAGE_KEY = 'riftbound_collection';
let cardDatabase = [];  // Toàn bộ database thẻ
let cardMap = {};       // id -> card object
let idMigration = {};   // ID cũ -> ID mới (mã in trên thẻ)
let cardIdLower = {};   // id viết thường -> id, để nhập không phân biệt hoa/thường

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
    await loadIdMigration();
    migrateCollectionIds();
    setupTabs();
    setupEventListeners();
    populateFilters();
    setupModal();
    renderCollection();
    renderStats();
    renderSearchResults();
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
    const menu = document.querySelector('.menu');
    menu.querySelectorAll('.menu-item').forEach(b =>
        b.addEventListener('click', () => menu.removeAttribute('open')));
    document.addEventListener('click', e => {
        if (!e.target.closest('.menu')) menu.removeAttribute('open');
    });

    // Search: đổi bộ lọc thì quay về trang đầu
    const newSearch = () => { searchLimit = SEARCH_PAGE; renderSearchResults(); };
    document.getElementById('search-input').addEventListener('input', newSearch);
    document.getElementById('filter-set').addEventListener('change', newSearch);
    document.getElementById('filter-domain').addEventListener('change', newSearch);
    document.getElementById('filter-rarity').addEventListener('change', newSearch);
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
    const collection = loadCollection();
    const filter = document.getElementById('filter-collection').value.toLowerCase();
    const sortBy = document.getElementById('sort-collection').value;
    const container = document.getElementById('collection-list');
    const statsBar = document.getElementById('collection-stats');

    // Tổng số thẻ trên header (không phụ thuộc bộ lọc)
    const allQty = Object.values(collection).reduce((s, q) => s + q, 0);
    document.getElementById('header-count').innerHTML =
        `<strong>${allQty}</strong> thẻ · <strong>${Object.keys(collection).length}</strong> loại`;

    let entries = Object.entries(collection).map(([id, qty]) => ({
        id,
        qty,
        card: cardMap[id] || null
    }));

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
    `;

    // Render
    if (entries.length === 0) {
        container.innerHTML = filter
            ? `<div class="empty">Không có thẻ nào khớp “${escapeHTML(filter)}”.</div>`
            : `<div class="empty">Bộ sưu tập trống. Vào tab <strong>Tìm thẻ</strong> hoặc <strong>Import</strong> để thêm thẻ.</div>`;
        return;
    }

    container.innerHTML = entries.map(e => cardHTML(e.card, e.qty, e.id)).join('');
    // Sự kiện click được xử lý tập trung ở cuối file (event delegation)
}

// ============================================
// HTML CHO 1 CARD
// ============================================
function cardHTML(card, qty, id) {
    const name = card?.name || id;
    const domain = card?.domain || '';
    const rarity = card?.rarity || '';
    const type = card?.type || '';
    const image = card?.image || '';

    // Tags
    const tags = [];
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

    // Nút hành động (to, dễ bấm trên điện thoại)
    const safeId = escapeHTML(id);
    const actionsHTML = qty > 0
        ? `<div class="card-actions">
                <button data-action="dec" data-id="${safeId}" class="qty-btn" aria-label="Giảm">−</button>
                <span class="qty-display">${qty}</span>
                <button data-action="inc" data-id="${safeId}" class="qty-btn" aria-label="Tăng">+</button>
                <button data-action="del" data-id="${safeId}" class="qty-btn btn-del" aria-label="Xóa">🗑️</button>
            </div>`
        : `<div class="card-actions">
                <button data-action="inc" data-id="${safeId}" class="btn-add">＋ Thêm</button>
            </div>`;

    return `
        <div class="card-item" data-card-id="${escapeHTML(id)}">
            <div class="card-image">
                ${imageHTML}
                ${qty > 0 ? `<div class="card-qty-badge">${qty}</div>` : ''}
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
// THAY ĐỔI SỐ LƯỢNG
// ============================================
function changeQty(id, delta) {
    const collection = loadCollection();

    if (delta === -9999) {
        // Xóa hoàn toàn
        delete collection[id];
    } else {
        // Thêm hoặc bớt
        let newQty = (collection[id] || 0) + delta;
        if (newQty <= 0) {
            delete collection[id];
        } else {
            collection[id] = newQty;
        }
    }
    
    saveCollection(collection);
    renderAll();
}

function renderAll() {
    renderCollection();
    renderSearchResults();
    renderStats();
}

// ============================================
// XÓA HẾT
// ============================================
function clearCollection() {
    if (!confirm('Bạn có chắc muốn xóa toàn bộ bộ sưu tập?')) return;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.setItem(ID_VERSION_KEY, String(ID_VERSION));
    renderAll();
}

// ============================================
// EXPORT
// ============================================
function exportJSON() {
    const collection = loadCollection();
    const data = Object.entries(collection).map(([id, qty]) => ({
        id, qty, card: cardMap[id] || null
    }));
    downloadFile(JSON.stringify(data, null, 2), 'collection.json', 'application/json');
}

function exportCSV() {
    const collection = loadCollection();
    const lines = ['card_id,quantity,name,domain,rarity'];
    for (const [id, qty] of Object.entries(collection)) {
        const c = cardMap[id];
        const name = c?.name || '';
        const domain = c?.domain || '';
        const rarity = c?.rarity || '';
        lines.push(`${id},${qty},"${name}",${domain},${rarity}`);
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
    const container = document.getElementById('search-results');
    const countEl = document.getElementById('search-count');
    const moreBtn = document.getElementById('load-more');

    // Lấy bộ sưu tập để check số lượng thực tế
    const collection = loadCollection();

    const results = cardDatabase.filter(c => {
        if (q && !c.name.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) return false;
        if (set && c.set !== set) return false;
        if (domain && !c.domain.split('/').map(d => d.trim()).includes(domain)) return false;
        if (rarity && c.rarity !== rarity) return false;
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
    container.innerHTML = display.map(c => cardHTML(c, collection[c.id] || 0, c.id)).join('');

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

        let imported = 0, totalQty = 0, errors = 0;
        let logLines = [];

        lines.forEach((line, idx) => {
            line = line.trim();
            if (!line || line.startsWith('#')) return;

            // Bỏ header
            if (idx === 0) {
                const first = line.split(',')[0].trim().toLowerCase();
                if (['card_id', 'id', 'cardid', 'mã thẻ'].includes(first)) {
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
            const qty = parseInt(fields[1].trim()) || 1;

            if (!id) {
                errors++;
                logLines.push(`❌ Dòng ${idx + 1}: card_id trống`);
                return;
            }

            collection[id] = (collection[id] || 0) + qty;
            imported++;
            totalQty += qty;
            logLines.push(`✅ ${id} × ${qty}`);
        });

        saveCollection(collection);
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

    const collection = loadCollection();
    collection[id] = (collection[id] || 0) + qty;
    saveCollection(collection);
    renderAll();

    document.getElementById('manual-id').value = '';
    document.getElementById('manual-qty').value = 1;
}

// ============================================
// DOWNLOAD TEMPLATE
// ============================================
function downloadTemplate() {
    const csv = `card_id,quantity,note
UNL-060,1,Ví dụ
OGN-001,2,Ví dụ
`;
    downloadFile(csv, 'template.csv', 'text/csv;charset=utf-8');
}

// ============================================
// STATS
// ============================================
function renderStats() {
    const collection = loadCollection();
    const container = document.getElementById('stats-content');

    const entries = Object.entries(collection);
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
    setSelect.innerHTML = '<option value="">Set: tất cả</option>';
    sets.forEach(name => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        setSelect.appendChild(opt);
    });

    // Fill dropdown Domain
    const domainSelect = document.getElementById('filter-domain');
    domainSelect.innerHTML = '<option value="">Domain: tất cả</option>';
    domainList.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d;
        opt.textContent = d;
        domainSelect.appendChild(opt);
    });
    
    // Fill dropdown Rarity
    const raritySelect = document.getElementById('filter-rarity');
    raritySelect.innerHTML = '<option value="">Rarity: tất cả</option>';
    rarityList.forEach(r => {
        const opt = document.createElement('option');
        opt.value = r;
        opt.textContent = r;
        raritySelect.appendChild(opt);
    });
    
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
    const collection = loadCollection();
    const qty = collection[cardId] || 0;

    const safeId = escapeHTML(cardId);
    actionsEl.innerHTML = qty > 0
        ? `<p class="modal-owned">Đang có: ${qty} thẻ</p>
            <div class="card-actions">
                <button data-action="dec" data-id="${safeId}" class="qty-btn" aria-label="Giảm">−</button>
                <span class="qty-display">${qty}</span>
                <button data-action="inc" data-id="${safeId}" class="qty-btn" aria-label="Tăng">+</button>
                <button data-action="del" data-id="${safeId}" class="qty-btn btn-del">🗑️ Xóa hết</button>
            </div>`
        : `<p class="modal-owned muted">Chưa có trong bộ sưu tập</p>
            <div class="card-actions">
                <button data-action="inc" data-id="${safeId}" class="btn-add">＋ Thêm vào bộ sưu tập</button>
            </div>`;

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

        if (action === 'inc') changeQty(id, 1);
        else if (action === 'dec') changeQty(id, -1);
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