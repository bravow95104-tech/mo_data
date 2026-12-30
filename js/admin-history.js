// ==========================================
// 後台修改紀錄、最近刪除
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { supabase, app, escHtml } from './admin-core.js'
import { showToast, openCheckDialog, busyAfter } from './admin-ui.js'
import { invalidateCachesFor } from './admin-suggest.js'
import { setFieldValue } from './admin-form.js'
import { TABLE_TITLE, NAME_FIELD } from './admin-rename.js'
import { loadTableData } from './admin-table.js'
import { verifySessionBeforeAction } from './admin-main.js'

// ---------- 復原修改 ----------
// 一筆復原資料：{ table, id, old: {欄位: 改之前}, now: {欄位: 改之後} }
const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys) : (v && typeof v === 'object') ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
const plain = (v) => v === null || v === undefined || v === '' ? '' : typeof v === 'object' ? JSON.stringify(sortKeys(v)) : typeof v === 'boolean' ? String(v) : String(v);
const sameValue = (a, b) => plain(a) === plain(b) || ((typeof a === 'boolean' || typeof b === 'boolean') && plain(a).toLowerCase() === plain(b).toLowerCase());
// 比出這次存檔改到哪些欄位；顯示順序不算（會牽動別筆，不能只還原這一筆）
export function changedValues(table, id, before, updates) {
    const cols = Object.keys(updates).filter(k => k !== 'sort_id' && !sameValue(before[k], updates[k]));
    if (!cols.length) return [];
    return [{ table, id, old: Object.fromEntries(cols.map(k => [k, before[k] ?? null])), now: Object.fromEntries(cols.map(k => [k, updates[k]])) }];
}
export const undoAction = (list) => list && list.length ? { label: '復原', run: () => revertChanges(list) } : null;
// 把欄位改回去。之後又被改過的欄位不動，免得蓋掉比較新的內容
export async function revertChanges(list) {
    if (!await verifySessionBeforeAction()) return false;
    const end = busyAfter(200, '正在復原…');
    const fails = [];
    let done = 0, changed = 0, gone = 0;
    try {
        const byTable = new Map();
        list.forEach(x => { if (!byTable.has(x.table)) byTable.set(x.table, []); byTable.get(x.table).push(x); });
        for (const [table, items] of byTable) {
            const cols = [...new Set(['id', ...items.flatMap(x => Object.keys(x.old))])].join(',');
            for (let i = 0; i < items.length; i += 50) {
                const part = items.slice(i, i + 50);
                const { data, error } = await supabase.from(table).select(cols).in('id', part.map(x => x.id));
                if (error) { fails.push(`${TABLE_TITLE(table)}：${error.message}`); continue; }
                const cur = new Map(data.map(r => [String(r.id), r]));
                for (let j = 0; j < part.length; j += 10) await Promise.all(part.slice(j, j + 10).map(async x => {
                    const row = cur.get(String(x.id));
                    if (!row) { gone++; return; }
                    const keep = Object.keys(x.old).filter(k => sameValue(row[k], x.now[k]));
                    if (keep.length < Object.keys(x.old).length) changed++;
                    if (!keep.length) return;
                    const { error: err } = await supabase.from(table).update(Object.fromEntries(keep.map(k => [k, x.old[k] ?? null]))).eq('id', x.id);
                    if (err) fails.push(`${TABLE_TITLE(table)} #${x.id}：${err.message}`); else done++;
                }));
            }
            invalidateCachesFor(table);
        }
    } catch (e) { fails.push(e.message); }
    finally { end(); }
    const extra = [changed && `${changed} 筆有欄位後來又改過，那些欄位沒有動`, gone && `${gone} 筆已經被刪掉`].filter(Boolean).join('；');
    if (fails.length) alert(`已復原 ${done} 筆，${fails.length} 個失敗：\n` + fails.slice(0, 10).join('\n') + (extra ? '\n\n' + extra : ''));
    else if (extra) alert(`已復原 ${done} 筆。${extra}。`);
    else showToast(`↩️ 已復原 ${done} 筆`);
    const now = TABLE_CONFIGS[app.currentTable]?.tableName;
    if (done && now && list.some(x => x.table === now)) loadTableData({ quiet: true, highlightId: list.find(x => x.table === now).id });
    return done > 0;
}
// 修改紀錄頁的「復原」
window.undoFromHistory = async (hid) => {
    const e = changesCache.find(x => x.id === hid);
    if (!e || e.action !== '修改') return;
    const old = e.old_data || {}, now = e.new_data || {};
    const nf = NAME_FIELD[e.table_name];
    const ans = await openCheckDialog('復原這次修改').ask({
        okText: '復原', sections: [
            { title: `${TABLE_TITLE(e.table_name)}：${e.row_label || '#' + e.row_id}`, items: Object.keys(now).map(k => `${fieldLabelOf(e.table_name, k)}：${histVal(now[k])} → ${histVal(old[k])}`) },
            ...(nf && nf in now ? [{ warn: true, title: '這次有改名稱', note: '只會改回這一筆；當時一起改的其他資料，要到它們各自的紀錄按復原。' }] : []),
        ],
    });
    if (!ans) return;
    const ok = await revertChanges([{ table: e.table_name, id: e.row_id, old: Object.fromEntries(Object.keys(now).map(k => [k, old[k] ?? null])), now }]);
    if (ok && app.currentTable === 'changes') renderChangesView();
};

// ---------- 修改紀錄（資料表 admin_changes，由資料庫自動記錄，要先跑 58_後台修改紀錄.sql）----------
const pageOfTable = (table) => (Object.entries(TABLE_CONFIGS).find(([, c]) => c && c.tableName === table) || [])[0] || null;
const histVal = (v) => {
    if (v === null || v === undefined || v === '') return '（空）';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return s.length > 80 ? s.slice(0, 80) + '…' : s;
};
const histTime = (t) => { try { return new Date(t).toLocaleString('zh-TW', { hour12: false }); } catch { return t; } };
const histWho = (w) => w ? escHtml(String(w).replace(/@.*/, '')) : 'SQL';
function fieldLabelOf(table, fid) {
    const cfg = TABLE_CONFIGS[pageOfTable(table)];
    return (cfg && (cfg.fields.find(f => f.id === fid) || {}).label) || fid;
}
function histDiffHtml(e, withRevert) {
    if (e.action !== '修改') return '';
    const od = e.old_data || {}, nd = e.new_data || {};
    return Object.keys(nd).map(k => `<div class="hist-diff"><span class="hist-field">${escHtml(fieldLabelOf(e.table_name, k))}</span>
            <s title="${escHtml(typeof od[k] === 'object' ? JSON.stringify(od[k]) : String(od[k] ?? ''))}">${escHtml(histVal(od[k]))}</s> → <b>${escHtml(histVal(nd[k]))}</b>
            ${withRevert ? `<button type="button" class="hist-revert" data-field="${escHtml(k)}" data-id="${e.id}">填回舊值</button>` : ''}</div>`).join('');
}
async function fetchChanges(build) {
    const { data, error } = await build(supabase.from('admin_changes').select('*')).order('id', { ascending: false });
    if (error) throw error;
    return data || [];
}
const HIST_MISSING = '還沒有修改紀錄的資料表：請先在 Supabase 執行「58_後台修改紀錄.sql」。';
// 編輯視窗裡：這一筆的紀錄
let rowHistCache = [];
window.toggleRowHistory = async () => {
    const panel = document.getElementById('rowHistory');
    if (!panel) return;
    if (panel.style.display === 'block') { panel.style.display = 'none'; return; }
    const id = document.getElementById('current-record-id')?.value;
    const table = TABLE_CONFIGS[app.currentTable]?.tableName;
    if (!id || !table) return;
    panel.style.display = 'block';
    panel.innerHTML = '<p class="field-hint">讀取中…</p>';
    try { rowHistCache = await fetchChanges(q => q.eq('table_name', table).eq('row_id', String(id)).limit(50)); }
    catch (e) { panel.innerHTML = `<p class="field-hint" style="color:#b45309;">${escHtml(HIST_MISSING)}</p>`; return; }
    panel.innerHTML = `<div class="hist-title">這一筆的修改紀錄（最近 50 次）</div>` + (rowHistCache.length ? rowHistCache.map(e => `
            <div class="hist-row"><div class="hist-meta">${escHtml(histTime(e.changed_at))}・${histWho(e.changed_by)}・${escHtml(e.action)}</div>${histDiffHtml(e, true)}</div>`).join('')
        : '<p class="field-hint">還沒有紀錄（紀錄是從執行 58_ 之後才開始記）。</p>')
        + '<p class="field-hint" style="margin:6px 0 0;">按「填回舊值」只會改表單上的欄位，要按儲存才會真的改回去。</p>';
};
document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#rowHistory .hist-revert');
    if (!b) return;
    const entry = rowHistCache.find(x => String(x.id) === b.dataset.id);
    const el = document.getElementById('edit-' + b.dataset.field);
    if (!entry || !el) { showToast('這個欄位不在表單上，沒辦法填回'); return; }
    const v = (entry.old_data || {})[b.dataset.field];
    if (el.querySelectorAll && el.querySelector('input[type="checkbox"]')) {
        const vals = String(v ?? '').split('、');
        el.querySelectorAll('input[type="checkbox"]').forEach(cb => { cb.checked = vals.includes(cb.value); });
    } else setFieldValue(el, v === null || v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v) : v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.scrollIntoView({ block: 'center' });
    el.classList.add('hist-flash'); setTimeout(() => el.classList.remove('hist-flash'), 1600);
    showToast('已填回舊值，按儲存才會生效');
});
// 選單「修改紀錄」頁：全部資料表最近的修改
let changesCache = [];
export async function renderChangesView() {
    const box = document.getElementById('healthView');
    box.innerHTML = '<div class="table-card health-card"><p class="field-hint">讀取中…</p></div>';
    try { changesCache = await fetchChanges(q => q.limit(500)); }
    catch (e) { box.innerHTML = `<div class="table-card health-card"><p style="color:#b45309;">${escHtml(HIST_MISSING)}</p></div>`; return; }
    const tables = [...new Set(changesCache.map(e => e.table_name))].sort();
    box.innerHTML = `<div class="table-card health-card">
            <p style="margin-top:0; color:#475569; line-height:1.7;">後台每次新增、修改、刪除都會自動記在這裡（只改顯示順序的不記）。改錯了按「復原」，會把那一次改到的欄位改回去；只想改回其中一格，就點「開啟」，在編輯視窗裡按「修改紀錄」填回舊值。刪除的可以直接「救回」。</p>
            <div class="hist-filters">
                <select id="histTable"><option value="">全部資料表</option>${tables.map(t => `<option value="${escHtml(t)}">${escHtml(TABLE_TITLE(t))}</option>`).join('')}</select>
                <select id="histAction"><option value="">全部動作</option><option>新增</option><option>修改</option><option>刪除</option></select>
                <input type="search" id="histSearch" placeholder="找名稱、欄位內容、管理者…">
            </div>
            <div id="histList"></div></div>`;
    const draw = () => {
        const t = document.getElementById('histTable').value, a = document.getElementById('histAction').value;
        const kw = document.getElementById('histSearch').value.trim().toLowerCase();
        const rows = changesCache.filter(e => (!t || e.table_name === t) && (!a || e.action === a)
            && (!kw || [e.row_label, e.changed_by, JSON.stringify(e.old_data), JSON.stringify(e.new_data)].join(' ').toLowerCase().includes(kw)));
        document.getElementById('histList').innerHTML = rows.length ? rows.slice(0, 300).map(e => {
            const page = pageOfTable(e.table_name);
            const color = { 新增: '#047857', 修改: '#1d4ed8', 刪除: '#b91c1c' }[e.action] || '#334155';
            const btn = e.action === '刪除'
                ? `<button type="button" class="btn" style="background:#fef2f2;color:#b91c1c;" onclick="restoreFromHistory(${e.id})"><i class="fas fa-undo"></i> 救回</button>`
                : (page ? `<button type="button" class="btn" style="background:#eff6ff;color:#1d4ed8;" onclick="goEdit('${page}', '${escHtml(String(e.row_id))}')"><i class="fas fa-pen"></i> 開啟</button>` : '')
                    + (e.action === '修改' ? `<button type="button" class="btn" style="background:#f1f5f9;color:#334155;" onclick="undoFromHistory(${e.id})" title="把這次改到的欄位改回去"><i class="fas fa-undo"></i> 復原</button>` : '');
            return `<div class="hist-row hist-row-list"><div style="flex:1;min-width:0;">
                    <div class="hist-meta"><span style="color:${color};font-weight:700;">${escHtml(e.action)}</span>・${escHtml(TABLE_TITLE(e.table_name))}・<b>${escHtml(e.row_label || '#' + e.row_id)}</b></div>
                    <div class="hist-meta" style="font-size:12px;">${escHtml(histTime(e.changed_at))}・${histWho(e.changed_by)}</div>
                    ${histDiffHtml(e, false)}</div>${btn}</div>`;
        }).join('') + (rows.length > 300 ? '<p class="field-hint">只列出最近 300 筆，用上面的篩選縮小範圍。</p>' : '')
            : '<p class="field-hint">沒有符合的紀錄。</p>';
    };
    box.querySelector('.hist-filters').addEventListener('input', draw);
    draw();
}
window.restoreFromHistory = async (hid) => {
    const e = changesCache.find(x => x.id === hid);
    if (!e || !e.old_data) return;
    if (!await verifySessionBeforeAction()) return;
    if (!confirm(`要把「${e.row_label || '#' + e.row_id}」加回「${TABLE_TITLE(e.table_name)}」嗎？`)) return;
    const row = { ...e.old_data };
    let { error } = await supabase.from(e.table_name).insert([row]);
    if (error && row.id != null) { const { id, ...rest } = row; ({ error } = await supabase.from(e.table_name).insert([rest])); }
    if (error) { alert('❌ 救回失敗：' + error.message); return; }
    invalidateCachesFor(e.table_name);
    showToast('✅ 已救回：' + (e.row_label || '#' + e.row_id));
    renderChangesView();
};

// ---------- 最近刪除（存在這台電腦的瀏覽器裡，最多 300 筆） ----------
const TRASH_KEY = 'modata_admin_trash';
export const readTrash = () => { try { return JSON.parse(localStorage.getItem(TRASH_KEY) || '[]'); } catch { return []; } };
export function pushTrash(rows) {
    if (!rows || !rows.length) return;
    const config = TABLE_CONFIGS[app.currentTable];
    const at = new Date().toISOString();
    const list = readTrash().concat(rows.map(r => ({ page: app.currentTable, table: config.tableName, title: config.title, at, row: r })));
    try { localStorage.setItem(TRASH_KEY, JSON.stringify(list.slice(-300))); } catch (e) { console.warn('最近刪除存不下', e); }
}
export function trashLabel(e) {
    const r = e.row || {};
    const main = r.name || r.item || r.items || r.npc_name || r.monster_name || r.card_id || r.quest_name || r.quest_id || r.mapid || r.title || r.skill_name || r.skillname || r.zone_name || r.resource_name || r.beauty_id || r.to_map || r.page_path || r.date || '';
    const ctx = r.map_name || r.map_id || '';
    return [ctx, main].filter(Boolean).join('／') || ('id ' + r.id);
}
export function renderTrashView() {
    const box = document.getElementById('healthView');
    const list = readTrash();
    box.innerHTML = `<div class="table-card health-card">
            <p style="margin-top:0; color:#475569; line-height:1.7;">在後台刪掉的資料會先留在這台電腦的瀏覽器裡（最多 300 筆，換電腦或清除瀏覽器資料就會不見）。按「救回」會把那筆原封不動加回去。</p>
            ${list.length ? `<button type="button" class="btn" style="background:#f1f5f9;" onclick="clearTrash()"><i class="fas fa-broom"></i> 清空這個清單</button>` : ''}
            <div style="margin-top:14px;">${list.length ? list.map((e, i) => ({ e, i })).reverse().map(({ e, i }) => `
                <div class="trash-row"><span class="trash-text"><b>${escHtml(String(e.title || '').replace('管理', ''))}</b>：${escHtml(trashLabel(e))}<br><span class="trash-meta">刪除時間 ${escHtml(new Date(e.at).toLocaleString('zh-TW'))}</span></span>
                <button type="button" class="btn btn-primary" onclick="restoreTrash(${i})"><i class="fas fa-undo"></i> 救回</button></div>`).join('') : '<p class="field-hint">目前沒有刪除紀錄。</p>'}</div></div>`;
}
window.clearTrash = () => {
    if (!confirm('清空後就不能從這裡救回了，確定嗎？')) return;
    localStorage.removeItem(TRASH_KEY);
    renderTrashView();
};
window.restoreTrash = async (i) => {
    if (!await verifySessionBeforeAction()) return;
    const list = readTrash();
    const e = list[i];
    if (!e) return;
    let { error } = await supabase.from(e.table).insert([e.row]);
    if (error && e.row.id != null) {
        // 原本的編號不能用（例如已經被別筆用掉）：讓資料庫給新編號
        const { id, ...rest } = e.row;
        ({ error } = await supabase.from(e.table).insert([rest]));
    }
    if (error) { alert('❌ 救回失敗：' + error.message); return; }
    list.splice(i, 1);
    localStorage.setItem(TRASH_KEY, JSON.stringify(list));
    invalidateCachesFor(e.table);
    showToast('✅ 已救回：' + trashLabel(e));
    renderTrashView();
};
