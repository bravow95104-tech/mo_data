// ==========================================
// 後台一次加好幾隻怪、從 Excel 貼上匯入
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { supabase, app, escHtml, sortZh, tt } from './admin-core.js'
import { showToast } from './admin-ui.js'
import { refCache, loadRefs, loadSuggest, closeSuggest, openSuggest, spawnLvCache, loadSpawnLv, invalidateCachesFor } from './admin-suggest.js'
import { FILTER_EMPTY, loadTableData } from './admin-table.js'
import { syncSpawnLinks } from './admin-form.js'
import { NAME_FIELD } from './admin-rename.js'
import { verifySessionBeforeAction } from './admin-main.js'

// ---------- 一次加好幾隻怪（分區出沒怪物／地圖出沒怪物）----------
// admin-config 的 batchAdd: { zone: true/false }。等級自動帶：同地圖「地圖出沒怪物」的等級 → 怪物圖鑑的等級；已經有的會跳過
const BATCH_MON_FIELD = { id: 'batch-monsters', suggest: 'monster' };
window.openBatchAdd = async () => {
    if (!await verifySessionBeforeAction()) return;
    const cfg = TABLE_CONFIGS[app.currentTable]?.batchAdd;
    if (!cfg) return;
    try { await loadRefs(); await loadSuggest('monster'); await loadSpawnLv(); } catch (e) { alert('清單載入失敗：' + e.message); return; }
    let box = document.getElementById('batchAddBox');
    if (!box) { box = document.createElement('div'); box.id = 'batchAddBox'; document.body.appendChild(box); }
    const fv = document.getElementById('tableFilter')?.value || '';
    box.innerHTML = `
            <div class="batch-card">
                <h3 style="margin:0 0 6px;">一次加好幾隻怪${cfg.zone ? '到同一個分區' : '到同一張地圖'}</h3>
                <p class="field-hint" style="margin:0 0 14px;">怪物用「、」或換行隔開，打字會跳出怪物圖鑑讓你選。等級會自動帶入（先用這張地圖「地圖出沒怪物」的等級，沒有才用怪物圖鑑的），之後想改再個別編輯。這個${cfg.zone ? '分區' : '地圖'}已經有的怪會跳過。</p>
                <div class="batch-grid">
                    <label>地圖<input id="batch-map" list="dl-map" autocomplete="off" value="${escHtml(fv && fv !== FILTER_EMPTY ? fv : '')}"></label>
                    ${cfg.zone ? '<label>分區<input id="batch-zone" list="dl-batch-zone" autocomplete="off"></label>' : ''}
                </div>
                <label style="display:block; margin-top:10px;">怪物<textarea id="batch-monsters" rows="4" autocomplete="off" spellcheck="false" placeholder="例如：夜兀鷹、鬼金虎、土莽"></textarea></label>
                <div id="batch-preview" class="field-hint" style="margin-top:8px; line-height:1.8;"></div>
                <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
                    <button type="button" class="btn" style="background:#f1f5f9;" onclick="closeBatchAdd()">取消</button>
                    <button type="button" class="btn btn-primary" id="batch-go" onclick="runBatchAdd()"><i class="fas fa-plus"></i> 加入</button>
                </div>
                <datalist id="dl-map">${[...refCache.mapInfo.keys()].sort(sortZh).map(n => `<option value="${escHtml(n)}">`).join('')}</datalist>
                <datalist id="dl-batch-zone"></datalist>
            </div>`;
    box.style.display = 'flex';
    const refresh = () => {
        const map = tt(document.getElementById('batch-map').value);
        const dl = document.getElementById('dl-batch-zone');
        if (dl) dl.innerHTML = [...(refCache.zonesByMap.get(map) || [])].sort(sortZh).map(z => `<option value="${escHtml(z)}">`).join('');
        const plan = batchPlan();
        document.getElementById('batch-preview').innerHTML = plan.rows.length || plan.skip.length || plan.unknown.length
            ? [plan.rows.length ? `✓ 會加入 ${plan.rows.length} 隻：${plan.rows.map(r => `${escHtml(r.monster_name)}（Lv${r.level_min ?? '?'}${r.level_max != null && r.level_max !== r.level_min ? '-' + r.level_max : ''}）`).join('、')}` : '',
               plan.skip.length ? `已經有、會跳過：${plan.skip.map(escHtml).join('、')}` : '',
               plan.unknown.length ? `<span style="color:#dc2626;">⚠ 怪物圖鑑沒有：${plan.unknown.map(escHtml).join('、')}（還是會加，等級要自己補）</span>` : '',
               plan.problem ? `<span style="color:#dc2626;">⚠ ${escHtml(plan.problem)}</span>` : ''].filter(Boolean).join('<br>')
            : '';
    };
    box.oninput = (e) => { if (e.target.id === 'batch-monsters') openSuggest(e.target, BATCH_MON_FIELD); refresh(); };
    box.onchange = refresh;
    box.addEventListener('click', (e) => { if (e.target === box) closeBatchAdd(); });
    document.getElementById('batch-map').focus();
    refresh();
};
window.closeBatchAdd = () => { const b = document.getElementById('batchAddBox'); if (b) b.style.display = 'none'; closeSuggest(); };
function batchPlan() {
    const cfg = TABLE_CONFIGS[app.currentTable]?.batchAdd || {};
    const map = tt(document.getElementById('batch-map')?.value);
    const zone = cfg.zone ? tt(document.getElementById('batch-zone')?.value) : '';
    const names = [...new Set(String(document.getElementById('batch-monsters')?.value || '').split(/[、,，\n]/).map(x => x.trim()).filter(Boolean))];
    const out = { rows: [], skip: [], unknown: [], problem: '' };
    if (!map) { out.problem = '先填地圖'; return out; }
    if (!refCache.mapInfo.has(map)) out.problem = `找不到「${map}」這張地圖`;
    if (cfg.zone) {
        if (!zone) { out.problem = '先填分區'; return out; }
        if (!(refCache.zonesByMap.get(map) || new Set()).has(zone)) out.problem = `「${map}」沒有叫「${zone}」的分區（要先在地圖區域管理畫好）`;
    }
    const have = new Set(app.allData.filter(d => tt(d.map_name) === map && (!cfg.zone || tt(d.zone_name) === zone)).map(d => tt(d.monster_name)));
    names.forEach(n => {
        if (have.has(n)) { out.skip.push(n); return; }
        if (!refCache.monsters.has(n)) out.unknown.push(n);
        const lv = (spawnLvCache && spawnLvCache.get(map + '｜' + n)) || refCache.monsterLv.get(n) || [null, null];
        const row = { map_name: map, monster_name: n, level_min: lv[0] ?? null, level_max: lv[1] ?? lv[0] ?? null };
        if (cfg.zone) row.zone_name = zone;
        out.rows.push(row);
    });
    return out;
}
window.runBatchAdd = async () => {
    const plan = batchPlan();
    if (!plan.rows.length) { alert(plan.problem || '沒有要加的怪（都已經有了，或還沒填）'); return; }
    if (plan.problem && !confirm('⚠ ' + plan.problem + '\n\n確定還是要加嗎？')) return;
    const btn = document.getElementById('batch-go');
    btn.disabled = true;
    const { error } = await supabase.from(TABLE_CONFIGS[app.currentTable].tableName).insert(plan.rows);
    if (error) { btn.disabled = false; alert('加入失敗：' + error.message); return; }
    invalidateCachesFor(TABLE_CONFIGS[app.currentTable].tableName);
    for (const r of plan.rows) await syncSpawnLinks(TABLE_CONFIGS[app.currentTable].tableName, r);
    closeBatchAdd();
    showToast(`✅ 已加入 ${plan.rows.length} 隻${plan.skip.length ? `（跳過已經有的 ${plan.skip.length} 隻）` : ''}`);
    loadTableData({ quiet: true });
};

// ---------- 從 Excel 貼上匯入（先預覽，確認後才寫入）----------
// 第一列是欄名：可以用後台表單上的欄位名稱（例如「英雄名稱」），也可以用欄位代號（匯出 CSV 的第一列）。
// 有「id」欄就照 id 更新；沒有的話，用勾選的「比對欄位」找同一筆，找到就更新，找不到就新增。
// 空白格：更新時不動原本的值，新增時留空。
const IMPORT_SKIP_COLS = new Set(['created_at', 'updated_at']);
let importState = null;
function parseDelimited(text) {
    const src = String(text || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    if (!src.trim()) return [];
    const firstLine = src.split('\n', 1)[0];
    const sep = firstLine.includes('\t') ? '\t' : ',';
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < src.length; i++) {
        const ch = src[i];
        if (q) {
            if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; }
            else cell += ch;
        } else if (ch === '"' && cell === '') q = true;
        else if (ch === sep) { row.push(cell); cell = ''; }
        else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else cell += ch;
    }
    row.push(cell); rows.push(row);
    return rows.map(r => r.map(c => c.replace(/^\ufeff/, ''))).filter(r => r.some(c => c.trim() !== ''));
}
function importFieldFor(cfg, header) {
    const h = tt(header).replace(/^\ufeff/, '');
    if (!h) return null;
    if (h === 'id') return { id: 'id', label: 'id', type: 'number' };
    const plain = (s) => tt(s).replace(/[（(].*?[）)]/g, '').replace(/\s+/g, '');
    return cfg.fields.find(f => f.id === h) || cfg.fields.find(f => tt(f.label) === h)
        || cfg.fields.find(f => plain(f.label) === plain(h)) || null;
}
function importDefaultKeys(cfg, cols) {
    const ids = cols.map(c => c.field?.id).filter(Boolean);
    if (ids.includes('id')) return ['id'];
    const keys = [];
    const nf = NAME_FIELD[cfg.tableName];
    if (nf && ids.includes(nf)) keys.push(nf);
    else ['npc_name', 'monster_name', 'to_map', 'name', 'item', 'title'].forEach(k => { if (!keys.length && ids.includes(k)) keys.push(k); });
    if (cfg.sortScope && ids.includes(cfg.sortScope) && !keys.includes(cfg.sortScope)) keys.unshift(cfg.sortScope);
    if (ids.includes('zone_name') && keys.includes('monster_name')) keys.splice(keys.indexOf('monster_name'), 0, 'zone_name');
    return keys;
}
function importPlan() {
    const st = importState;
    const cfg = TABLE_CONFIGS[app.currentTable];
    const out = { inserts: [], updates: [], same: 0, errors: [], rows: [] };
    if (!st || !st.cols.length) return out;
    const keys = st.keys;
    const keyOf = (obj) => keys.map(k => tt(obj[k])).join('｜');
    const index = new Map();
    if (keys.length) app.allData.forEach(d => { const k = keyOf(d); if (!index.has(k)) index.set(k, []); index.get(k).push(d); });
    // 新增的排序：照範圍（例如同一張地圖）接在最後面
    const hasSortCol = st.cols.some(c => c.field?.id === 'sort_id');
    const sortField = cfg.fields.some(f => f.id === 'sort_id');
    const nextSort = new Map();
    const scopeOf = (r) => cfg.sortScope ? tt(r[cfg.sortScope]) : '';
    const takeSort = (r) => {
        const s = scopeOf(r);
        if (!nextSort.has(s)) nextSort.set(s, Math.max(0, ...app.allData.filter(d => !cfg.sortScope || tt(d[cfg.sortScope]) === s).map(d => parseInt(d.sort_id) || 0)) + 1);
        const v = nextSort.get(s); nextSort.set(s, v + 1); return v;
    };
    const seen = new Set();
    st.data.forEach((cells, i) => {
        const line = i + 2; // Excel 的列號（第 1 列是欄名）
        const vals = {}; const errs = [];
        st.cols.forEach((c, k) => {
            if (!c.field) return;
            const raw = cells[k] ?? '';
            const v = raw.replace(/\s+$/, '');
            if (v.trim() === '') return;
            if (c.field.type === 'number') {
                const n = Number(v.replace(/,/g, '').trim());
                if (Number.isNaN(n)) { errs.push(`「${c.field.label}」不是數字：${v}`); return; }
                vals[c.field.id] = n;
            } else vals[c.field.id] = c.field.id === 'id' ? v.trim() : v;
        });
        if (!Object.keys(vals).length) return;
        let target = null;
        if (keys.length && keys.every(k => tt(vals[k]) !== '')) {
            const k = keyOf(vals);
            if (seen.has(k)) errs.push('跟上面某一列是同一筆（比對欄位一樣）');
            seen.add(k);
            const hit = index.get(k) || [];
            if (hit.length > 1) errs.push(`資料庫裡有 ${hit.length} 筆都對得上，不知道要改哪一筆`);
            else if (hit.length === 1) target = hit[0];
            else if (keys.includes('id')) errs.push(`找不到 id ${vals.id}`);
        }
        const label = tt(vals[NAME_FIELD[cfg.tableName]] ?? vals[keys[keys.length - 1]] ?? st.cols.map((c, k) => cells[k]).find(x => tt(x)) ?? '');
        if (errs.length) { out.errors.push({ line, label, msg: errs.join('；') }); out.rows.push({ line, kind: 'error', label, msg: errs.join('；') }); return; }
        if (target) {
            const changes = {};
            Object.entries(vals).forEach(([f, v]) => { if (f !== 'id' && String(target[f] ?? '') !== String(v)) changes[f] = v; });
            if (!Object.keys(changes).length) { out.same++; out.rows.push({ line, kind: 'same', label }); return; }
            out.updates.push({ id: target.id, changes });
            out.rows.push({ line, kind: 'update', label, diff: Object.entries(changes).map(([f, v]) => [f, target[f], v]) });
        } else {
            delete vals.id;
            const missing = cfg.fields.filter(f => f.required && tt(vals[f.id]) === '' && !(f.id === 'sort_id')).map(f => f.label);
            if (missing.length) { const msg = `新增時一定要填：${missing.join('、')}`; out.errors.push({ line, label, msg }); out.rows.push({ line, kind: 'error', label, msg }); return; }
            if (sortField && (!hasSortCol || vals.sort_id == null)) vals.sort_id = takeSort(vals);
            out.inserts.push(vals);
            out.rows.push({ line, kind: 'insert', label });
        }
    });
    return out;
}
function renderImportPreview() {
    const box = document.getElementById('importBox');
    if (!box) return;
    const cfg = TABLE_CONFIGS[app.currentTable];
    const st = importState;
    const prev = document.getElementById('imp-preview');
    const keyBox = document.getElementById('imp-keys');
    const go = document.getElementById('imp-go');
    if (!st || !st.cols.length) { prev.innerHTML = ''; keyBox.innerHTML = ''; go.disabled = true; return; }
    const known = st.cols.filter(c => c.field);
    const unknown = st.cols.filter(c => !c.field && tt(c.header) && !IMPORT_SKIP_COLS.has(tt(c.header)));
    keyBox.innerHTML = `<div style="font-size:13px; font-weight:600; color:#334155; margin-bottom:4px;">用哪幾欄判斷「是同一筆」（都一樣就更新那一筆，沒有就新增）</div>`
        + known.map(c => `<label class="imp-key"><input type="checkbox" value="${escHtml(c.field.id)}" ${st.keys.includes(c.field.id) ? 'checked' : ''}> ${escHtml(c.field.label)}</label>`).join('')
        + (st.keys.length ? '' : '<div class="field-hint" style="color:#b45309;">沒有勾比對欄位：每一列都會當成新增。</div>');
    const plan = importPlan();
    st.plan = plan;
    const labelOf = (id) => (cfg.fields.find(f => f.id === id) || {}).label || id;
    const short = (v) => { const s = String(v ?? ''); return s.length > 40 ? s.slice(0, 40) + '…' : s; };
    const badge = { insert: ['新增', '#047857', '#ecfdf5'], update: ['更新', '#1d4ed8', '#eff6ff'], same: ['沒變', '#64748b', '#f1f5f9'], error: ['跳過', '#b91c1c', '#fef2f2'] };
    const list = plan.rows.slice(0, 200).map(r => {
        const [t, c, bg] = badge[r.kind];
        const detail = r.kind === 'update' ? r.diff.map(([f, a, b]) => `${escHtml(labelOf(f))}：<s>${escHtml(short(a)) || '（空）'}</s> → <b>${escHtml(short(b))}</b>`).join('<br>')
            : r.kind === 'error' ? `<span style="color:#b91c1c;">${escHtml(r.msg)}</span>` : '';
        return `<tr><td>${r.line}</td><td><span class="imp-badge" style="color:${c};background:${bg};">${t}</span></td><td>${escHtml(r.label)}</td><td>${detail}</td></tr>`;
    }).join('');
    prev.innerHTML = `
            <div class="imp-sum">
                <span style="color:#047857;">新增 <b>${plan.inserts.length}</b></span>
                <span style="color:#1d4ed8;">更新 <b>${plan.updates.length}</b></span>
                <span style="color:#64748b;">沒變 <b>${plan.same}</b></span>
                <span style="color:#b91c1c;">跳過 <b>${plan.errors.length}</b></span>
            </div>
            <div class="field-hint">認得的欄位：${known.map(c => escHtml(c.field.label)).join('、') || '（沒有）'}${unknown.length ? `<br><span style="color:#b45309;">⚠ 不認得、會略過的欄：${unknown.map(c => escHtml(c.header)).join('、')}</span>` : ''}</div>
            ${list ? `<div class="imp-table-wrap"><table class="imp-table"><thead><tr><th>列</th><th>結果</th><th>名稱</th><th>改了什麼</th></tr></thead><tbody>${list}</tbody></table></div>` : ''}
            ${plan.rows.length > 200 ? `<div class="field-hint">只列出前 200 列，匯入時全部都會處理。</div>` : ''}`;
    go.disabled = !(plan.inserts.length + plan.updates.length);
    go.innerHTML = `<i class="fas fa-file-import"></i> 確認匯入（新增 ${plan.inserts.length}、更新 ${plan.updates.length}）`;
}
window.openImport = async () => {
    if (!await verifySessionBeforeAction()) return;
    const cfg = TABLE_CONFIGS[app.currentTable];
    if (!cfg) return;
    let box = document.getElementById('importBox');
    if (!box) { box = document.createElement('div'); box.id = 'importBox'; document.body.appendChild(box); }
    const headers = cfg.fields.filter(f => !['richtext'].includes(f.type)).map(f => f.label);
    box.innerHTML = `
            <div class="batch-card" style="width:min(900px,100%);">
                <h3 style="margin:0 0 6px;">從 Excel 貼上匯入：${escHtml(cfg.title)}</h3>
                <p class="field-hint" style="margin:0 0 10px;">在 Excel 選好範圍（第一列要是欄名）→ 複製 → 貼到下面。可以用表單上的欄位名稱，也可以直接貼「匯出 CSV」的內容。<br>
                有對到的資料會<b>更新</b>，對不到的會<b>新增</b>；空白格在更新時不會動到原本的值。按「確認匯入」之前不會寫進資料庫。</p>
                <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                    <button type="button" class="btn" style="background:#f1f5f9;" id="imp-copy-head"><i class="fas fa-copy"></i> 複製欄名（貼到 Excel 第一列當範本）</button>
                </div>
                <textarea id="imp-text" rows="7" spellcheck="false" placeholder="${escHtml(headers.slice(0, 4).join('\t'))}…&#10;（在這裡貼上）" style="font-family:monospace; white-space:pre; overflow:auto;"></textarea>
                <div id="imp-keys" class="imp-keys"></div>
                <div id="imp-preview" style="margin-top:10px;"></div>
                <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
                    <button type="button" class="btn" style="background:#f1f5f9;" onclick="closeImport()">取消</button>
                    <button type="button" class="btn btn-primary" id="imp-go" disabled onclick="runImport()"><i class="fas fa-file-import"></i> 確認匯入</button>
                </div>
            </div>`;
    box.style.display = 'flex';
    importState = null;
    const ta = document.getElementById('imp-text');
    const parse = () => {
        const rows = parseDelimited(ta.value);
        if (!rows.length) { importState = null; renderImportPreview(); return; }
        const cols = rows[0].map(h => ({ header: h, field: IMPORT_SKIP_COLS.has(tt(h)) ? null : importFieldFor(cfg, h) }));
        const prevKeys = importState && importState.cols.map(c => c.header).join('\t') === cols.map(c => c.header).join('\t') ? importState.keys : null;
        importState = { cols, data: rows.slice(1), keys: prevKeys || importDefaultKeys(cfg, cols) };
        renderImportPreview();
    };
    ta.addEventListener('input', parse);
    box.addEventListener('change', (e) => {
        if (!e.target.closest('#imp-keys') || !importState) return;
        importState.keys = [...box.querySelectorAll('#imp-keys input:checked')].map(x => x.value);
        renderImportPreview();
    });
    document.getElementById('imp-copy-head').onclick = async () => {
        try { await navigator.clipboard.writeText(headers.join('\t')); showToast('✅ 已複製欄名，到 Excel 第一列貼上'); }
        catch { ta.value = headers.join('\t') + '\n'; ta.focus(); showToast('瀏覽器不讓複製，欄名先放在框框裡了'); }
    };
    box.addEventListener('click', (e) => { if (e.target === box) closeImport(); });
    ta.focus();
};
window.closeImport = () => { const b = document.getElementById('importBox'); if (b) b.style.display = 'none'; importState = null; };
window.runImport = async () => {
    const cfg = TABLE_CONFIGS[app.currentTable];
    const plan = importState && importState.plan;
    if (!cfg || !plan || !(plan.inserts.length + plan.updates.length)) return;
    if (!await verifySessionBeforeAction()) return;
    if (!confirm(`確定要匯入嗎？\n\n新增 ${plan.inserts.length} 筆、更新 ${plan.updates.length} 筆${plan.errors.length ? `，跳過 ${plan.errors.length} 列有問題的` : ''}。`)) return;
    const go = document.getElementById('imp-go');
    go.disabled = true;
    const fails = [];
    let done = 0;
    const total = plan.inserts.length + plan.updates.length;
    const tick = () => { go.innerHTML = `<i class="fas fa-spinner fa-spin"></i> 匯入中… ${done}/${total}`; };
    tick();
    for (let i = 0; i < plan.inserts.length; i += 200) {
        const chunk = plan.inserts.slice(i, i + 200);
        const { error } = await supabase.from(cfg.tableName).insert(chunk);
        if (error) fails.push(`新增第 ${i + 1}～${i + chunk.length} 筆：${error.message}`);
        else if (cfg.tableName === 'monster_zone_spawns' || cfg.tableName === 'monster_spawns') { for (const r of chunk) await syncSpawnLinks(cfg.tableName, r); }
        done += chunk.length; tick();
    }
    const queue = plan.updates.slice();
    await Promise.all(Array.from({ length: 4 }, async () => {
        while (queue.length) {
            const u = queue.shift();
            const { error } = await supabase.from(cfg.tableName).update(u.changes).eq('id', u.id);
            if (error) fails.push(`更新 id ${u.id}：${error.message}`);
            done++; tick();
        }
    }));
    invalidateCachesFor(cfg.tableName, null);
    await loadTableData({ quiet: true });
    if (fails.length) {
        go.disabled = false;
        alert(`匯入完成，但有 ${fails.length} 個錯誤：\n\n${fails.slice(0, 10).join('\n')}${fails.length > 10 ? '\n…' : ''}`);
        renderImportPreview();
    } else {
        closeImport();
        showToast(`✅ 匯入完成：新增 ${plan.inserts.length} 筆、更新 ${plan.updates.length} 筆`);
    }
};
