// ==========================================
// 後台列表：載入、篩選、搜尋、排序、批次修改／刪除、匯出 CSV、插入
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { supabase, app, escHtml, sortZh, sleep, tt } from './admin-core.js'
import { showToast } from './admin-ui.js'
import { invalidateCachesFor, preloadFormLists } from './admin-suggest.js'
import { suggestScopedSortId, afterFormFilled, setFieldValue } from './admin-form.js'
import { NAME_FIELD } from './admin-rename.js'
import { pushTrash, changedValues, undoAction } from './admin-history.js'
import { readPageFilters, rememberPageFilter, writeHash } from './admin-nav.js'
import { verifySessionBeforeAction } from './admin-main.js'

// ---------- 4. 篩選 ＋ 7. 記住上一筆 ----------
export const FILTER_EMPTY = '__empty__';
export function getFilterField(config) {
    if (!config) return null;
    if (config.filterField !== undefined) return config.filterField;
    return config.coordPicker?.mapField || config.polygonPicker?.mapField
        || (config.fields || []).find(f => f.ref === 'map' && f.id !== 'to_map')?.id || null;
}
export function setupFilterBar() {
    const bar = document.getElementById('filterBar');
    const config = TABLE_CONFIGS[app.currentTable];
    const ff = getFilterField(config);
    if (!bar) return;
    if (!ff) { bar.style.display = 'none'; bar.innerHTML = ''; return; }
    const label = config.filterLabel || String(config.fields.find(f => f.id === ff)?.label || ff).replace(/\s*[（(].*$/, '').trim();
    bar.innerHTML = `<label for="tableFilter"><i class="fas fa-filter"></i> 只看這個${escHtml(label)}：</label><select id="tableFilter"><option value="">全部</option></select><span id="filterCount"></span>`;
    bar.style.display = 'flex';
    document.getElementById('tableFilter').onchange = (e) => { rememberPageFilter(app.currentTable, e.target.value); applyFilters(); };
}
function refreshFilterOptions() {
    const sel = document.getElementById('tableFilter');
    const ff = getFilterField(TABLE_CONFIGS[app.currentTable]);
    if (!sel || !ff) return;
    const keep = sel.value;
    const counts = new Map();
    app.allData.forEach(d => { const v = String(d[ff] ?? '').trim(); counts.set(v, (counts.get(v) || 0) + 1); });
    const names = [...counts.keys()].filter(Boolean).sort(sortZh);
    sel.innerHTML = `<option value="">全部（${app.allData.length}）</option>`
        + names.map(n => `<option value="${escHtml(n)}">${escHtml(n)}（${counts.get(n)}）</option>`).join('')
        + (counts.get('') ? `<option value="${FILTER_EMPTY}">（空白）（${counts.get('')}）</option>` : '');
    if ([...sel.options].some(o => o.value === keep)) sel.value = keep;
}
// keepRows：重畫但維持目前已經列出的筆數（存檔後、取消選取）；其他情況（換篩選、搜尋、排序）從頭列起
function applyFilters({ keepRows = false } = {}) {
    if (!TABLE_CONFIGS[app.currentTable]) return;
    const kw = (document.getElementById('globalSearch')?.value || '').toLowerCase();
    const ff = getFilterField(TABLE_CONFIGS[app.currentTable]);
    const fv = document.getElementById('tableFilter')?.value || '';
    let rows = app.allData;
    if (ff && fv) rows = rows.filter(d => fv === FILTER_EMPTY ? !String(d[ff] ?? '').trim() : String(d[ff] ?? '').trim() === fv);
    if (kw) rows = rows.filter(d => Object.values(d).some(v => (v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')).toLowerCase().includes(kw)));
    rows = sortRows(rows);
    visibleRows = rows;
    if (!keepRows) { shownCount = ROW_STEP; document.getElementById('tableView').scrollTop = 0; }
    renderTable(rows);
    renderBulkBar();
    syncBulkAll();
    const fc = document.getElementById('filterCount');
    if (fc) fc.textContent = (fv || kw) ? `顯示 ${rows.length} 筆` : '';
    writeHash();
}

// ---------- 插在這筆後面 ----------
const canInsertAfter = (config) => !!config && (config.fields || []).some(f => f.id === 'sort_id') && !config.orderBy && !['changelog', 'skills', 'skill_levels'].includes(app.currentTable);
window.insertAfterItem = async (id) => {
    const item = app.allData.find(d => String(d.id) === String(id));
    if (!item) return;
    await window.openAddModal();
    if (document.getElementById('editModal').style.display !== 'block') return;
    const config = TABLE_CONFIGS[app.currentTable];
    // 同一張地圖／同一類的欄位帶過來
    const keep = new Set([config.sortScope, getFilterField(config), ...(config.insertKeep || [])].filter(Boolean));
    keep.forEach(fid => { const el = document.getElementById('edit-' + fid); if (el) setFieldValue(el, item[fid]); });
    const sortEl = document.getElementById('edit-sort_id');
    if (sortEl) { sortEl.value = (parseInt(item.sort_id) || 0) + 1; sortEl.dataset.manual = '1'; }
    const nf = NAME_FIELD[config.tableName];
    document.getElementById('modalTitle').innerText = `新增（插在「${tt((nf && item[nf]) || item.name || item.item || item.items || item.col1 || item.zone_name || item.npc_name || '')}」後面）`;
    afterFormFilled();
    app.isDirty = false;
};

// ---------- 列表每列的直達按鈕（例如分區 → 掉落、怪物）----------
function rowLinksHtml(config, item) {
    return (config.rowLinks || []).map((l, i) => `<button class="btn btn-link" onclick="jumpRowLink(${i}, '${item.id}')" title="${escHtml(l.title || '')}"><i class="fas ${l.icon || 'fa-arrow-right'}"></i> <span class="btn-text">${escHtml(l.label)}</span></button>`).join('');
}
export async function waitTableLoaded(page) {
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
        if (app.currentTable !== page) return false;
        if (app.loadedTableName === page) return true;
        await sleep(150);
    }
    return false;
}
window.jumpRowLink = async (i, id) => {
    const config = TABLE_CONFIGS[app.currentTable];
    const link = config.rowLinks?.[i];
    const item = app.allData.find(d => String(d.id) === String(id));
    if (!link || !item) return;
    const values = Object.fromEntries(Object.entries(link.set).map(([to, from]) => [to, tt(item[from])]));
    const nav = document.querySelector(`.nav-item[data-page="${link.page}"]`);
    if (!nav) return;
    app.loadedTableName = null;
    nav.click();
    if (!await waitTableLoaded(link.page)) return;
    const target = TABLE_CONFIGS[link.page];
    const ff = getFilterField(target);
    const sel = document.getElementById('tableFilter');
    if (ff && sel) {
        // 換成這筆的地圖；沒有就清掉之前留著的篩選，免得要找的資料被藏起來
        const want = values[ff] && [...sel.options].some(o => o.value === values[ff]) ? values[ff] : '';
        if (sel.value !== want) { sel.value = want; rememberPageFilter(link.page, want); applyFilters(); }
    }
    const hits = app.allData.filter(d => Object.entries(values).every(([k, v]) => tt(d[k]) === v));
    if (link.single && hits.length === 1) return window.openEditModal(hits[0].id);
    if (hits.length) {
        const kw = document.getElementById('globalSearch');
        const extra = Object.entries(values).find(([k]) => k !== ff);
        if (kw && extra) { kw.value = extra[1]; applyFilters(); }
        showToast(`已列出「${Object.values(values).join('／')}」的 ${hits.length} 筆；要再加就按「新增」`);
        return;
    }
    await window.openAddModal();
    Object.entries(values).forEach(([k, v]) => { const el = document.getElementById('edit-' + k); if (el) setFieldValue(el, v); });
    suggestScopedSortId();
    afterFormFilled();
    app.isDirty = false;
    showToast('這個分區還沒有資料，已幫你開好新增並填好地圖和分區');
};

// =====================================================================
// 🧰 後台便利工具（第二批）：排序、勾選批次修改、匯出 CSV、日期、特殊標記、一鍵帶入
// =====================================================================

// ---------- 列表點標題排序 ----------
let sortState = { table: null, field: null, dir: 1 };
function sortRows(rows) {
    if (sortState.table !== app.currentTable || !sortState.field) return rows;
    const k = sortState.field, dir = sortState.dir;
    const num = (v) => (v === null || v === undefined || String(v).trim() === '' || isNaN(Number(v))) ? null : Number(v);
    return rows.slice().sort((a, b) => {
        const na = num(a[k]), nb = num(b[k]);
        const ea = a[k] == null || String(a[k]).trim() === '', eb = b[k] == null || String(b[k]).trim() === '';
        if (ea !== eb) return ea ? 1 : -1; // 空白永遠排最後
        if (na !== null && nb !== null) return (na - nb) * dir;
        return String(a[k] ?? '').localeCompare(String(b[k] ?? ''), 'zh-Hant', { numeric: true }) * dir;
    });
}
function bindHeaderSort() {
    const config = TABLE_CONFIGS[app.currentTable];
    document.querySelectorAll('#tableHead th[data-sort]').forEach(th => {
        const field = th.dataset.sort;
        const mark = th.querySelector('.sort-mark');
        if (mark) mark.textContent = (sortState.table === app.currentTable && sortState.field === field) ? (sortState.dir > 0 ? ' ▲' : ' ▼') : '';
        th.onclick = (e) => {
            if (e.target.closest('.resizer')) return;
            if (sortState.table === app.currentTable && sortState.field === field) {
                if (sortState.dir > 0) sortState.dir = -1; else sortState = { table: null, field: null, dir: 1 }; // 第三下取消排序
            } else sortState = { table: app.currentTable, field, dir: 1 };
            bindHeaderSort();
            applyFilters();
        };
    });
}
function tableHeadHtml(config) {
    const canBulk = !['skills', 'skill_levels'].includes(app.currentTable);
    return `<tr>${canBulk ? '<th class="bulk-col"><input type="checkbox" id="bulkAll" title="全選目前列表"></th>' : ''}${config.tableCols.map((c, i) =>
        i < config.displayFields.length
            ? `<th data-sort="${escHtml(config.displayFields[i])}" class="sortable" title="點一下排序">${c}<span class="sort-mark"></span><div class="resizer"></div></th>`
            : `<th>${c}<div class="resizer"></div></th>`).join('')}</tr>`;
}
export let visibleRows = [];
function bulkCellHtml(item) {
    if (['skills', 'skill_levels'].includes(app.currentTable)) return '';
    return `<td class="bulk-col" data-label="選取"><input type="checkbox" class="bulk-check" value="${escHtml(item.id)}" ${app.selectedIds.has(String(item.id)) ? 'checked' : ''}></td>`;
}
function bulkFieldOptions(config) {
    // 名稱這類必填的主鍵欄位不給批次改（全部改成同一個名字沒有意義，也容易誤按）
    return (config.fields || []).filter(f => !f.readOnly && f.id !== 'points' && f.type !== 'checkbox' && !f.relation && !(f.required && !f.bulkEdit && !f.ref && f.type !== 'select' && f.type !== 'number'));
}
function renderBulkBar() {
    const bar = document.getElementById('bulkBar');
    const config = TABLE_CONFIGS[app.currentTable];
    if (!bar || !config) return;
    const n = app.selectedIds.size;
    if (!n) { bar.style.display = 'none'; bar.innerHTML = ''; return; }
    const prevField = document.getElementById('bulkField')?.value, prevValue = document.getElementById('bulkValue')?.value; // 重畫時保留剛剛選的
    const fields = bulkFieldOptions(config);
    bar.style.display = 'flex';
    bar.innerHTML = `<b>已選 ${n} 筆</b>
            <span>把</span><select id="bulkField">${fields.map(f => `<option value="${escHtml(f.id)}">${escHtml(String(f.label).replace(/\s*[（(].*$/, ''))}</option>`).join('')}</select>
            <span>改成</span><span id="bulkValueBox"></span>
            <button type="button" class="btn btn-primary" id="bulkApply"><i class="fas fa-check"></i> 套用</button>
            <button type="button" class="btn btn-delete" id="bulkDelete"><i class="fas fa-trash-alt"></i> 刪除選取</button>
            <button type="button" class="btn" style="background:#f1f5f9;" id="bulkClear">取消選取</button>`;
    const sel = document.getElementById('bulkField');
    const drawValue = () => {
        const f = fields.find(x => x.id === sel.value);
        const box = document.getElementById('bulkValueBox');
        box.innerHTML = f && f.type === 'select'
            ? `<select id="bulkValue">${(f.options || []).map(o => `<option value="${escHtml(o)}">${escHtml(o === '' ? '（空白）' : o)}</option>`).join('')}</select>`
            : `<input id="bulkValue" type="${f && (f.type === 'number' || f.type === 'date') ? f.type : 'text'}" placeholder="留空＝清空" ${f && f.ref ? `list="dl-bulk"` : ''}>`;
    };
    const ff = getFilterField(config);
    if (prevField && fields.some(x => x.id === prevField)) sel.value = prevField;
    else if (ff && fields.some(x => x.id === ff)) sel.value = ff; // 預設選篩選用的欄位（例如地圖、部位）
    sel.onchange = drawValue; drawValue();
    if (prevField === sel.value && prevValue != null) document.getElementById('bulkValue').value = prevValue;
    document.getElementById('bulkApply').onclick = bulkApply;
    document.getElementById('bulkDelete').onclick = bulkDelete;
    document.getElementById('bulkClear').onclick = () => { app.selectedIds.clear(); applyFilters({ keepRows: true }); };
}
async function bulkApply() {
    const config = TABLE_CONFIGS[app.currentTable];
    const f = bulkFieldOptions(config).find(x => x.id === document.getElementById('bulkField').value);
    if (!f) return;
    let v = document.getElementById('bulkValue').value;
    if (f.emptyNull && v === '') v = null;
    if (f.type === 'number') { v = String(v).trim() === '' ? (f.id === 'sort_id' ? 0 : null) : Number(v); if (Number.isNaN(v)) { alert('請填數字'); return; } }
    else if (f.ref || f.bulkEdit) v = String(v).trim();
    if (f.required && f.bulkEdit && !v) { alert(`「${f.label}」不能空白`); return; }
    const ids = [...app.selectedIds];
    if (!confirm(`確定把這 ${ids.length} 筆的「${f.label}」都改成「${v === null || v === '' ? '（空白）' : v}」嗎？`)) return;
    if (!await verifySessionBeforeAction()) return;
    const undoList = f.id === 'sort_id' ? [] : app.allData.filter(d => app.selectedIds.has(String(d.id))).flatMap(d => changedValues(config.tableName, d.id, d, { [f.id]: v }));
    const { error } = await supabase.from(config.tableName).update({ [f.id]: v }).in('id', ids);
    if (error) { alert('❌ 修改失敗：' + error.message); return; }
    invalidateCachesFor(config.tableName);
    app.selectedIds.clear();
    showToast(`✅ 已修改 ${ids.length} 筆`, undoAction(undoList));
    loadTableData({ quiet: true });
}
async function bulkDelete() {
    const config = TABLE_CONFIGS[app.currentTable];
    const ids = [...app.selectedIds];
    if (!confirm(`確定要刪除這 ${ids.length} 筆資料嗎？\n（刪掉的會先留在這台電腦的「最近刪除」，按錯可以救回）`)) return;
    if (!await verifySessionBeforeAction()) return;
    const doomed = app.allData.filter(d => app.selectedIds.has(String(d.id)));
    const { error } = await supabase.from(config.tableName).delete().in('id', ids);
    if (!error) pushTrash(doomed);
    if (error) { alert('❌ 刪除失敗：' + error.message); return; }
    invalidateCachesFor(config.tableName);
    app.selectedIds.clear();
    showToast(`✅ 已刪除 ${ids.length} 筆（可以到「最近刪除」救回）`);
    loadTableData({ quiet: true });
}
document.addEventListener('change', (e) => {
    if (e.target.classList?.contains('bulk-check')) {
        e.target.checked ? app.selectedIds.add(e.target.value) : app.selectedIds.delete(e.target.value);
        renderBulkBar();
        syncBulkAll();
    } else if (e.target.id === 'bulkAll') {
        visibleRows.forEach(r => e.target.checked ? app.selectedIds.add(String(r.id)) : app.selectedIds.delete(String(r.id)));
        document.querySelectorAll('.bulk-check').forEach(cb => { cb.checked = e.target.checked; });
        renderBulkBar();
    }
});
function syncBulkAll() {
    const all = document.getElementById('bulkAll');
    if (all) all.checked = visibleRows.length > 0 && visibleRows.every(r => app.selectedIds.has(String(r.id)));
}

// ---------- 匯出 CSV ----------
window.exportCsv = () => {
    const config = TABLE_CONFIGS[app.currentTable];
    if (!config) return;
    const rows = visibleRows.length ? visibleRows : app.allData;
    if (!rows.length) { alert('沒有資料可以匯出'); return; }
    const keys = [...new Set(rows.flatMap(r => Object.keys(r)))];
    const cell = (v) => {
        if (v === null || v === undefined) return '';
        const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
        return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    const csv = '\ufeff' + [keys.join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n');
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${config.title.replace('管理', '')}_${stamp}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

// 載入資料
// opts.quiet：存檔、刪除後重抓，不清空畫面、捲動位置不動；opts.highlightId：重抓後亮一下那一列
export async function loadTableData(opts = {}) {
    const config = TABLE_CONFIGS[app.currentTable];
    if (!config) return;
    const tbody = document.getElementById('tableBody');
    const thead = document.getElementById('tableHead');
    const quiet = !!opts.quiet && app.loadedTableName === app.currentTable;

    if (!quiet) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; padding: 40px;">正在載入...</td></tr>';
        thead.innerHTML = tableHeadHtml(config);
        bindHeaderSort();
        // 綁定調整寬度事件
        initResizableColumns();
    }

    // 🚀 Supabase 一次最多回傳 1000 筆，超過的要分批抓，不然後面的資料會看不到
    // 排序最後再加 id，同一個 sort_id 的資料分批時順序才固定，不會漏抓或重複
    const PAGE_SIZE = 1000;
    const pageQuery = (from) => {
        let query = supabase.from(config.tableName).select('*');
        // 針對更新日誌做特殊排序：Tips 置頂，其餘按 sort_id 降冪
        if (app.currentTable === 'changelog') {
            query = query
                .order('is_tips', { ascending: false }) // '是' 排在 '否' 之前
                .order('sort_id', { ascending: false }); // 數字大的（新的）在前面
        } else if (config.orderBy) {
            // 沒有 sort_id 欄位的表（例如地圖出沒怪物）用指定欄位排序
            query = query.order(config.orderBy, { ascending: true });
        } else {
            query = query.order('sort_id', { ascending: true });
        }
        return query.order('id', { ascending: true }).range(from, from + PAGE_SIZE - 1);
    };

    const loadingTable = app.currentTable;
    let data = [];
    let error = null;
    for (let from = 0; ; from += PAGE_SIZE) {
        const res = await pageQuery(from);
        if (res.error) { error = res.error; break; }
        data = data.concat(res.data);
        if (res.data.length < PAGE_SIZE) break;
    }
    // 載入途中切到別的頁面了，這份資料就不要用
    if (loadingTable !== app.currentTable) return;

    if (error) {
        alert('載入失敗: ' + error.message);
        document.getElementById('stat-count').innerText = '錯誤';
        return;
    }

    let processedData = data;
    // 針對更新日誌進行「絕對置頂」排序
    if (app.currentTable === 'changelog') {
        processedData = data.sort((a, b) => {
            const aTip = a.is_tips === '是' ? 1 : 0;
            const bTip = b.is_tips === '是' ? 1 : 0;
            // 1. 先比是否為 Tips (1 在前)
            if (aTip !== bTip) return bTip - aTip;
            // 2. 同樣是 Tips 或同樣不是，則比 sort_id (大在前)
            return (b.sort_id || 0) - (a.sort_id || 0);
        });
    }

    app.allData = processedData;
    app.loadedTableName = app.currentTable;

    // 🚀 維持搜尋關鍵字：如果搜尋框有字，重新載入後自動套用過濾
    refreshFilterOptions();
    // 剛切到這頁：套用這頁上次選的篩選（或網址上的篩選）
    if (app.pendingFilterRestore === app.currentTable) {
        app.pendingFilterRestore = null;
        const sel = document.getElementById('tableFilter');
        const want = readPageFilters()[app.currentTable];
        if (sel && want && [...sel.options].some(o => o.value === want)) sel.value = want;
    }
    if (quiet) rerenderKeepingPlace(opts.highlightId);
    else applyFilters();

    if (document.getElementById('stat-count')) {
        document.getElementById('stat-count').innerText = processedData.length;
    }
    // 趁空檔先把表單要用的清單抓好，按「新增／編輯」時就不用等
    const page = app.currentTable;
    setTimeout(() => { if (app.currentTable === page) preloadFormLists(); }, 400);
}

// 重畫列表但捲動位置不動，剛改的那一列亮一下
function rerenderKeepingPlace(highlightId) {
    const tv = document.getElementById('tableView'), content = document.querySelector('.content'), doc = document.scrollingElement;
    const pos = [tv.scrollTop, content ? content.scrollTop : 0, doc.scrollTop];
    applyFilters({ keepRows: true });
    tv.scrollTop = pos[0];
    if (content) content.scrollTop = pos[1];
    doc.scrollTop = pos[2];
    flashRow(highlightId);
}
function flashRow(id) {
    if (id == null || id === '') return;
    showRowsUntil(visibleRows.findIndex(d => String(d.id) === String(id))); // 還沒列到的先列出來
    const tr = document.querySelector(`#tableBody tr[data-id="${CSS.escape(String(id))}"]`);
    if (!tr) return;
    tr.classList.remove('row-flash'); void tr.offsetWidth; tr.classList.add('row-flash');
    // 看不到這一列（例如新增的排在最後面）就捲過去
    const r = tr.getBoundingClientRect();
    const tv = document.getElementById('tableView');
    const box = tv.scrollHeight > tv.clientHeight ? tv.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const headH = tv.querySelector('thead')?.offsetHeight || 0;
    if (r.top < box.top + headH || r.bottom > box.bottom) tr.scrollIntoView({ block: 'center' });
}

// 只重抓存檔的那一筆（比整張表重抓快很多）；抓不到就整張安靜重抓
export async function refreshOneRow(id) {
    const config = TABLE_CONFIGS[app.currentTable];
    const { data, error } = await supabase.from(config.tableName).select('*').eq('id', id).maybeSingle();
    const i = app.allData.findIndex(d => String(d.id) === String(id));
    if (error || !data || i < 0) return loadTableData({ quiet: true, highlightId: id });
    app.allData[i] = data;
    refreshFilterOptions();
    rerenderKeepingPlace(id);
}

// 列表格子：內容一律當文字顯示（不會被當成網頁語法），太長的截短，滑鼠移上去看全文
const CELL_MAX = 60;
function cellHtml(v) {
    if (v === null || v === undefined || v === '') return '-';
    const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (t.length <= CELL_MAX) return escHtml(t);
    return `<span class="cell-long" title="${escHtml(t.slice(0, 1500))}">${escHtml(t.slice(0, CELL_MAX))}…</span>`;
}

function renderTable(data) {
    const config = TABLE_CONFIGS[app.currentTable];
    const tbody = document.getElementById('tableBody');
    moreObserver.disconnect();

    if (data.length === 0) {
        const kw = document.getElementById('globalSearch')?.value.trim();
        tbody.innerHTML = `<tr><td colspan="${COL_ALL}" style="text-align: center; padding: 40px;">無資料${kw ? `<br><button type="button" class="btn" style="background:#eef2ff; color:#3730a3; margin-top:12px;" onclick="findEverywhere()"><i class="fas fa-magnifying-glass"></i> 到其他資料表找「${escHtml(kw)}」</button>` : ''}</td></tr>`;
        return;
    }
    tbody.innerHTML = rowsHtml(config, data.slice(0, shownCount));
    placeMoreRow();
}

// ---------- 長列表分段畫：先畫一部分，快捲到底時自動接著畫 ----------
const ROW_STEP = 150;
const COL_ALL = 30; // 比任何一張表的欄數都多，讓整列合併成一格
let shownCount = ROW_STEP;
const moreObserver = new IntersectionObserver((es) => { if (es.some(e => e.isIntersecting)) showRowsUntil(shownCount + ROW_STEP - 1); }, { rootMargin: '600px', scrollMargin: '600px' });
function placeMoreRow() {
    moreObserver.disconnect();
    document.getElementById('moreRows')?.remove();
    const left = visibleRows.length - shownCount;
    if (left <= 0) return;
    document.getElementById('tableBody').insertAdjacentHTML('beforeend', `<tr id="moreRows"><td colspan="${COL_ALL}">往下捲會繼續列出（還有 ${left} 筆）</td></tr>`);
    moreObserver.observe(document.getElementById('moreRows'));
}
// 至少列到第 index 筆（從 0 算）
function showRowsUntil(index) {
    if (index < shownCount || shownCount >= visibleRows.length) return;
    const from = shownCount;
    shownCount = Math.min(visibleRows.length, Math.max(index + 20, from + ROW_STEP));
    document.getElementById('moreRows')?.remove();
    document.getElementById('tableBody').insertAdjacentHTML('beforeend', rowsHtml(TABLE_CONFIGS[app.currentTable], visibleRows.slice(from, shownCount)));
    placeMoreRow();
}
function rowsHtml(config, rows) {
    const headers = config.tableCols;
    return rows.map(item => `
            <tr data-id="${escHtml(item.id)}">
                ${bulkCellHtml(item)}
                ${config.displayFields.map((f, i) => `
                    <td data-label="${headers[i] || ''}">${cellHtml(item[f])}</td>
                `).join('')}
                <td data-label="操作">
                    <button class="btn btn-edit" onclick="openEditModal('${item.id}')">
                        <i class="fas fa-edit"></i> <span class="btn-text">編輯</span>
                    </button>
                    ${rowLinksHtml(config, item)}
                    ${canInsertAfter(config) ? `<button class="btn btn-insert" onclick="insertAfterItem('${item.id}')" title="新增一筆，排在這筆的下一個（後面的會自動往後挪）">
                        <i class="fas fa-level-down-alt"></i> <span class="btn-text">插入</span>
                    </button>` : ''}
                    ${['skills', 'skill_levels'].includes(app.currentTable) ? '' : `<button class="btn btn-copy" onclick="copyItem('${item.id}')" title="用這筆的內容新增一筆">
                        <i class="fas fa-copy"></i> <span class="btn-text">複製</span>
                    </button>`}
                    <button class="btn btn-delete" onclick="deleteItem('${item.id}')">
                        <i class="fas fa-trash-alt"></i> <span class="btn-text">刪除</span>
                    </button>
                </td>
            </tr>
        `).join('');
}

// 給技能編輯器（skill-manager.js）用：存好後重抓列表、顯示小提示
window.loadTableData = () => { ['skills', 'skill_levels'].forEach(t => app.findCache.delete(t)); return loadTableData({ quiet: true }); };

// 🚀 一筆一筆只更新 sort_id（每次同時送 10 筆）；回傳第一個錯誤，全部成功回傳 null
export async function updateSortIds(tableName, list) {
    let firstError = null;
    for (let i = 0; i < list.length; i += 10) {
        const results = await Promise.all(list.slice(i, i + 10).map(d =>
            supabase.from(tableName).update({ sort_id: d.sort_id }).eq('id', d.id)
        ));
        const bad = results.find(r => r.error);
        if (bad && !firstError) firstError = bad.error;
    }
    return firstError;
}

document.getElementById('globalSearch').oninput = (e) => {
    const kw = e.target.value.toLowerCase();
    const clearBtn = document.getElementById('clearSearch');
    if (clearBtn) clearBtn.style.display = kw ? 'block' : 'none';
    applyFilters();
};

document.getElementById('clearSearch').onclick = () => {
    const globalSearch = document.getElementById('globalSearch');
    globalSearch.value = '';
    document.getElementById('clearSearch').style.display = 'none';
    applyFilters();
};

// --- 欄位調整邏輯 ---
function initResizableColumns() {
    const thead = document.getElementById('tableHead');
    const resizers = thead.querySelectorAll('.resizer');

    resizers.forEach(resizer => {
        resizer.onmousedown = (e) => {
            const th = resizer.parentElement;
            const startX = e.pageX;
            const startWidth = th.offsetWidth;

            resizer.classList.add('resizing');

            const onMouseMove = (e) => {
                const newWidth = startWidth + (e.pageX - startX);
                if (newWidth > 50) { // 最小寬度限制
                    th.style.width = newWidth + 'px';
                    th.style.minWidth = newWidth + 'px';
                }
            };

            const onMouseUp = () => {
                resizer.classList.remove('resizing');
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            };

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        };
    });
}
