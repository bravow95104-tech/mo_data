// ==========================================
// 後台全站找資料：一個名稱出現在哪些資料表、哪一筆、哪一格
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { app, escHtml, escRe, fetchAllRows, tt } from './admin-core.js'
import { trashLabel } from './admin-history.js'
import { NAME_FIELD, TABLE_TITLE } from './admin-rename.js'

const CACHE_MS = 5 * 60 * 1000;  // 5 分鐘內再找不用重抓；後台有存檔的表會馬上重抓
const MAX_ROWS = 50;             // 每張表最多列幾筆
const SKIP_COLS = new Set(['id', 'created_at', 'updated_at', 'sort_id', 'points']);
let last = { kw: '', exact: false };
let runNo = 0;

// 每張資料表只查一次（有兩頁共用一張表的話用第一頁）
const tablePages = () => {
    const seen = new Map();
    Object.entries(TABLE_CONFIGS).forEach(([page, c]) => { if (c?.tableName && !seen.has(c.tableName)) seen.set(c.tableName, page); });
    return [...seen];
};
async function rowsOf(table) {
    const hit = app.findCache.get(table);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.rows;
    const rows = await fetchAllRows(table, '*');
    app.findCache.set(table, { at: Date.now(), rows });
    return rows;
}
const cellText = (v, f) => {
    if (v === null || v === undefined || v === '') return '';
    const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return f?.type === 'richtext' ? t.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ') : t;
};
// 每一筆的標題；沒有名稱欄的表（例如世界掉落）用列表上顯示的前兩欄
const rowTitle = (r, config) => {
    const t = trashLabel({ row: r });
    if (!t.startsWith('id ')) return t;
    return (config.displayFields || []).filter(k => k !== 'sort_id').slice(0, 2).map(k => tt(r[k]).slice(0, 20)).filter(Boolean).join('／') || t;
};
// 只找完整名稱：前後要是分隔符號或數量，例如找「火星」不會找到「火星石」
const SEP = '\\s、,，.．。+＋/／|;；:：!！?？~～&^"\'<>「」『』【】()（）\\[\\]\\-';
const matcher = (kw, exact) => exact
    ? new RegExp(`(?<=^|[${SEP}])${escRe(kw)}(?=$|[${SEP}\\d×xX*])`, 'i')
    : new RegExp(escRe(kw), 'i');
function snippet(text, re) {
    const m = re.exec(text);
    const from = Math.max(0, m.index - 20), end = m.index + m[0].length;
    return (from ? '…' : '') + escHtml(text.slice(from, m.index)) + `<mark>${escHtml(m[0])}</mark>` + escHtml(text.slice(end, end + 30)) + (text.length > end + 30 ? '…' : '');
}

export function renderFindView() {
    const box = document.getElementById('healthView');
    box.innerHTML = `<div class="table-card health-card">
            <p style="margin-top:0; color:#475569; line-height:1.7;">輸入名稱，會列出它出現在哪些資料表的哪一格，按「修改」直接打開那一筆。第一次找要把資料都讀進來，會多等一下。</p>
            <div class="find-bar">
                <input type="search" id="findInput" placeholder="例如道具、怪物、地圖、英雄名稱…" autocomplete="off" aria-label="要找的名稱">
                <label><input type="checkbox" id="findExact"> 只找完整名稱</label>
            </div>
            <div id="findResult" style="margin-top:16px;"></div></div>`;
    const input = document.getElementById('findInput'), exact = document.getElementById('findExact');
    input.value = last.kw; exact.checked = last.exact;
    let timer = null;
    const go = () => { clearTimeout(timer); last = { kw: input.value.trim(), exact: exact.checked }; runFind(); };
    input.addEventListener('input', (e) => { clearTimeout(timer); if (!e.isComposing) timer = setTimeout(go, 350); });
    input.addEventListener('compositionend', () => { clearTimeout(timer); timer = setTimeout(go, 350); }); // 注音選完字才找
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) go(); });
    exact.addEventListener('change', go);
    if (last.kw) runFind();
    input.focus({ preventScroll: true });
}
async function runFind() {
    const no = ++runNo;
    const out = () => (no === runNo && app.currentTable === 'find') ? document.getElementById('findResult') : null;
    const { kw, exact } = last;
    if (!kw) { const b = out(); if (b) b.innerHTML = ''; return; }
    const re = matcher(kw, exact);
    const tables = tablePages();
    let done = 0;
    const show = (html) => { const b = out(); if (b) b.innerHTML = html; };
    const wait = setTimeout(() => show('<p class="field-hint">讀取資料中…</p>'), 150);
    const failed = [];
    const groups = await Promise.all(tables.map(async ([table, page]) => {
        const config = TABLE_CONFIGS[page];
        const fields = new Map((config.fields || []).map(f => [f.id, f]));
        const nameField = NAME_FIELD[table];
        let rows;
        try { rows = await rowsOf(table); } catch { failed.push(TABLE_TITLE(table)); return null; }
        done++;
        const hits = [];
        rows.forEach(r => {
            const cells = Object.keys(r).filter(k => !SKIP_COLS.has(k)).map(k => [k, cellText(r[k], fields.get(k))]).filter(([, t]) => t && re.test(t));
            if (cells.length) hits.push({ r, cells, self: !!nameField && tt(r[nameField]).toLowerCase() === kw.toLowerCase() });
        });
        if (!hits.length) return null;
        hits.sort((a, b) => b.self - a.self); // 名稱完全一樣的排前面
        return { page, fields, hits, title: TABLE_TITLE(table), self: hits[0].self };
    }));
    clearTimeout(wait);
    const found = groups.filter(Boolean).sort((a, b) => b.self - a.self);
    const total = found.reduce((n, g) => n + g.hits.length, 0);
    show((failed.length ? `<p style="color:#b45309;">這些資料表讀不到，沒有找：${failed.map(escHtml).join('、')}</p>` : '')
        + (total ? `<p style="margin:0 0 10px;"><b>「${escHtml(kw)}」出現在 ${found.length} 張資料表，共 ${total} 筆</b></p>` : `<p>${done} 張資料表都找不到「${escHtml(kw)}」。</p>`)
        + found.map(g => `<details class="health-group" open><summary>${escHtml(g.title)}（${g.hits.length} 筆）</summary>${g.hits.slice(0, MAX_ROWS).map(({ r, cells }) => `
            <div class="find-row"><div><b>${escHtml(rowTitle(r, TABLE_CONFIGS[g.page]))}</b><br>${cells.slice(0, 5).map(([k, t]) => `<span class="muted">${escHtml(String(g.fields.get(k)?.label || k).replace(/\s*[（(].*$/, ''))}：</span>${snippet(t, re)}`).join('<br>')}${cells.length > 5 ? `<br><span class="muted">…還有 ${cells.length - 5} 格</span>` : ''}</div>
            <button type="button" class="btn btn-edit" onclick="goEdit('${g.page}','${escHtml(r.id)}')"><i class="fas fa-edit"></i> 修改</button></div>`).join('')}${g.hits.length > MAX_ROWS ? `<p class="field-hint">只列出前 ${MAX_ROWS} 筆，還有 ${g.hits.length - MAX_ROWS} 筆。</p>` : ''}</details>`).join(''));
}
// 列表搜尋找不到時的按鈕：帶著關鍵字過來
window.findEverywhere = () => {
    last = { kw: document.getElementById('globalSearch').value.trim(), exact: false };
    document.querySelector('.nav-item[data-page="find"]')?.click();
};
