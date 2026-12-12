// ============================================
// DECK BUILDER
// Tạo, lưu nhiều deck trong LocalStorage, kiểm tra luật xây deck,
// và đánh dấu thẻ còn thiếu so với bộ sưu tập.
// Dùng chung các hàm của app.js: cardDatabase, cardMap, loadCollection,
// loadFoil, escapeHTML, isLandscape, fitOrientation, openImageModal.
//
// Luật (Riftbound Core Rules 103, 161, 825 và luật giải đấu):
//  - 1 Champion Legend, quyết định domain và tag tướng của deck.
//  - 1 Chosen Champion: unit Champion có tag tướng trùng với Legend, nằm trong Main Deck.
//  - Main Deck 40 thẻ (gồm Chosen Champion). Luật gốc "ít nhất 40", giải đấu "đúng 40".
//  - Tối đa 3 bản mỗi tên thẻ, thẻ [Unique] chỉ 1 bản.
//  - Tối đa 3 thẻ Signature, và phải có tag tướng của Legend.
//  - Mọi thẻ phải thuộc domain của Legend (thẻ Colorless/không domain dùng được cho mọi deck).
//  - Rune Deck đúng 12 rune, chỉ thuộc domain của Legend.
//  - 3 Battlefield khác tên nhau.
//  - Danh sách cấm (ban list): CHƯA kiểm tra.
// ============================================

const DECKS_KEY = 'riftbound_decks';
const MAIN_SIZE = 40;
const RUNE_SIZE = 12;
const BATTLEFIELD_COUNT = 3;
const MAX_COPIES = 3;
const MAX_SIGNATURE = 3;
const DECK_PAGE = 40;
const RUNE_DOMAINS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];
const MAIN_TYPES = ['Unit', 'Spell', 'Gear'];

let deckState = { decks: [], current: null };
let deckSearchLimit = DECK_PAGE;
let championNames = new Set();   // tên tướng (phần trước " - " của unit Champion)

// ---------- Tiện ích về thẻ ----------

// Tên gốc: bỏ "(Signature)", "(Overnumbered)", "(Alternate Art)".
// Các bản in khác nhau của cùng một thẻ tính chung giới hạn 3 bản và chung số đang có.
function baseName(card) {
    return (card?.name || '').replace(/\s*\((Signature|Overnumbered|Alternate Art)\)\s*$/i, '');
}

function cardDomains(card) {
    return (card?.domain || '').split('/').filter(d => d && d !== 'Colorless');
}

function isUnique(card) {
    return /\[Unique\]/i.test(card?.text || '');
}

// Tag tướng của Legend (vd Legend "Heart of the Tempest" có tag Yordle, Kennen → Kennen)
function legendChampionTag(legend) {
    if (!legend) return null;
    return (legend.tags || []).find(t => championNames.has(t)) || (legend.tags || [])[0] || null;
}

function isChampionUnit(card) {
    return card?.type === 'Unit' && card?.supertype === 'Champion';
}

// ---------- Lưu trữ ----------

function loadDecks() {
    try {
        const raw = JSON.parse(localStorage.getItem(DECKS_KEY));
        if (raw && Array.isArray(raw.decks)) deckState = raw;
    } catch (e) { /* dữ liệu hỏng: bắt đầu lại */ }
    deckState.decks.forEach(normalizeDeck);
    if (!deckState.decks.find(d => d.id === deckState.current)) {
        deckState.current = deckState.decks[0]?.id || null;
    }
}

function saveDecks() {
    localStorage.setItem(DECKS_KEY, JSON.stringify(deckState));
}

function normalizeDeck(d) {
    d.main = d.main || {};
    d.battlefields = d.battlefields || [];
    d.runes = d.runes || {};
    d.legend = d.legend || null;
    d.champion = d.champion || null;
    return d;
}

function newDeckObject(name) {
    return normalizeDeck({
        id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: name || 'Deck mới',
    });
}

function currentDeck() {
    return deckState.decks.find(d => d.id === deckState.current) || null;
}

function touchDeck() {
    const deck = currentDeck();
    if (deck) deck.updated = Date.now();
    saveDecks();
    renderDeck();
}

// ---------- Khởi tạo ----------

function initDecks() {
    cardDatabase.forEach(c => {
        if (isChampionUnit(c)) championNames.add(baseName(c).split(' - ')[0].trim());
    });
    loadDecks();
    setupDeckEvents();
    updateStickyOffsets();
    window.addEventListener('resize', updateStickyOffsets);
    renderDeck();
}

function setupDeckEvents() {
    const $ = id => document.getElementById(id);

    $('deck-select').addEventListener('change', e => {
        deckState.current = e.target.value;
        saveDecks();
        deckSearchLimit = DECK_PAGE;
        renderDeck();
    });
    $('deck-new').addEventListener('click', () => {
        const deck = newDeckObject(`Deck ${deckState.decks.length + 1}`);
        deckState.decks.push(deck);
        deckState.current = deck.id;
        saveDecks();
        renderDeck();
        showDeckPane('add');
        $('deck-name').focus();
    });
    $('deck-name').addEventListener('input', e => {
        const deck = currentDeck();
        if (!deck) return;
        deck.name = e.target.value;
        deck.updated = Date.now();
        saveDecks();
        // Chỉ cập nhật tên trong dropdown, không vẽ lại cả trang (để không mất con trỏ)
        const opt = $('deck-select').querySelector(`option[value="${deck.id}"]`);
        if (opt) opt.textContent = deck.name || '(chưa đặt tên)';
    });
    $('deck-delete').addEventListener('click', () => {
        const deck = currentDeck();
        if (!deck || !confirm(`Xóa deck "${deck.name}"?`)) return;
        deckState.decks = deckState.decks.filter(d => d.id !== deck.id);
        deckState.current = deckState.decks[0]?.id || null;
        saveDecks();
        renderDeck();
    });
    $('deck-duplicate').addEventListener('click', () => {
        const deck = currentDeck();
        if (!deck) return;
        const copy = JSON.parse(JSON.stringify(deck));
        copy.id = newDeckObject().id;
        copy.name = deck.name + ' (bản sao)';
        deckState.decks.push(copy);
        deckState.current = copy.id;
        saveDecks();
        renderDeck();
    });

    // Nhập / xuất danh sách dạng text
    $('deck-export-text').addEventListener('click', () => {
        const deck = currentDeck();
        if (!deck) return;
        $('deck-text').value = deckToText(deck);
        $('deck-text-log').textContent = 'Đã tạo danh sách. Bấm "Copy" hoặc "Tải .txt".';
    });
    $('deck-export-missing').addEventListener('click', () => {
        const deck = currentDeck();
        if (!deck) return;
        const text = missingToText(deck);
        $('deck-text').value = text;
        $('deck-text-log').textContent = text ? 'Danh sách thẻ còn thiếu.' : 'Không thiếu thẻ nào 🎉';
    });
    $('deck-copy-text').addEventListener('click', async () => {
        const text = $('deck-text').value;
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            $('deck-text-log').textContent = 'Đã copy ✅';
        } catch (e) {
            $('deck-text').select();
            document.execCommand('copy');
            $('deck-text-log').textContent = 'Đã copy ✅';
        }
    });
    $('deck-download-text').addEventListener('click', () => {
        const deck = currentDeck();
        const text = $('deck-text').value || (deck ? deckToText(deck) : '');
        if (!text) return;
        const safe = (deck?.name || 'deck').replace(/[^\p{L}\p{N}_-]+/gu, '_');
        downloadFile(text, `${safe}.txt`, 'text/plain');
    });
    $('deck-import-text').addEventListener('click', () => {
        const result = textToDeck($('deck-text').value);
        if (!result) {
            $('deck-text-log').textContent = 'Dán danh sách deck vào ô trên rồi bấm Nhập.';
            return;
        }
        deckState.decks.push(result.deck);
        deckState.current = result.deck.id;
        saveDecks();
        renderDeck();
        const msg = [`Đã tạo deck "${result.deck.name}".`];
        if (result.unknown.length) msg.push(`Không nhận ra ${result.unknown.length} dòng: ${result.unknown.slice(0, 8).join(' · ')}`);
        $('deck-text-log').textContent = msg.join(' ');
    });

    // Chuyển giữa "Deck" và "Thêm thẻ" trên điện thoại
    document.querySelectorAll('.deck-seg-btn').forEach(b =>
        b.addEventListener('click', () => showDeckPane(b.dataset.pane)));

    // Tìm thẻ để thêm vào deck
    const newSearch = () => { deckSearchLimit = DECK_PAGE; renderDeckSearch(); };
    $('deck-search').addEventListener('input', newSearch);
    $('deck-filter-type').addEventListener('change', newSearch);
    $('deck-load-more').addEventListener('click', () => {
        deckSearchLimit += DECK_PAGE;
        renderDeckSearch();
    });

    // Mọi nút trong tab Deck (thêm/bớt thẻ, rune...) xử lý tập trung tại đây
    $('tab-deck').addEventListener('click', e => {
        const btn = e.target.closest('[data-deck-action]');
        if (!btn) return;
        e.preventDefault();
        handleDeckAction(btn.dataset.deckAction, btn.dataset.id);
    });
}

// Trên điện thoại header dính trên cùng: đặt 2 nút "Deck | Thêm thẻ" ngay dưới header,
// và ô tìm thẻ ngay dưới 2 nút đó.
function updateStickyOffsets() {
    const header = document.querySelector('.app-header');
    const seg = document.querySelector('.deck-seg');
    const root = document.documentElement.style;
    const headerSticky = header && getComputedStyle(header).position === 'sticky';
    const h = headerSticky ? header.offsetHeight : 0;
    root.setProperty('--deck-seg-top', h + 'px');
    root.setProperty('--deck-search-top', (h + (seg?.offsetHeight || 0)) + 'px');
}

function showDeckPane(pane) {
    document.querySelectorAll('.deck-seg-btn').forEach(b =>
        b.classList.toggle('active', b.dataset.pane === pane));
    document.getElementById('deck-layout').dataset.pane = pane;
    updateStickyOffsets();
}

// ---------- Thêm / bớt thẻ ----------

// Nơi thẻ được thêm vào khi bấm "+" ở kết quả tìm kiếm
function defaultSlot(card) {
    if (card.type === 'Legend') return 'legend';
    if (card.type === 'Battlefield') return 'battlefield';
    if (card.type === 'Rune') return 'rune';
    return 'main';
}

function handleDeckAction(action, id) {
    let deck = currentDeck();
    const card = cardMap[id];

    // Chưa có deck nào: tự tạo khi thêm thẻ đầu tiên
    if (!deck && action.startsWith('add')) {
        deck = newDeckObject('Deck 1');
        deckState.decks.push(deck);
        deckState.current = deck.id;
    }
    if (!deck) return;

    switch (action) {
        case 'add': {
            if (!card) return;
            const slot = defaultSlot(card);
            if (slot === 'legend') {
                deck.legend = id;
                toast(`Legend: ${card.name}`);
            } else if (slot === 'battlefield') {
                if (deck.battlefields.includes(id)) return toast('Battlefield này đã có trong deck');
                deck.battlefields.push(id);
                toast(`Battlefield ${deck.battlefields.length}/${BATTLEFIELD_COUNT}: ${card.name}`);
            } else if (slot === 'rune') {
                const d = cardDomains(card)[0];
                if (d) deck.runes[d] = (deck.runes[d] || 0) + 1;
                toast(`Rune ${runeTotal(deck)}/${RUNE_SIZE}`);
            } else {
                deck.main[id] = (deck.main[id] || 0) + 1;
                toast(`Main Deck ${mainTotal(deck)}/${MAIN_SIZE}: +1 ${card.name}`);
            }
            break;
        }
        case 'add-champion':
            if (!card) return;
            // Chosen Champion cũ quay về Main Deck như một bản thường
            if (deck.champion && deck.champion !== id) {
                deck.main[deck.champion] = (deck.main[deck.champion] || 0) + 1;
            }
            // Nếu thẻ này đang nằm trong Main Deck, chuyển 1 bản lên làm Champion
            if (deck.main[id]) {
                deck.main[id]--;
                if (!deck.main[id]) delete deck.main[id];
            }
            deck.champion = id;
            toast(`Chosen Champion: ${card.name}`);
            break;
        case 'inc':
            deck.main[id] = (deck.main[id] || 0) + 1;
            break;
        case 'dec':
            if (deck.main[id] > 1) deck.main[id]--;
            else delete deck.main[id];
            break;
        case 'remove-legend':
            deck.legend = null;
            break;
        case 'remove-champion':
            deck.champion = null;
            break;
        case 'remove-battlefield':
            deck.battlefields = deck.battlefields.filter(b => b !== id);
            break;
        case 'rune-inc':
            deck.runes[id] = (deck.runes[id] || 0) + 1;
            break;
        case 'rune-dec':
            if (deck.runes[id] > 1) deck.runes[id]--;
            else delete deck.runes[id];
            break;
        case 'rune-split': {
            // Chia đều 12 rune cho các domain của Legend
            const doms = cardDomains(cardMap[deck.legend]);
            if (!doms.length) return;
            deck.runes = {};
            doms.forEach((d, i) => {
                deck.runes[d] = Math.floor(RUNE_SIZE / doms.length) + (i < RUNE_SIZE % doms.length ? 1 : 0);
            });
            break;
        }
        default:
            return;
    }
    touchDeck();
}

let toastTimer = null;
function toast(msg) {
    const el = document.getElementById('deck-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
}

// ---------- Đếm ----------

function mainTotal(deck) {
    return Object.values(deck.main).reduce((a, b) => a + b, 0) + (deck.champion ? 1 : 0);
}

function runeTotal(deck) {
    return Object.values(deck.runes).reduce((a, b) => a + b, 0);
}

// Số bản đang có theo tên gốc (gộp mọi bản in, cả thường và foil)
function ownedByName() {
    const reg = loadCollection();
    const foil = loadFoil();
    const owned = {};
    for (const src of [reg, foil]) {
        for (const [id, n] of Object.entries(src)) {
            const card = cardMap[id];
            if (!card) continue;
            const key = baseName(card);
            owned[key] = (owned[key] || 0) + n;
        }
    }
    return owned;
}

// Số bản cần theo tên gốc (Legend, Champion, Main Deck, Battlefield; không tính Rune)
function neededByName(deck) {
    const need = {};
    const add = (id, n) => {
        const card = cardMap[id];
        if (!card) return;
        const key = baseName(card);
        need[key] = (need[key] || 0) + n;
    };
    if (deck.legend) add(deck.legend, 1);
    if (deck.champion) add(deck.champion, 1);
    Object.entries(deck.main).forEach(([id, n]) => add(id, n));
    deck.battlefields.forEach(id => add(id, 1));
    return need;
}

// [{ name, need, have, missing, id }]
function missingList(deck) {
    const need = neededByName(deck);
    const owned = ownedByName();
    const firstId = {};
    [deck.legend, deck.champion, ...Object.keys(deck.main), ...deck.battlefields].forEach(id => {
        const c = cardMap[id];
        if (c && !firstId[baseName(c)]) firstId[baseName(c)] = id;
    });
    return Object.entries(need)
        .map(([name, n]) => ({ name, need: n, have: owned[name] || 0, missing: Math.max(0, n - (owned[name] || 0)), id: firstId[name] }))
        .filter(x => x.missing > 0)
        .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- Kiểm tra luật ----------
// Trả về [{ level: 'ok' | 'warn' | 'error', text }]
function validateDeck(deck) {
    const out = [];
    const legend = cardMap[deck.legend];
    const champ = cardMap[deck.champion];
    const doms = cardDomains(legend);
    const champTag = legendChampionTag(legend);

    // Legend
    if (!legend) out.push({ level: 'error', text: 'Chưa chọn Legend.' });
    else out.push({ level: 'ok', text: `Legend: ${legend.name} (${doms.join(' + ')})` });

    // Chosen Champion
    if (!champ) {
        out.push({ level: 'error', text: `Chưa chọn Chosen Champion${champTag ? ` (unit Champion ${champTag})` : ''}.` });
    } else if (!isChampionUnit(champ)) {
        out.push({ level: 'error', text: `${champ.name} không phải unit Champion.` });
    } else if (champTag && !(champ.tags || []).includes(champTag)) {
        out.push({ level: 'error', text: `Chosen Champion phải là ${champTag}, không phải ${champ.name}.` });
    } else {
        out.push({ level: 'ok', text: `Chosen Champion: ${champ.name}` });
    }

    // Main Deck 40 thẻ
    const total = mainTotal(deck);
    if (total < MAIN_SIZE) out.push({ level: 'error', text: `Main Deck có ${total}/${MAIN_SIZE} thẻ, cần thêm ${MAIN_SIZE - total}.` });
    else if (total > MAIN_SIZE) out.push({ level: 'warn', text: `Main Deck có ${total} thẻ. Luật gốc cho phép trên 40, nhưng giải đấu yêu cầu đúng 40.` });
    else out.push({ level: 'ok', text: `Main Deck đủ ${MAIN_SIZE} thẻ.` });

    // Giới hạn bản theo tên (Main Deck + Champion)
    const byName = {};
    const mainIds = Object.entries(deck.main);
    if (deck.champion) mainIds.push([deck.champion, 1]);
    mainIds.forEach(([id, n]) => {
        const c = cardMap[id];
        if (!c) return;
        const key = baseName(c);
        byName[key] = byName[key] || { n: 0, unique: false };
        byName[key].n += n;
        byName[key].unique = byName[key].unique || isUnique(c);
    });
    for (const [name, v] of Object.entries(byName)) {
        const limit = v.unique ? 1 : MAX_COPIES;
        if (v.n > limit) out.push({ level: 'error', text: `${name}: ${v.n} bản, tối đa ${limit}${v.unique ? ' (Unique)' : ''}.` });
    }

    // Signature
    let sig = 0;
    mainIds.forEach(([id, n]) => {
        const c = cardMap[id];
        if (c?.supertype !== 'Signature') return;
        sig += n;
        if (champTag && !(c.tags || []).includes(champTag)) {
            out.push({ level: 'error', text: `${c.name} là Signature của ${(c.tags || []).join('/')}, không dùng được với Legend ${champTag}.` });
        }
    });
    if (sig > MAX_SIGNATURE) out.push({ level: 'error', text: `Có ${sig} thẻ Signature, tối đa ${MAX_SIGNATURE}.` });

    // Domain
    if (legend) {
        const wrong = [];
        mainIds.forEach(([id]) => {
            const c = cardMap[id];
            if (c && cardDomains(c).some(d => !doms.includes(d))) wrong.push(c.name);
        });
        if (wrong.length) out.push({ level: 'error', text: `Ngoài domain ${doms.join(' + ')}: ${[...new Set(wrong)].join(', ')}.` });
    }

    // Thẻ sai loại trong Main Deck
    const wrongType = mainIds.map(([id]) => cardMap[id]).filter(c => c && !MAIN_TYPES.includes(c.type));
    if (wrongType.length) out.push({ level: 'error', text: `Main Deck chỉ gồm Unit, Spell, Gear: ${wrongType.map(c => c.name).join(', ')}.` });

    // Rune Deck
    const runes = runeTotal(deck);
    const badRunes = Object.keys(deck.runes).filter(d => deck.runes[d] > 0 && legend && !doms.includes(d));
    if (badRunes.length) out.push({ level: 'error', text: `Rune ngoài domain của Legend: ${badRunes.join(', ')}.` });
    if (runes !== RUNE_SIZE) out.push({ level: 'error', text: `Rune Deck có ${runes}/${RUNE_SIZE} rune.` });
    else if (!badRunes.length) out.push({ level: 'ok', text: `Rune Deck đủ ${RUNE_SIZE} rune.` });

    // Battlefield
    const bfNames = deck.battlefields.map(id => baseName(cardMap[id]));
    const bfUnique = new Set(bfNames);
    if (bfUnique.size !== bfNames.length) out.push({ level: 'error', text: 'Các Battlefield phải khác tên nhau.' });
    if (deck.battlefields.length !== BATTLEFIELD_COUNT) {
        out.push({ level: 'error', text: `Có ${deck.battlefields.length}/${BATTLEFIELD_COUNT} Battlefield.` });
    } else if (bfUnique.size === bfNames.length) {
        out.push({ level: 'ok', text: `Đủ ${BATTLEFIELD_COUNT} Battlefield.` });
    }

    // Ban list (data/banned.json, theo Rules Hub của Riot)
    const allIds = [deck.legend, deck.champion, ...Object.keys(deck.main), ...deck.battlefields].filter(Boolean);
    const bannedNames = ids => [...new Set(ids.map(id => baseName(cardMap[id]) || id))];
    const banned = bannedNames(allIds.filter(id => bannedIds.has(id)));
    const banned2v2 = bannedNames(allIds.filter(id => banned2v2Ids.has(id)));
    if (banned.length) out.push({ level: 'error', text: `Thẻ bị cấm: ${banned.join(', ')}.` });
    if (banned2v2.length) out.push({ level: 'warn', text: `Chỉ bị cấm ở 2v2: ${banned2v2.join(', ')}.` });
    if (!banned.length && !banned2v2.length) out.push({ level: 'ok', text: `Không có thẻ bị cấm${bannedUpdated ? ` (ban list ${bannedUpdated})` : ''}.` });
    return out;
}

// ---------- Vẽ giao diện ----------

function renderDeck() {
    const deck = currentDeck();
    const select = document.getElementById('deck-select');
    select.innerHTML = deckState.decks.length
        ? deckState.decks.map(d => `<option value="${escapeHTML(d.id)}"${d.id === deckState.current ? ' selected' : ''}>${escapeHTML(d.name || '(chưa đặt tên)')}</option>`).join('')
        : '<option value="">Chưa có deck</option>';
    select.disabled = !deckState.decks.length;

    const nameInput = document.getElementById('deck-name');
    if (document.activeElement !== nameInput) nameInput.value = deck?.name || '';
    nameInput.disabled = !deck;
    ['deck-delete', 'deck-duplicate', 'deck-export-text', 'deck-export-missing'].forEach(id =>
        document.getElementById(id).disabled = !deck);

    renderDeckSummary(deck);
    renderDeckList(deck);
    renderDeckSearch();
}

function renderDeckSummary(deck) {
    const el = document.getElementById('deck-summary');
    if (!deck) {
        el.innerHTML = '';
        return;
    }
    const total = mainTotal(deck);
    const runes = runeTotal(deck);
    const missing = missingList(deck).reduce((a, x) => a + x.missing, 0);
    const chip = (label, val, ok) => `<span class="deck-chip ${ok ? 'ok' : 'bad'}"><span>${label}</span><strong>${val}</strong></span>`;
    el.innerHTML = [
        chip('Legend', deck.legend ? 1 : 0, !!deck.legend),
        chip('Champion', deck.champion ? 1 : 0, !!deck.champion),
        chip('Main', `${total}/${MAIN_SIZE}`, total === MAIN_SIZE),
        chip('Rune', `${runes}/${RUNE_SIZE}`, runes === RUNE_SIZE),
        chip('BF', `${deck.battlefields.length}/${BATTLEFIELD_COUNT}`, deck.battlefields.length === BATTLEFIELD_COUNT),
        `<span class="deck-chip ${missing ? 'missing' : 'ok'}"><span>Thiếu</span><strong>${missing}</strong></span>`,
    ].join('');
}

function thumbHTML(card) {
    if (!card?.image) return '<div class="deck-thumb deck-thumb-empty">🃏</div>';
    return `<img src="${escapeHTML(card.image)}" alt="" loading="lazy" data-card-id="${escapeHTML(card.id)}"
        class="deck-thumb card-thumb${isLandscape(card.image) ? ' landscape' : ''}">`;
}

function domainTags(card) {
    return (card ? banTagHTML(card.id) : '') + (card?.domain || '').split('/').filter(Boolean)
        .map(d => `<span class="tag domain-${escapeHTML(d)}">${escapeHTML(d)}</span>`).join('');
}

// Một dòng thẻ trong deck: ảnh nhỏ, tên, số đang có, nút
function deckRowHTML(card, id, qty, owned, need, controls) {
    const name = baseName(card);
    const have = owned[name] || 0;
    const missing = Math.max(0, (need[name] || 0) - have);
    const ownedHTML = missing
        ? `<span class="deck-owned miss" title="Bạn có ${have}, deck cần ${need[name]}">Thiếu ${missing}</span>`
        : `<span class="deck-owned have" title="Bạn có ${have}">Có ${have}</span>`;
    return `
        <div class="deck-row${missing ? ' is-missing' : ''}">
            ${thumbHTML(card)}
            <div class="deck-row-info">
                <div class="deck-row-name">${qty > 1 ? `<span class="deck-row-qty">${qty}×</span> ` : ''}${escapeHTML(card?.name || id)}</div>
                <div class="deck-row-meta"><span class="card-id">${escapeHTML(id)}</span>${banTagHTML(id)}${card?.energy != null ? `<span class="deck-cost">${card.energy}⚡</span>` : ''}${ownedHTML}</div>
            </div>
            <div class="deck-row-actions">${controls}</div>
        </div>`;
}

function renderDeckList(deck) {
    const el = document.getElementById('deck-list');
    const checks = document.getElementById('deck-checks');
    if (!deck) {
        checks.innerHTML = '';
        el.innerHTML = `<div class="empty"><div class="empty-icon">🃏</div>
            <p>Chưa có deck nào.</p><p class="muted">Bấm "＋ Deck mới", hoặc dán danh sách deck ở mục Nhập / xuất bên dưới.</p></div>`;
        return;
    }

    const owned = ownedByName();
    const need = neededByName(deck);
    const legend = cardMap[deck.legend];
    const doms = cardDomains(legend);
    const champTag = legendChampionTag(legend);
    const sid = s => escapeHTML(s);
    const removeBtn = (action, id) => `<button class="qty-btn btn-del" data-deck-action="${action}" data-id="${sid(id)}" aria-label="Bỏ khỏi deck">✕</button>`;
    const section = (title, count, body, hint = '') => `
        <section class="deck-section">
            <h3>${title}${count != null ? ` <span class="deck-count">${count}</span>` : ''}</h3>
            ${body || `<p class="deck-hint">${hint}</p>`}
        </section>`;

    // Kiểm tra luật
    const results = validateDeck(deck);
    const errors = results.filter(r => r.level === 'error').length;
    checks.innerHTML = `
        <details class="deck-checks" ${errors ? 'open' : ''}>
            <summary>${errors ? `⚠️ ${errors} lỗi luật xây deck` : '✅ Deck hợp lệ'}</summary>
            <ul>${results.map(r => `<li class="check-${r.level}">${r.level === 'ok' ? '✅' : r.level === 'warn' ? 'ℹ️' : '❌'} ${escapeHTML(r.text)}</li>`).join('')}</ul>
        </details>`;

    const parts = [];

    // Legend
    parts.push(section('👑 Legend', deck.legend ? '1/1' : '0/1',
        legend ? deckRowHTML(legend, deck.legend, 1, owned, need, removeBtn('remove-legend', deck.legend)) : '',
        'Tìm và thêm một thẻ Legend. Legend quyết định domain của deck.'));

    // Chosen Champion
    const champ = cardMap[deck.champion];
    parts.push(section('⭐ Chosen Champion', deck.champion ? '1/1' : '0/1',
        champ ? deckRowHTML(champ, deck.champion, 1, owned, need, removeBtn('remove-champion', deck.champion)) : '',
        champTag ? `Bấm ⭐ ở một unit ${escapeHTML(champTag)} khi thêm thẻ.` : 'Chọn Legend trước, rồi bấm ⭐ ở unit Champion tương ứng.'));

    // Main Deck theo loại
    const mainEntries = Object.entries(deck.main).filter(([, n]) => n > 0);
    const sortCards = (a, b) => (cardMap[a[0]]?.energy ?? 99) - (cardMap[b[0]]?.energy ?? 99) || baseName(cardMap[a[0]]).localeCompare(baseName(cardMap[b[0]]));
    const groups = {};
    mainEntries.forEach(e => {
        const t = MAIN_TYPES.includes(cardMap[e[0]]?.type) ? cardMap[e[0]].type : 'Khác';
        (groups[t] = groups[t] || []).push(e);
    });
    let mainBody = '';
    [...MAIN_TYPES, 'Khác'].forEach(t => {
        if (!groups[t]) return;
        const n = groups[t].reduce((a, e) => a + e[1], 0);
        mainBody += `<div class="deck-group-title">${t} · ${n}</div>`;
        mainBody += groups[t].sort(sortCards).map(([id, q]) => deckRowHTML(cardMap[id], id, q, owned, need, `
            <button class="qty-btn" data-deck-action="dec" data-id="${sid(id)}" aria-label="Bớt">−</button>
            <span class="qty-display">${q}</span>
            <button class="qty-btn" data-deck-action="inc" data-id="${sid(id)}" aria-label="Thêm">+</button>`)).join('');
    });
    parts.push(section('🃏 Main Deck', `${mainTotal(deck)}/${MAIN_SIZE}`, mainBody,
        'Thêm Unit, Spell, Gear. Chosen Champion tính là 1 trong 40 thẻ.'));

    // Rune
    const runeDoms = doms.length ? doms : [];
    let runeBody = '';
    if (runeDoms.length) {
        const extra = Object.keys(deck.runes).filter(d => deck.runes[d] > 0 && !runeDoms.includes(d));
        runeBody = `<div class="rune-rows">${[...runeDoms, ...extra].map(d => `
            <div class="rune-row${runeDoms.includes(d) ? '' : ' is-missing'}">
                <span class="tag domain-${escapeHTML(d)}">${escapeHTML(d)} Rune</span>
                <div class="deck-row-actions">
                    <button class="qty-btn" data-deck-action="rune-dec" data-id="${escapeHTML(d)}" aria-label="Bớt rune ${escapeHTML(d)}">−</button>
                    <span class="qty-display">${deck.runes[d] || 0}</span>
                    <button class="qty-btn" data-deck-action="rune-inc" data-id="${escapeHTML(d)}" aria-label="Thêm rune ${escapeHTML(d)}">+</button>
                </div>
            </div>`).join('')}</div>
            <button class="btn btn-ghost btn-small" data-deck-action="rune-split">Chia đều ${RUNE_SIZE} rune</button>`;
    }
    parts.push(section('🔷 Rune Deck', `${runeTotal(deck)}/${RUNE_SIZE}`, runeBody,
        'Chọn Legend trước. Rune chỉ được thuộc domain của Legend.'));

    // Battlefield
    const bfBody = deck.battlefields.map(id => deckRowHTML(cardMap[id], id, 1, owned, need, removeBtn('remove-battlefield', id))).join('');
    parts.push(section('🏞️ Battlefield', `${deck.battlefields.length}/${BATTLEFIELD_COUNT}`, bfBody,
        `Thêm ${BATTLEFIELD_COUNT} Battlefield khác tên nhau.`));

    // Thẻ còn thiếu
    const miss = missingList(deck);
    if (miss.length) {
        const n = miss.reduce((a, x) => a + x.missing, 0);
        parts.push(section('🛒 Còn thiếu so với bộ sưu tập', n,
            `<ul class="missing-list">${miss.map(x => `<li><span>${x.missing}× ${escapeHTML(x.name)}</span><span class="muted">có ${x.have}/${x.need}</span></li>`).join('')}</ul>
             <p class="deck-hint">Đếm cả bản thường và foil, gộp mọi bản in cùng tên. Rune không tính.</p>`));
    }

    el.innerHTML = parts.join('');
}

// Kết quả tìm thẻ để thêm vào deck
function renderDeckSearch() {
    const deck = currentDeck();
    const legend = cardMap[deck?.legend];
    const doms = cardDomains(legend);
    const champTag = legendChampionTag(legend);
    const q = document.getElementById('deck-search').value.trim().toLowerCase();
    let type = document.getElementById('deck-filter-type').value;
    const owned = ownedByName();

    // Chưa có Legend và chưa chọn loại: gợi ý chọn Legend trước
    const hint = document.getElementById('deck-search-hint');
    const autoLegend = !legend && !type && !q;
    if (autoLegend) type = 'Legend';
    hint.textContent = autoLegend ? 'Bắt đầu bằng việc chọn một Legend:' : '';

    const results = cardDatabase.filter(c => {
        if (c.type === 'Rune') return false;   // Rune thêm theo domain ở mục Rune Deck
        if (type === 'Champion') { if (!isChampionUnit(c)) return false; }
        else if (type && c.type !== type) return false;
        if (q && !c.name.toLowerCase().includes(q) && !c.id.toLowerCase().includes(q)) return false;
        // Đã chọn Legend: ẩn mọi Legend khác (bỏ Legend hiện tại thì hiện lại)
        if (legend && c.type === 'Legend' && c.id !== deck.legend) return false;
        // Luôn chỉ hiện thẻ hợp domain của Legend (khi đã chọn Legend)
        if (legend && c.type !== 'Legend') {
            if (cardDomains(c).some(d => !doms.includes(d))) return false;
            if (c.supertype === 'Signature' && champTag && !(c.tags || []).includes(champTag)) return false;
        }
        return true;
    }).sort((a, b) => a.name.localeCompare(b.name));

    const shown = results.slice(0, deckSearchLimit);
    document.getElementById('deck-search-count').textContent = `${results.length} thẻ`;
    const inDeck = id => {
        if (!deck) return 0;
        return (deck.main[id] || 0) + (deck.champion === id ? 1 : 0) + (deck.legend === id ? 1 : 0) + (deck.battlefields.includes(id) ? 1 : 0);
    };

    document.getElementById('deck-search-results').innerHTML = shown.map(c => {
        const sid = escapeHTML(c.id);
        const n = inDeck(c.id);
        const have = owned[baseName(c)] || 0;
        const canChamp = isChampionUnit(c) && (!champTag || (c.tags || []).includes(champTag));
        const label = c.type === 'Legend' ? (deck?.legend === c.id ? '✓' : 'Chọn')
            : c.type === 'Battlefield' ? (n ? '✓' : '＋') : '＋';
        return `
        <div class="deck-row${n ? ' in-deck' : ''}">
            ${thumbHTML(c)}
            <div class="deck-row-info">
                <div class="deck-row-name">${escapeHTML(c.name)}</div>
                <div class="deck-row-meta">
                    <span class="card-id">${sid}</span>
                    ${c.energy != null ? `<span class="deck-cost">${c.energy}⚡</span>` : ''}
                    ${domainTags(c)}
                    <span class="deck-owned ${have ? 'have' : 'none'}">Có ${have}</span>
                    ${n ? `<span class="deck-in">Trong deck: ${n}</span>` : ''}
                </div>
            </div>
            <div class="deck-row-actions">
                ${canChamp ? `<button class="qty-btn btn-star${deck?.champion === c.id ? ' active' : ''}" data-deck-action="add-champion" data-id="${sid}" title="Chọn làm Chosen Champion" aria-label="Chọn làm Chosen Champion">⭐</button>` : ''}
                <button class="qty-btn btn-plus" data-deck-action="add" data-id="${sid}" aria-label="Thêm vào deck">${label}</button>
            </div>
        </div>`;
    }).join('') || '<p class="deck-hint">Không tìm thấy thẻ phù hợp.</p>';

    const more = document.getElementById('deck-load-more');
    more.hidden = results.length <= shown.length;
    more.textContent = `Xem thêm (${results.length - shown.length})`;
}

// ---------- Nhập / xuất dạng text ----------
// Định dạng:
//   # Tên deck
//   Legend:
//   1 Agony's Embrace (RAD-153)
//   Champion:
//   1 ...
//   Main Deck:
//   3 Abandon (UNL-131)
//   Battlefields:
//   1 Altar of Blood (UNL-206)
//   Runes:
//   6 Body Rune
function deckToText(deck) {
    const line = (n, id) => `${n} ${cardMap[id]?.name || id} (${id})`;
    const out = [`# ${deck.name || 'Deck'}`];
    out.push('Legend:');
    if (deck.legend) out.push(line(1, deck.legend));
    out.push('', 'Champion:');
    if (deck.champion) out.push(line(1, deck.champion));
    out.push('', 'Main Deck:');
    Object.entries(deck.main).filter(([, n]) => n > 0)
        .sort((a, b) => (cardMap[a[0]]?.name || a[0]).localeCompare(cardMap[b[0]]?.name || b[0]))
        .forEach(([id, n]) => out.push(line(n, id)));
    out.push('', 'Battlefields:');
    deck.battlefields.forEach(id => out.push(line(1, id)));
    out.push('', 'Runes:');
    Object.entries(deck.runes).filter(([, n]) => n > 0).forEach(([d, n]) => out.push(`${n} ${d} Rune`));
    return out.join('\n') + '\n';
}

function missingToText(deck) {
    return missingList(deck).map(x => `${x.missing} ${x.name}${x.id ? ` (${x.id})` : ''}`).join('\n');
}

// Tìm thẻ theo mã hoặc tên. Ưu tiên bản in thường (không phải Signature/Overnumbered/Alt Art).
function findCard(text) {
    const t = text.trim();
    if (!t) return null;
    const byId = typeof resolveCardId === 'function' ? resolveCardId(t) : t;
    if (cardMap[byId]) return cardMap[byId];
    const lower = t.toLowerCase();
    const exact = cardDatabase.filter(c => c.name.toLowerCase() === lower);
    const pool = exact.length ? exact : cardDatabase.filter(c => baseName(c).toLowerCase() === lower);
    if (!pool.length) return null;
    return pool.find(c => baseName(c) === c.name) || pool[0];
}

function textToDeck(text) {
    const lines = (text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!lines.length) return null;

    const deck = newDeckObject('Deck nhập');
    const unknown = [];
    let section = null;

    for (const raw of lines) {
        if (raw.startsWith('#')) {
            const name = raw.replace(/^#+\s*/, '');
            if (name && deck.name === 'Deck nhập') deck.name = name;
            continue;
        }
        if (raw.startsWith('//')) continue;
        // Tiêu đề mục, vd "Main Deck:", "Runes (12)"
        const head = raw.toLowerCase().replace(/[:\s]*(\(\d+\))?[:\s]*$/, '');
        if (/^(legend|champion|chosen champion|main( deck)?|deck|battlefields?|runes?( deck)?|sideboard|side deck)$/.test(head)) {
            section = head.startsWith('legend') ? 'legend'
                : head.includes('champion') ? 'champion'
                : head.startsWith('battlefield') ? 'battlefield'
                : head.startsWith('rune') ? 'rune'
                : head.startsWith('side') ? 'side'
                : 'main';
            continue;
        }
        if (section === 'side') continue;   // Sideboard chưa hỗ trợ

        const m = raw.match(/^(\d+)\s*x?\s+(.+)$/i);
        const n = m ? parseInt(m[1], 10) : 1;
        let rest = (m ? m[2] : raw).trim();

        // Rune theo domain, vd "6 Fury Rune"
        const rune = rest.match(/^(Fury|Calm|Mind|Body|Chaos|Order)\s+Rune\b/i);
        if (rune) {
            const d = RUNE_DOMAINS.find(x => x.toLowerCase() === rune[1].toLowerCase());
            deck.runes[d] = (deck.runes[d] || 0) + n;
            continue;
        }

        // "Tên (MÃ)": thử mã trong ngoặc trước, rồi tới tên
        let card = null;
        const paren = rest.match(/^(.*)\(([^()]+)\)\s*$/);
        if (paren) {
            const pid = resolveCardId(paren[2].trim());
            if (cardMap[pid]) card = cardMap[pid];
        }
        if (!card) card = findCard(rest) || (paren ? findCard(paren[1]) : null);
        if (!card) { unknown.push(raw); continue; }

        const target = section === 'legend' || section === 'champion' || section === 'battlefield'
            ? section
            : (section === 'rune' ? 'rune' : defaultSlot(card));
        if (target === 'legend') deck.legend = card.id;
        else if (target === 'champion') {
            deck.champion = card.id;
            if (n > 1) deck.main[card.id] = (deck.main[card.id] || 0) + n - 1;
        } else if (target === 'battlefield') {
            if (!deck.battlefields.includes(card.id)) deck.battlefields.push(card.id);
        } else if (target === 'rune') {
            const d = cardDomains(card)[0];
            if (d) deck.runes[d] = (deck.runes[d] || 0) + n;
        } else {
            deck.main[card.id] = (deck.main[card.id] || 0) + n;
        }
    }

    // Không có mục Champion: lấy unit Champion hợp với Legend trong Main Deck
    if (!deck.champion && deck.legend) {
        const tag = legendChampionTag(cardMap[deck.legend]);
        const id = Object.keys(deck.main).find(i => isChampionUnit(cardMap[i]) && (cardMap[i].tags || []).includes(tag));
        if (id) {
            deck.champion = id;
            if (--deck.main[id] <= 0) delete deck.main[id];
        }
    }
    deck.updated = Date.now();
    return { deck, unknown };
}
