// ==========================================
// 後台編輯表單：開啟、填值、圖片預覽、儲存、上一筆／下一筆
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { initRichEditors } from './admin-richtext.js'
import { supabase, app, SITE, escHtml, sortZh, fetchAllRows, tt, isBoolField } from './admin-core.js'
import { busyAfter, showToast, openCheckDialog } from './admin-ui.js'
import { ensureRefs, refDatalistsHtml, validateRefs, collectRefProblems, SUGGEST_SOURCES, ensureSuggest, wrapSuggestFields, checksDup, closeSuggest, invalidateCachesFor } from './admin-suggest.js'
import { coordPickerHtml, polygonPickerHtml, autoOpenPickers } from './admin-map.js'
import { FILTER_EMPTY, getFilterField, visibleRows, loadTableData, refreshOneRow, updateSortIds } from './admin-table.js'
import { modalIsOpen, draftKeyNow, saveDraftNow, draftTimer, scheduleDraft, deleteDraft, renderDraftBar } from './admin-draft.js'
import { NAME_FIELD, prepareRename, renameSummary, applyRename, canCopyImages, copyRenamedImages, duplicateWarning } from './admin-rename.js'
import { pushTrash, trashLabel, changedValues, undoAction } from './admin-history.js'
import { markupBarHtml, updateMarkupPreviews } from './admin-markup.js'
import { verifySessionBeforeAction } from './admin-main.js'

// 狀態管理
export let isSubmitting = false;
let saveAndNext = false;    // 按了「儲存並新增下一筆」
let checkingSave = false;   // 正在做存檔前的檢查（確認視窗開著），不要重複送出
const lastValues = {};
function rememberFieldsOf(config) {
    const list = [];
    const ff = getFilterField(config);
    if (ff) list.push(ff);
    (config.fields || []).filter(f => f.ref === 'zone').forEach(f => list.push(f.id));
    return list;
}
function prefillRemembered() {
    const config = TABLE_CONFIGS[app.currentTable];
    const ff = getFilterField(config);
    const fv = document.getElementById('tableFilter')?.value || '';
    const last = lastValues[app.currentTable] || {};
    rememberFieldsOf(config).forEach(id => {
        const el = document.getElementById('edit-' + id);
        if (!el) return;
        const v = (id === ff && fv && fv !== FILTER_EMPTY) ? fv : last[id];
        if (v != null && v !== '') el.value = v;
    });
}
// 顯示順序是每張地圖各自排的頁面：依表單上的地圖算下一號；手動改過顯示順序就不再自動改
export function suggestScopedSortId() {
    const config = TABLE_CONFIGS[app.currentTable];
    const sortEl = document.getElementById('edit-sort_id');
    if (!config?.sortScope || !sortEl || document.getElementById('current-record-id').value) return;
    if (sortEl.dataset.manual) return;
    const v = String(document.getElementById('edit-' + config.sortScope)?.value ?? '').trim();
    const pool = app.allData.filter(d => String(d[config.sortScope] ?? '').trim() === v);
    sortEl.value = Math.max(0, ...pool.map(d => parseInt(d.sort_id) || 0)) + 1;
}
document.addEventListener('input', (e) => {
    const config = TABLE_CONFIGS[app.currentTable];
    if (!config?.sortScope || !e.target.closest?.('#editForm')) return;
    if (e.target.id === 'edit-sort_id') e.target.dataset.manual = '1';
    else if (e.target.id === 'edit-' + config.sortScope) suggestScopedSortId();
});
function rememberSaved(updates) {
    const config = TABLE_CONFIGS[app.currentTable];
    lastValues[app.currentTable] = Object.fromEntries(rememberFieldsOf(config).map(id => [id, updates[id]]));
}

// ---------- 3. 複製這筆 ----------
window.copyItem = async (id) => {
    const item = app.allData.find(d => String(d.id) === String(id));
    if (!item) return;
    await window.openAddModal();
    if (document.getElementById('editModal').style.display !== 'block') return;
    fillForm(item);
    const config = TABLE_CONFIGS[app.currentTable];
    // 複製來的等級當作「自動帶入」，換怪物時會跟著換
    if (config.autoLevel) ['level_min', 'level_max'].forEach(id => { const el = document.getElementById('edit-' + id); if (el) el.dataset.auto = '1'; });
    const sortEl = document.getElementById('edit-sort_id');
    if (sortEl) {
        const pool = config.sortScope ? app.allData.filter(d => String(d[config.sortScope] ?? '').trim() === String(item[config.sortScope] ?? '').trim()) : app.allData;
        sortEl.value = Math.max(0, ...pool.map(d => parseInt(d.sort_id) || 0)) + 1;
    }
    const name = item.name || item.item || item.items || item.npc_name || item.monster_name || item.zone_name || item.card_id || item.quest_name || item.mapid || '';
    document.getElementById('modalTitle').innerText = `新增（複製自：${name}）`;
    afterFormFilled();
    app.isDirty = false;
};

// ---------- 5. 圖片預覽 ----------
function imagePreviewHtml() {
    return `<div class="form-section"><div class="form-section-title"><i class="fas fa-image"></i> 圖片預覽</div><div id="imgPreview" class="img-preview"></div><small class="field-hint">按「上傳圖示」選圖，會直接存到 GitHub 的 pic 資料夾（檔名自動用這筆的名稱、轉成 PNG），約 1 分鐘後網站看得到。上傳後你電腦上的資料夾要先「git pull」拿到新圖，再推自己的改動。<a href="#" onclick="clearGhToken(); return false;">清除這台電腦的 GitHub 金鑰</a></small></div>`;
}
export function formValues() {
    const o = {};
    (TABLE_CONFIGS[app.currentTable]?.fields || []).forEach(f => {
        const el = document.getElementById('edit-' + f.id);
        if (el && 'value' in el) o[f.id] = String(el.value ?? '').trim();
    });
    return o;
}
export const imgOk = new Map();
export function imageExists(url) {
    if (imgOk.get(url) === true) return Promise.resolve(true);
    return new Promise(res => {
        const im = new Image();
        im.onload = () => { imgOk.set(url, true); res(true); };
        im.onerror = () => res(false);
        im.src = url;
    });
}
export async function firstLoadable(list) { for (const u of list) if (u && await imageExists(u)) return u; return null; }
export const shortPath = (u) => { try { return decodeURIComponent(u.replace(SITE, '')); } catch { return u; } };
let imgTimer = null, imgToken = 0;
export function updateImagePreview() {
    const config = TABLE_CONFIGS[app.currentTable];
    const box = document.getElementById('imgPreview');
    if (!config?.image || !box) return;
    clearTimeout(imgTimer);
    imgTimer = setTimeout(async () => {
        const token = ++imgToken;
        const entries = (config.image(formValues()) || []).map(e => Array.isArray(e) ? e.filter(Boolean) : (e ? [e] : [])).filter(e => e.length);
        if (!entries.length) { box.innerHTML = '<span class="field-hint">填好名稱後這裡會顯示圖片。</span>'; return; }
        const found = await Promise.all(entries.map(firstLoadable));
        if (token !== imgToken) return;
        box.innerHTML = found.map((u, i) => u
            ? `<figure><img src="${escHtml(u)}" alt=""><figcaption>${escHtml(shortPath(u))}</figcaption><button type="button" class="btn btn-upload" onclick="uploadIcon(${i})"><i class="fas fa-upload"></i> 換圖</button></figure>`
            : `<figure class="missing"><div>缺圖</div><figcaption>找不到 ${escHtml(shortPath(entries[i][entries[i].length - 1]))}</figcaption><button type="button" class="btn btn-upload" onclick="uploadIcon(${i})"><i class="fas fa-upload"></i> 上傳圖示</button></figure>`).join('');
    }, 300);
}

// ---------- 8. 在網站上看 ----------
window.viewOnSite = () => {
    const config = TABLE_CONFIGS[app.currentTable];
    if (!config?.viewUrl) return;
    const u = config.viewUrl(formValues());
    if (!u) { alert('先填好名稱，才知道要開哪一頁。'); return; }
    window.open(u, '_blank');
};

// 表單填好之後：檢查名稱、更新圖片、顯示按鈕
export function afterFormFilled() {
    updateMarkupPreviews();
    wrapSuggestFields();
    validateRefs();
    updateImagePreview();
    const btn = document.getElementById('viewOnSiteBtn');
    if (btn) btn.style.display = TABLE_CONFIGS[app.currentTable]?.viewUrl ? '' : 'none';
    const hb = document.getElementById('rowHistoryBtn');
    if (hb) hb.style.display = document.getElementById('current-record-id')?.value ? '' : 'none';
    const hp = document.getElementById('rowHistory');
    if (hp) { hp.style.display = 'none'; hp.innerHTML = ''; }
    autoOpenPickers();
    updateDerivedDrop();
    updateColLabels();
}
// 欄位名稱跟著另一欄變（固定頁面表格：選了哪一頁，第1欄～第5欄就顯示那一頁的欄名，用不到的欄藏起來）
function updateColLabels() {
    const cl = TABLE_CONFIGS[app.currentTable]?.colLabelsBy;
    if (!cl) return;
    const key = (document.getElementById('edit-' + cl.field)?.value || '').trim();
    // 有 subField（例如表格名稱）時，先找「頁面|表格」的欄名，再找整頁共用的
    const sub = cl.subField ? (document.getElementById('edit-' + cl.subField)?.value || '').trim() : '';
    const names = (sub && cl.map[key + '|' + sub]) || cl.map[key] || [];
    cl.cols.forEach((fid, i) => {
        const el = document.getElementById('edit-' + fid);
        const group = el?.closest('.form-group');
        if (!group) return;
        const label = group.querySelector('label');
        const f = TABLE_CONFIGS[app.currentTable].fields.find(x => x.id === fid);
        if (label) label.textContent = names[i] ? `${names[i]}（${f.label}）` : f.label;
        group.style.display = (names.length && !names[i] && !el.value) ? 'none' : '';
        // 多行的欄（第6欄）只有當「說明」用、或內容很長時才放大，平常跟其他格一樣大
        if (el.tagName === 'TEXTAREA') {
            const big = names[i] === '說明' || el.value.length > 30 || el.value.includes('\n');
            group.style.gridColumn = `span ${big ? (f.grid || 1) : 1}`;
            el.rows = big ? 4 : 1;
            el.style.minHeight = big ? '80px' : '0';
            el.style.resize = big ? 'vertical' : 'none';
            el.style.fontFamily = 'inherit';
        }
    });
}
document.addEventListener('change', (e) => {
    const cl = TABLE_CONFIGS[app.currentTable]?.colLabelsBy;
    if (cl && e.target.id === 'edit-' + cl.field) updateColLabels();
});
document.addEventListener('input', (e) => {
    const cl = TABLE_CONFIGS[app.currentTable]?.colLabelsBy;
    if (cl && cl.subField && e.target.id === 'edit-' + cl.subField) updateColLabels();
});

// ---------- 分區出沒怪物 → 順便補「地圖出沒怪物」和怪物圖鑑的出沒地圖 ----------
export async function syncSpawnLinks(tableName, updates) {
    const map = tt(updates.map_name), mon = tt(updates.monster_name);
    if (!map || !mon) return;
    const notes = [];
    try {
        if (tableName === 'monster_zone_spawns') {
            const { data, error } = await supabase.from('monster_spawns').select('id').eq('map_name', map).eq('monster_name', mon).limit(1);
            if (error) throw error;
            if (!data.length) {
                const row = { map_name: map, monster_name: mon, level_min: updates.level_min ?? null, level_max: updates.level_max ?? null };
                const ins = await supabase.from('monster_spawns').insert([row]);
                if (ins.error) throw ins.error;
                invalidateCachesFor('monster_spawns');
                notes.push('地圖出沒怪物');
            }
        }
        const { data: mons, error: mErr } = await supabase.from('monsters').select('id,maps').eq('name', mon).limit(1);
        if (mErr) throw mErr;
        if (mons.length) {
            const list = String(mons[0].maps ?? '').split(/[、,，\n]/).map(x => x.trim()).filter(Boolean);
            if (!list.includes(map)) {
                const up = await supabase.from('monsters').update({ maps: [...list, map].join('、') }).eq('id', mons[0].id);
                if (up.error) throw up.error;
                invalidateCachesFor('monsters');
                notes.push('怪物圖鑑的出沒地圖');
            }
        }
    } catch (e) { alert('主資料已存好，但順便補出沒資料時失敗：' + e.message); return; }
    if (notes.length) showToast(`➕ 已順便把「${mon}」加到${map}的${notes.join('、')}`);
}
async function loadZoneDropCache() {
    if (!app.zoneDropCache) app.zoneDropCache = await fetchAllRows('map_zone_drops', 'id,map_id,drop_equidcard,drop_skillcard');
    return app.zoneDropCache;
}
export async function updateDerivedDrop() {
    const dd = TABLE_CONFIGS[app.currentTable]?.derivedDrop;
    const dropEl = document.getElementById('edit-drop');
    if (!dd || !dropEl) return;
    let box = document.getElementById('derivedDropBox');
    if (!box) { box = document.createElement('small'); box.id = 'derivedDropBox'; box.className = 'field-hint derived-drop'; dropEl.parentElement.appendChild(box); }
    const name = tt(document.getElementById('edit-card_id')?.value);
    if (!name) { box.textContent = ''; return; }
    let rows = [];
    try { rows = await loadZoneDropCache(); } catch (e) { box.textContent = ''; return; }
    const maps = [...new Set(rows.filter(r => String(r[dd.col] || '').split('、').includes(name)).map(r => r.map_id))];
    const field = tt(dropEl.value);
    const found = maps.length ? `區域掉落表查到 ${maps.length} 張地圖：${maps.join('、')}` : '區域掉落表查不到這張卡';
    let shows;
    if (dd.fieldFirst) shows = (field && field !== '未知') ? `這格「${field}」` : (maps.length ? '區域掉落表的地圖' : '「未知」');
    else shows = maps.length ? '區域掉落表的地圖（這格不會顯示）' : (field ? `這格「${field}」` : '「-」');
    box.innerHTML = `🔎 ${escHtml(found)}。<br>網站目前會顯示：<b>${escHtml(shows)}</b>（${dd.fieldFirst ? '這頁是這格有填就用這格，空白或「未知」才用區域掉落表' : '這頁是區域掉落表優先，查不到才用這格'}）`;
}

// ---------- 日期欄位 ----------
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// 填值時：日期欄遇到不是 YYYY-MM-DD 的舊資料，先試著轉，轉不了就改回一般文字框，避免存檔時被清空
export function setFieldValue(el, raw) {
    const v = (raw === null || raw === undefined) ? '' : raw;
    if (el.type === 'date' && v !== '') {
        const m = String(v).trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
        if (m) { el.value = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; return; }
        el.type = 'text';
    }
    el.value = v;
}
function fillTodayDates() {
    (TABLE_CONFIGS[app.currentTable]?.fields || []).filter(f => f.type === 'date' && !f.noToday).forEach(f => {
        const el = document.getElementById('edit-' + f.id);
        if (el && !el.value) el.value = todayStr();
    });
}

// ---------- 一鍵帶入（怪物圖鑑「出沒地圖」）----------
const FILL_BUTTONS = {
    mapsFromSpawns: {
        label: '依「地圖出沒怪物」更新',
        run: async () => {
            const name = (document.getElementById('edit-name')?.value || '').trim();
            if (!name) { alert('先填怪物名稱'); return null; }
            const [a, b] = await Promise.all([
                supabase.from('monster_spawns').select('map_name, level_min').eq('monster_name', name),
                supabase.from('monster_zone_spawns').select('map_name, level_min').eq('monster_name', name),
            ]);
            const rows = [...(a.data || []), ...(b.data || [])].sort((x, y) => (x.level_min ?? 0) - (y.level_min ?? 0));
            const maps = [...new Set(rows.map(r => String(r.map_name ?? '').trim()).filter(Boolean))];
            if (!maps.length) { alert(`「地圖出沒怪物」和「分區出沒怪物」裡都還沒有「${name}」`); return null; }
            return maps.join('、');
        },
    },
};
function fillButtonHtml(f) {
    const b = FILL_BUTTONS[f.fillButton];
    return b ? `<button type="button" class="btn fill-btn" onclick="runFillButton('${f.id}')"><i class="fas fa-magic"></i> ${b.label}</button>` : '';
}
window.runFillButton = async (id) => {
    const f = (TABLE_CONFIGS[app.currentTable]?.fields || []).find(x => x.id === id);
    const b = f && FILL_BUTTONS[f.fillButton];
    const el = document.getElementById('edit-' + id);
    if (!b || !el) return;
    const v = await b.run();
    if (v == null) return;
    el.value = v; app.isDirty = true;
    el.dispatchEvent(new Event('input', { bubbles: true }));
};

// 🚀 關聯下拉選單（例如技能等級的「對應技能」）：從對照的資料表抓選項，同一次登入只抓一次
export const relationOptions = {};
async function loadRelationOptions() {
    const config = TABLE_CONFIGS[app.currentTable];
    const fields = (config?.fields || []).filter(f => f.relation);
    for (const f of fields) {
        const key = `${app.currentTable}.${f.id}`;
        if (relationOptions[key]) continue;
        const r = f.relation;
        const table = TABLE_CONFIGS[r.targetTable]?.tableName || r.targetTable;
        const rows = [];
        for (let from = 0; ; from += 1000) {
            const { data, error } = await supabase.from(table)
                .select(`${r.idField},${r.nameField}`)
                .order(r.idField, { ascending: true })
                .range(from, from + 999);
            if (error) { alert(`「${f.label}」的選項載入失敗：` + error.message); return false; }
            rows.push(...data);
            if (data.length < 1000) break;
        }
        relationOptions[key] = rows.map(d => ({
            value: String(d[r.idField]),
            text: d[r.nameField] ? `${d[r.nameField]}（${d[r.idField]}）` : String(d[r.idField]),
        }));
    }
    return true;
}

// 動態產生編輯表單
function renderEditForm() {
    const config = TABLE_CONFIGS[app.currentTable];
    const grid = document.getElementById('dynamicFormGrid');

    // 🛡️ 防呆 1：如果沒有設定檔或沒有 fields，直接清空並離開，絕對不往下跑 .map()
    if (!config || !config.fields || !Array.isArray(config.fields)) {
        if (grid) grid.innerHTML = '';
        return;
    }

    // 1. 先根據 group 對欄位進行分類
    const groups = {};
    config.fields.forEach(f => {
        const groupName = f.group || '一般設定';
        if (!groups[groupName]) groups[groupName] = [];
        groups[groupName].push(f);
    });

    // 2. 渲染分類後的 HTML
    grid.innerHTML = (config.image ? imagePreviewHtml() : '') + Object.keys(groups).map(groupName => {
        const fieldsHtml = groups[groupName].map(f => {
            let input = '';
            if (f.type === 'select' && f.relation) {
                const options = relationOptions[`${app.currentTable}.${f.id}`] || [];
                input = `<select id="edit-${f.id}" ${f.required ? 'required' : ''}><option value="">${f.required ? '請選擇' : '（無）'}</option>${options.map(o => `<option value="${escHtml(o.value)}">${escHtml(o.text)}</option>`).join('')}</select>`;
            } else if (f.type === 'select') {
                // 🛡️ 防呆 2：確保 options 存在
                const options = f.options || [];
                input = `<select id="edit-${f.id}">${options.map(o => `<option value="${o}">${o}</option>`).join('')}</select>`;
            } else if (f.type === 'checkbox') {
                const options = f.options || [];
                input = `<div id="edit-${f.id}" class="checkbox-group">${options.map(o => `
                        <label class="checkbox-item">
                            <input type="checkbox" value="${o}"> ${o}
                        </label>`).join('')}</div>`;
            } else if (f.type === 'richtext') {
                // 圖文編輯器：先放 textarea，表單畫好後由 js/admin-richtext.js 換成編輯器（存檔照樣讀 textarea）
                input = `<textarea id="edit-${f.id}" data-rich="1" rows="12" spellcheck="false"></textarea>`;
            } else if (f.type === 'textarea') {
                input = `<textarea id="edit-${f.id}" rows="4" style="resize: vertical; min-height: 80px;" ${f.suggest ? 'autocomplete="off" spellcheck="false"' : ''}></textarea>`;
            } else {
                input = `<input type="${f.type || 'text'}" id="edit-${f.id}" ${f.type === 'number' ? 'step="any"' : ''} ${f.required ? 'required' : ''} ${f.readOnly ? 'readonly style="background:#f1f5f9; cursor:not-allowed;"' : ''} ${f.ref ? `list="dl-${f.ref}" autocomplete="off"` : ''} ${f.listFromData ? `list="dlown-${f.id}" autocomplete="off"` : ''} ${f.suggest ? 'autocomplete="off"' : ''}>`;
                if (f.listFromData) {
                    const own = [...new Set(app.allData.map(d => String(d[f.id] ?? '').trim()).filter(Boolean))].sort(sortZh);
                    input += `<datalist id="dlown-${f.id}">${own.map(v => `<option value="${escHtml(v)}">`).join('')}</datalist>`;
                }
            }
            const autoHint = f.listFromData ? '可以從清單選現有的，也可以打新的' : f.ref ? '可以打幾個字，從清單裡選' : (f.suggest ? `打字會跳出${SUGGEST_SOURCES[f.suggest]?.label || ''}讓你選${SUGGEST_SOURCES[f.suggest]?.appendSep === false ? '' : '，用「、」接下一個'}` : '');

            return `
                    <div class="form-group" style="grid-column: span ${f.grid || 1}">
                        <label>${f.label}</label>
                        ${f.markup ? markupBarHtml(f) : ''}
                        ${input}
                        ${f.fillButton ? fillButtonHtml(f) : ''}
                        ${f.markup ? `<div class="mk-preview" id="mkprev-${f.id}"></div>` : ''}
                        ${(f.hint || autoHint) ? `<small class="field-hint">${f.hint || autoHint}</small>` : ''}
                        ${(f.ref || f.suggest) ? `<small class="ref-warn" id="refwarn-${f.id}"></small>` : ''}
                        ${checksDup(f) ? `<small class="ref-warn dup" id="dupwarn-${f.id}"></small>` : ''}
                    </div>
                `;
        }).join('');

        if ((config.collapsedGroups || []).includes(groupName)) {
            return `
                <details class="form-section">
                    <summary class="form-section-title"><i class="fas fa-box-archive"></i> ${groupName}</summary>
                    <div class="form-section-grid">
                        ${fieldsHtml}
                    </div>
                </details>
            `;
        }
        return `
                <div class="form-section">
                    <div class="form-section-title">
                        <i class="fas fa-layer-group"></i> ${groupName}
                    </div>
                    <div class="form-section-grid">
                        ${fieldsHtml}
                    </div>
                </div>
            `;
    }).join('') + (config.coordPicker ? coordPickerHtml() : '') + (config.polygonPicker ? polygonPickerHtml() : '') + refDatalistsHtml(config);
    if (config.fields.some(f => f.type === 'richtext')) initRichEditors(grid);
}

window.openAddModal = async () => {
if (!await verifySessionBeforeAction()) return;

// 🚀 如果資料還在載入中，提示使用者
if (app.allData.length === 0 && document.getElementById('stat-count').innerText === '...') {
    alert('資料正在載入中，請稍候再試');
    return;
}

if (formOpening) return; // 清單還在載入，連按不要重複開
formOpening = true;
const doneBusy = busyAfter(200, '正在載入表單需要的清單…');
try {
    if (!await loadRelationOptions()) return;
    await ensureRefs();
    await ensureSuggest();
} finally { doneBusy(); formOpening = false; }
closeSuggest();
renderEditForm();
document.getElementById('modalTitle').innerText = '新增' + TABLE_CONFIGS[app.currentTable].title.replace(/管理$/, '');
updateModalButtons(false);
document.getElementById('current-record-id').value = '';
app.editingOriginal = null;
document.getElementById('editForm').reset();

// 🚀 更聰明的 sort_id 計算：取最大值 + 1，而不是單純長度 + 1
if (document.getElementById('edit-sort_id')) {
    const maxSortId = app.allData.length > 0 ? Math.max(...app.allData.map(d => parseInt(d.sort_id) || 0)) : 0;
    document.getElementById('edit-sort_id').value = maxSortId + 1;
}
prefillRemembered(); // 🚀 帶入剛剛用的地圖（或目前篩選的地圖）
suggestScopedSortId();
fillTodayDates();     // 🚀 日期欄預設今天
afterFormFilled();

app.isDirty = false; // 🚀 重設修改狀態
renderDraftBar(); // 有上次沒存的草稿就提示

// 🚀 【新增關鍵修正】讓新增視窗點開時也全面置頂
const editModal = document.getElementById('editModal');
if (editModal) {
    editModal.style.display = 'block';

    setTimeout(() => {
        editModal.scrollTop = 0; // 外殼置頂
        const innerContent = editModal.querySelector('.modal-content') || document.getElementById('modalContent');
        if (innerContent) innerContent.scrollTop = 0; // 內部容器置頂
    }, 10);
}
};

// 把一筆資料填進表單（編輯、複製共用）
function fillForm(item) {
        app.editingOriginal = item;
        TABLE_CONFIGS[app.currentTable].fields.forEach(f => {
        const el = document.getElementById('edit-' + f.id);
        if (el) {
            if (f.type === 'checkbox') {
                const values = (item[f.id] || '').split('、');
                el.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                    cb.checked = values.includes(cb.value);
                });
            } else if (f.id === 'points' && typeof item[f.id] === 'object' && item[f.id] !== null) {
                // 🚀 新增關鍵修正：如果是 points 欄位且是個物件（陣列），就用 JSON.stringify 還原成帶括號的字串
                el.value = JSON.stringify(item[f.id]);
            } else {
                setFieldValue(el, item[f.id]);
                // 關聯下拉選單：資料庫的值不在選項裡時，補一個選項保留它，避免存檔時被清掉
                if (f.relation && item[f.id] != null && item[f.id] !== '' && el.value !== String(item[f.id])) {
                    const opt = new Option(`${item[f.id]}（不在清單中）`, String(item[f.id]));
                    el.add(opt, 1);
                    el.value = opt.value;
                }
                // 下拉選單：大小寫不同也要選到對的選項（例如資料庫的 true 對應選項 TRUE），避免存檔時被改成第一個選項
                if (f.type === 'select' && el.value !== String(item[f.id] ?? '')) {
                    const want = String(item[f.id] ?? '').toLowerCase();
                    const opt = [...el.options].find(o => o.value.toLowerCase() === want);
                    if (opt) el.value = opt.value;
                }
                // 🛡️ 資料庫的值不在選項裡（或原本空白、選項又沒有空白）：補一個選項把原值留著，存檔才不會被清掉
                if (f.type === 'select' && !f.relation && el.value !== String(item[f.id] ?? '') && ![...el.options].some(o => o.value.toLowerCase() === String(item[f.id] ?? '').toLowerCase())) {
                    const raw = String(item[f.id] ?? '');
                    const opt = new Option(raw === '' ? '（空白）' : `${raw}（原本的值，不在選項裡）`, raw);
                    el.add(opt, 0);
                    el.value = raw;
                }
            }
        }
    });
}

window.openEditModal = async (id) => {
    // --- 💡 新增的攔截點開始 ---
    // 如果現在正在看的是 'skills' 頁面，就把工作交給 skill-manager.js
    if (app.currentTable === 'skills' || app.currentTable === 'skill_levels') {
        if (typeof openSkillManager === 'function') {
            // 「技能各等級數據」的每一列是某一級，要用它的 skill_id 開那個技能
            const row = app.currentTable === 'skill_levels' ? app.allData.find(d => String(d.id) === String(id)) : null;
            openSkillManager(row ? row.skill_id : id);
            return; // 終止原本的通用編輯邏輯
        }
    }

    if (!await verifySessionBeforeAction()) return;
    const item = app.allData.find(d => d.id == id);
    if (!item) return;

    if (formOpening) return;
    formOpening = true;
    const doneBusy = busyAfter(200, '正在載入表單需要的清單…');
    try {
        if (!await loadRelationOptions()) return;
        await ensureRefs();
        await ensureSuggest();
    } finally { doneBusy(); formOpening = false; }
    closeSuggest();
    renderEditForm();
    const titleText = item.name || item.item || item.skillName || item.items || item.skillname || item.mapid || trashLabel({ row: item });
    document.getElementById('modalTitle').innerText = '編輯：' + titleText;
    document.getElementById('current-record-id').value = item.id;
    updateModalButtons(true);

    fillForm(item);
    afterFormFilled();

    app.isDirty = false; // 🚀 填充資料後重設修改狀態
    renderDraftBar(); // 有上次沒存的草稿就提示

    const editModal = document.getElementById('editModal');
    if (editModal) {
        editModal.style.display = 'block';

        // 🚀 使用微型延時，確保 DOM 表單渲染完畢後精準置頂
        setTimeout(() => {
            editModal.scrollTop = 0; // 外殼置頂

            // 如果內部有滾動容器，也可以順便清（例如 id 為 modalContent 的地方）
            const innerContent = editModal.querySelector('.modal-content') || document.getElementById('modalContent');
            if (innerContent) innerContent.scrollTop = 0;
        }, 10);
    }
    // 💡 刪除了原本重複在最底下的 display = 'block' 行，讓程式更乾淨！
};

window.deleteItem = async (id) => {
    if (!await verifySessionBeforeAction()) return;
    if (!confirm('確定要刪除這筆資料嗎？\n（刪掉的會先留在這台電腦的「最近刪除」，按錯可以救回）')) return;

    const config = TABLE_CONFIGS[app.currentTable];
    const doomed = app.allData.filter(d => String(d.id) === String(id));
    const { error } = await supabase
        .from(config.tableName)
        .delete()
        .eq('id', id);

    if (error) {
        alert('刪除失敗: ' + error.message);
    } else {
        invalidateCachesFor(config.tableName);
        pushTrash(doomed);
        app.selectedIds.delete(String(id));
        showToast('🗑️ 已刪除（可以到「最近刪除」救回）');
        loadTableData({ quiet: true }); // 重新載入表格（捲動位置不動）
    }
};

window.closeModal = (force = false) => {
    // 🚀 如果資料被修改過且不是強制關閉，則彈出確認
    if (!force && app.isDirty) {
        if (!confirm('您有尚未儲存的變更，確定要取消並關閉嗎？\n（關掉後剛改的不會留草稿）')) {
            return;
        }
        deleteDraft(draftKeyNow()); // 確定放棄：草稿一起丟掉
    }
    clearTimeout(draftTimer);
    document.getElementById('editModal').style.display = 'none';
    app.isDirty = false;
};

// 🚀 監聽表單輸入變更
document.addEventListener('input', (e) => {
    if (e.target.closest('#editForm')) {
        app.isDirty = true;
        scheduleDraft();
    }
});
document.addEventListener('change', (e) => {
    if (e.target.closest('#editForm')) {
        app.isDirty = true;
        scheduleDraft();
    }
});
// 畫分區、選建議名稱這類不是打字的改動，也每 5 秒補存一次草稿
setInterval(() => { if (modalIsOpen() && app.isDirty) saveDraftNow(); }, 5000);

// ⌨️ Ctrl+S（Mac 是 ⌘S）＝儲存：編輯視窗、技能編輯器都可以用，不會跳出瀏覽器的「另存網頁」
document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || String(e.key).toLowerCase() !== 's') return;
    if (e.isComposing) return;
    const sm = document.getElementById('skillManagerModal');
    if (sm && sm.style.display === 'block') {
        e.preventDefault();
        if (typeof window.saveSkillAndLevels === 'function') window.saveSkillAndLevels();
        return;
    }
    if (modalIsOpen()) {
        e.preventDefault();
        closeSuggest();
        const form = document.getElementById('editForm');
        if (!form.checkValidity()) { form.reportValidity(); return; }
        form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
}, true);

// ⌨️ 在單行格子裡按 Enter 不要存檔（容易誤存）；多行格子照常換行，清單選字也照常
let enterHintShown = false;
document.addEventListener('keypress', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || !e.target.closest('#editForm')) return;
    e.preventDefault();
    if (!enterHintShown) { enterHintShown = true; showToast('按 Enter 不會存檔；要儲存請按 Ctrl+S 或下面的「儲存」'); }
});

// 🚀 按下 ESC 鍵關閉 Modal
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const modal = document.getElementById('editModal');
        if (modal && modal.style.display === 'block') {
            closeModal();
        }
    }
});

document.getElementById('editForm').onsubmit = async (e) => {
e.preventDefault();
const goNext = saveAndNext; saveAndNext = false; // 「儲存並新增下一筆」只算這一次
if (isSubmitting || checkingSave) return;
checkingSave = true;
try { if (!await verifySessionBeforeAction()) return; } finally { checkingSave = false; }

const submitBtn = document.getElementById('submitBtn');
const btnText = document.getElementById('btnText');
const id = document.getElementById('current-record-id').value;
const config = TABLE_CONFIGS[app.currentTable];
const updates = {};

// 1. 整理表單資料
let formError = null;
config.fields.forEach(f => {
    if (formError) return;
    if (f.readOnly) return; // 🚀 唯讀欄位（例如 UUID）只顯示，不送回資料庫
    const el = document.getElementById('edit-' + f.id);
    if (!el) return;

    if (f.id === 'points') {
        try {
            updates[f.id] = JSON.parse(el.value.trim() || '[]');
        } catch (e) {
            formError = '❌ 點位格式輸入錯誤！';
        }
    } else if (f.type === 'number') {
        // 🚀 保留小數；留空存成 null（顯示順序留空則視為 0）
        const raw = String(el.value).trim();
        if (raw === '') {
            updates[f.id] = (f.id === 'sort_id') ? 0 : null;
        } else {
            const num = Number(raw);
            if (Number.isNaN(num)) {
                formError = `❌「${f.label}」必須是數字`;
            } else {
                updates[f.id] = num;
            }
        }
    } else if (f.relation || f.emptyNull) {
        // 關聯下拉選單選「無」、或資料庫是日期型別的欄位清空（emptyNull）時存成 null，存空字串資料庫會拒絕
        updates[f.id] = el.value === '' ? null : el.value;
    } else if (f.type === 'select' && el.value === '' && (isBoolField(f) || (app.editingOriginal && id && app.editingOriginal[f.id] == null))) {
        // 是/否欄位空白、或原本就是空的（null）沒動：存 null，不要存空字串（是/否欄位存空字串資料庫會拒絕）
        updates[f.id] = null;
    } else if (id && app.editingOriginal && app.editingOriginal[f.id] == null && el.value === '' && f.type !== 'checkbox') {
        updates[f.id] = null; // 原本 null、沒填：保持 null
    } else {
        updates[f.id] = (f.type === 'checkbox') ?
                  Array.from(el.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value).join('、') :
                  f.ref ? el.value.trim() :
                  f.suggest ? el.value.replace(/[、,，\s]+$/, '') :
                  el.value;
    }
});
if (formError) {
    alert(formError);
    return;
}
// 🚀 存檔前要確認的事（名稱對不上、同名、改名連動）集中在一個視窗，一次看完
const refProblems = collectRefProblems();
const dupMsg = duplicateWarning(config, updates, id);
const nameField = NAME_FIELD[config.tableName];
const renameFrom = (id && app.editingOriginal && nameField && nameField in updates && tt(app.editingOriginal[nameField]) && tt(app.editingOriginal[nameField]) !== tt(updates[nameField]))
    ? { oldName: tt(app.editingOriginal[nameField]), newName: tt(updates[nameField]), scope: tt(app.editingOriginal.map_name ?? ''), selfId: id } : null;
let renamePlan = null;      // 要一起改的地方（沒有或不要改＝null）
let renameImages = [];      // 要複製成新名字的圖
checkingSave = true;
try {
    const ok = await confirmBeforeSave();
    if (!ok) return;
} finally { checkingSave = false; }

// 回傳 false＝取消，不要存
async function confirmBeforeSave() {
    if (!refProblems.length && !dupMsg && !renameFrom) return true;
    const dlg = openCheckDialog('存檔前確認');
    const sections = [];
    if (refProblems.length) sections.push({ warn: true, title: '有名稱對不上，網站可能連不起來', items: refProblems });
    if (dupMsg) sections.push({ warn: true, title: '有同名的資料', note: dupMsg + '網站搜尋、連結可能會抓到另一筆。' });
    let plan = null;
    if (renameFrom) {
        dlg.progress('正在找哪些地方用到舊名稱…');
        try {
            plan = await prepareRename(config, renameFrom.oldName, renameFrom.newName, renameFrom.scope, renameFrom.selfId,
                (n, all) => dlg.progress(all ? `正在找哪些地方用到舊名稱…（查完 ${n}／${all} 張表）` : '正在檢查圖檔…'));
        } catch (e) { sections.push({ warn: true, title: '沒辦法檢查其他地方有沒有用到舊名稱', note: e.message }); }
        if (dlg.cancelled) return false;
        if (plan?.list.length) sections.push({ title: `「${renameFrom.oldName}」改成「${renameFrom.newName}」，其他地方還有 ${plan.list.length} 筆用到舊名稱`, items: renameSummary(plan) });
        if (plan?.skipped.length) sections.push({ warn: true, title: '這些欄位讀不到，沒檢查到舊名稱', items: plan.skipped });
        if (plan?.images.length) {
            if (canCopyImages()) renameImages = plan.images;
            else sections.push({ title: '圖檔還是舊名字，存好後記得改名（或用「上傳圖示」）', items: plan.images.map(x => `${x.from} → ${x.to}`) });
        }
    }
    if (!sections.length) { dlg.close(); return true; }
    const ans = await dlg.ask({ sections, okText: '儲存', cancelText: '回去修改', check: plan?.list.length ? { label: `其他 ${plan.list.length} 筆的舊名稱也一起改` } : null });
    if (!ans) return false;
    if (plan?.list.length && ans.checked) renamePlan = plan;
    return true;
}

let pushedOriginals = []; // 🚀 記錄被推擠前的原始排序，主資料失敗時用來還原
try {
    isSubmitting = true;
    submitBtn.disabled = true;
    btnText.innerText = '正在處理資料...';

    // 2. 🚀 【排序推擠邏輯】必須放在儲存主資料之前
    const targetSortId = parseInt(updates.sort_id) || 0;

    // 🚀 有些表的顯示順序是「每張地圖各自排」（例如地圖傳點、地圖 NPC），
    //    只跟同一張地圖的資料比，不然會把其他地圖幾百筆一起往後推，存檔要等很久
    const scopeField = config.sortScope;
    const sortPool = scopeField
        ? app.allData.filter(d => String(d[scopeField] ?? '').trim() === String(updates[scopeField] ?? '').trim())
        : app.allData;

    // 檢查是否有撞號 (排除自己)
    const needsPush = sortPool.some(d => parseInt(d.sort_id) === targetSortId && String(d.id) !== String(id));

    if (needsPush) {
        // 找出需要往後推的資料：從撞號的那一筆開始，連續的號碼一路推 +1，遇到空號就停
        // （空號後面的資料不用動，順序一樣正確，也少改很多筆）
        const candidates = sortPool
            .filter(d => parseInt(d.sort_id) >= targetSortId && String(d.id) !== String(id))
            .sort((a, b) => parseInt(a.sort_id) - parseInt(b.sort_id));
        const affected = [];
        let reach = targetSortId;
        for (const d of candidates) {
            const sid = parseInt(d.sort_id);
            if (sid > reach) break;
            affected.push(d);
            reach = Math.max(reach, sid + 1);
        }

        if (affected.length > 0) {
            btnText.innerText = `正在推擠 ${affected.length} 筆資料...`;
            // 🛡️ 只改 sort_id，其他欄位完全不碰（避免用畫面上的舊資料蓋掉別的欄位）
            const pushErr = await updateSortIds(config.tableName, affected.map(d => ({ id: d.id, sort_id: parseInt(d.sort_id) + 1 })));
            pushedOriginals = affected.map(d => ({ id: d.id, sort_id: d.sort_id })); // 推擠過的都要能還原
            if (pushErr) throw new Error('排序推擠失敗: ' + pushErr.message);
        }
    }

    // 3. 儲存主資料
    btnText.innerText = '正在儲存主資料...';
    let res = id ?
        await supabase.from(config.tableName).update(updates).eq('id', id) :
        await supabase.from(config.tableName).insert([updates]).select('id');

    if (res.error) throw res.error;
    const savedId = id || (Array.isArray(res.data) && res.data[0] ? res.data[0].id : null);
    rememberSaved(updates);
    // 名稱清單：沒改名就只把新名稱加進去（不用整份重抓）；改名才整份重抓
    invalidateCachesFor(config.tableName, renameFrom ? null : updates);
    // 可以按「復原」的內容：這一筆改到的欄位，加上一起改名的其他資料
    const undoList = id && app.editingOriginal ? changedValues(config.tableName, id, app.editingOriginal, updates) : [];
    if (renamePlan) {
        const done = await applyRename(renamePlan, (n, all) => { btnText.innerText = `正在改其他地方的舊名稱 ${n}／${all}...`; });
        undoList.push(...done.map(p => ({ table: p.table, id: p.id, old: p.old, now: p.changes })));
    }
    if (renameImages.length) await copyRenamedImages(renameImages);
    if (config.tableName === 'monster_zone_spawns' || config.tableName === 'monster_spawns') await syncSpawnLinks(config.tableName, updates);

    // 只改了這一筆、順序也沒動：只重抓這一筆；其他情況整張安靜重抓。兩種都不會跳回最上面
    const onlyThisRow = id && !pushedOriginals.length && !renameFrom && app.editingOriginal && app.currentTable !== 'changelog'
        && String(updates.sort_id ?? '') === String(app.editingOriginal.sort_id ?? '')
        && (!config.orderBy || String(updates[config.orderBy] ?? '') === String(app.editingOriginal[config.orderBy] ?? ''));
    const refresh = () => onlyThisRow ? refreshOneRow(id) : loadTableData({ quiet: true, highlightId: savedId });

    deleteDraft(draftKeyNow()); // 存好了，草稿不用留
    closeModal(true);
    if (goNext) {
        showToast('✅ 已儲存，接著新增下一筆', undoAction(undoList));
        await refresh();
        await window.openAddModal();
    } else {
        showToast('✅ 已儲存' + (undoList.length > 1 ? `（連同其他 ${undoList.length - 1} 筆的舊名稱）` : ''), undoAction(undoList));
        refresh();
    }
} catch (err) {
    // 🚀 主資料儲存失敗：把剛才推擠過的排序還原回去，避免排序出現空號
    let rollbackMsg = '';
    if (pushedOriginals.length > 0) {
        const rollbackErr = await updateSortIds(config.tableName, pushedOriginals);
        rollbackMsg = rollbackErr
            ? '\n⚠️ 排序還原也失敗了，請重新整理後檢查顯示順序：' + rollbackErr.message
            : '\n（已自動還原其他資料的顯示順序）';
    }
    alert('❌ 失敗: ' + err.message + rollbackMsg);
} finally {
    isSubmitting = false;
    submitBtn.disabled = false;
    btnText.innerText = '儲存資料至雲端';
}
};

// ---------- 載入中提示：超過 ms 毫秒還沒好才顯示，回傳「結束」函式 ----------
let formOpening = false;

// ---------- 儲存並新增下一筆、上一筆／下一筆 ----------
window.saveAndNextClick = () => {
    saveAndNext = true;
    const form = document.getElementById('editForm');
    if (!form.checkValidity()) { saveAndNext = false; form.reportValidity(); return; }
    form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
};
function updateModalButtons(isEdit) {
    const nav = document.getElementById('modalNav');
    const id = document.getElementById('current-record-id').value;
    const idx = isEdit ? visibleRows.findIndex(d => String(d.id) === String(id)) : -1;
    if (nav) nav.style.display = (isEdit && idx >= 0 && visibleRows.length > 1) ? 'flex' : 'none';
    const prev = document.getElementById('prevRecBtn'), next = document.getElementById('nextRecBtn');
    if (prev) prev.disabled = idx <= 0;
    if (next) next.disabled = idx < 0 || idx >= visibleRows.length - 1;
}
window.editStep = async (d) => {
    const id = document.getElementById('current-record-id').value;
    const idx = visibleRows.findIndex(r => String(r.id) === String(id));
    const target = visibleRows[idx + d];
    if (idx < 0 || !target) return;
    if (app.isDirty) {
        if (!confirm('這筆還沒儲存，確定要跳到' + (d < 0 ? '上一筆' : '下一筆') + '嗎？（剛改的會不見）')) return;
        deleteDraft(draftKeyNow());
    }
    app.isDirty = false;
    await window.openEditModal(target.id);
};
