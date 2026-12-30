// ==========================================
// 後台名稱對照與打字建議、自動帶入等級、名稱清單快取
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { app, escHtml, sortZh, fetchAllRows, MATERIAL_COLS, tt } from './admin-core.js'
import { relationOptions } from './admin-form.js'

// ---------- 1. 名稱對照（地圖／怪物／分區）----------
export let refCache = null;
let refPending = null; // 正在抓的話，大家等同一份，不要重複抓
export function loadRefs(force = false) {
    if (refCache && !force) return Promise.resolve(refCache);
    if (!refPending) refPending = fetchRefs().finally(() => { refPending = null; });
    return refPending;
}
async function fetchRefs() {
    const [maps, mons, zones] = await Promise.all([
        fetchAllRows('detailed_map', 'id,mapid,game_max_x,game_max_y'),
        fetchAllRows('monsters', 'id,name,level_min,level_max'),
        fetchAllRows('map_polygon_zones', 'id,map_name,zone_name'),
    ]);
    const mapInfo = new Map();
    maps.forEach(m => { const n = String(m.mapid ?? '').trim(); if (n) mapInfo.set(n, m); });
    const monsters = new Set(mons.map(m => String(m.name ?? '').trim()).filter(Boolean));
    const monsterLv = new Map(mons.map(m => [String(m.name ?? '').trim(), [m.level_min, m.level_max]]));
    const zonesByMap = new Map();
    zones.forEach(z => {
        const k = String(z.map_name ?? '').trim();
        if (!zonesByMap.has(k)) zonesByMap.set(k, new Set());
        if (z.zone_name) zonesByMap.get(k).add(String(z.zone_name).trim());
    });
    refCache = { mapInfo, monsters, zonesByMap, monsterLv };
    return refCache;
}
const needsRefs = (config) => !!config && ((config.fields || []).some(f => f.ref || f.suggest === 'map' || f.suggest === 'monster') || !!config.polygonPicker || !!config.coordPicker);
export async function ensureRefs() {
    if (!needsRefs(TABLE_CONFIGS[app.currentTable])) return;
    try { await loadRefs(); } catch (e) { console.warn('名稱清單載入失敗', e); }
}

export function refDatalistsHtml(config) {
    if (!refCache) return '';
    const kinds = new Set((config.fields || []).filter(f => f.ref).map(f => f.ref));
    const opts = (list) => [...list].sort(sortZh).map(n => `<option value="${escHtml(n)}">`).join('');
    let html = '';
    if (kinds.has('map')) html += `<datalist id="dl-map">${opts(refCache.mapInfo.keys())}</datalist>`;
    if (kinds.has('monster')) html += `<datalist id="dl-monster">${opts(refCache.monsters)}</datalist>`;
    if (kinds.has('zone')) html += `<datalist id="dl-zone"></datalist>`;
    return html;
}

// 回傳 null＝空白不檢查；{ ok, msg }
function refCheck(f) {
    const el = document.getElementById('edit-' + f.id);
    if (!el || !refCache) return null;
    const v = el.value.trim();
    if (!v) return null;
    if ((f.refAllow || []).includes(v)) return { ok: true, msg: '' };
    if (f.ref === 'map') return refCache.mapInfo.has(v) ? { ok: true, msg: '✓ 有這張地圖' } : { ok: false, msg: `找不到「${v}」這張地圖（要和「地圖資訊」的名稱一模一樣）` };
    if (f.ref === 'monster') return refCache.monsters.has(v) ? { ok: true, msg: '✓ 怪物圖鑑有這隻' } : { ok: false, msg: `怪物圖鑑沒有「${v}」` };
    if (f.ref === 'zone') {
        const mapName = (document.getElementById('edit-' + f.refMap)?.value || '').trim();
        const set = refCache.zonesByMap.get(mapName);
        if (!set || !set.size) return { ok: false, msg: `「${mapName || '（還沒填地圖）'}」在「地圖區域管理」還沒有分區` };
        return set.has(v) ? { ok: true, msg: '✓ 有這個分區' } : { ok: false, msg: `「${mapName}」沒有叫「${v}」的分區（現有：${[...set].sort(sortZh).join('、')}）` };
    }
    return null;
}
export function validateRefs() {
    const config = TABLE_CONFIGS[app.currentTable];
    (config?.fields || []).filter(f => f.ref).forEach(f => {
        if (f.ref === 'zone' && refCache) { // 分區選項跟著地圖變
            const dl = document.getElementById('dl-zone');
            const mapName = (document.getElementById('edit-' + f.refMap)?.value || '').trim();
            if (dl) dl.innerHTML = [...(refCache.zonesByMap.get(mapName) || [])].sort(sortZh).map(z => `<option value="${escHtml(z)}">`).join('');
        }
        const r = refCheck(f);
        const box = document.getElementById('refwarn-' + f.id);
        if (box) { box.textContent = r ? (r.ok ? r.msg : '⚠ ' + r.msg) : ''; box.className = 'ref-warn ' + (r ? (r.ok ? 'ok' : 'bad') : ''); }
        document.getElementById('edit-' + f.id)?.classList.toggle('ref-bad', !!(r && !r.ok));
    });
    (config?.fields || []).filter(f => f.suggest || f.dupCheck).forEach(f => showSuggestWarn(f));
}
export function collectRefProblems() {
    const config = TABLE_CONFIGS[app.currentTable];
    const out = (config?.fields || []).filter(f => f.ref).map(refCheck).filter(r => r && !r.ok).map(r => r.msg);
    // 掉落這類多名稱欄位只在欄位下方紅字提醒，不擋存檔（有些會加註解文字）
    return out;
}

// ---------- 9. 打字建議（掉落欄位：英雄、卡片、垃圾…，可用「、」連續輸入）----------
const MATERIAL_QTY = /\s*\d+\s*(?:個|\/\s*\d+)?\s*$/; // 材料名後面的數量，例如「銅石2」「藤黃9 / 63」「老鼠糞料50個」
export const SUGGEST_SOURCES = {
    heroes: { label: '英雄清單', from: [['heroes', 'name']] },
    equipCard: { label: '裝備卡＋靈具卡', from: [['card_equip', 'card_id'], ['card_spirit', 'card_id']] },
    skillCard: { label: '主動＋被動技能卡', from: [['card_active', 'card_id'], ['card_passive', 'card_id']] },
    activeCard: { label: '主動技能卡', from: [['card_active', 'card_id']] },
    passiveCard: { label: '被動技能卡', from: [['card_passive', 'card_id']] },
    garbage: { label: '垃圾名聲清單', from: [['garbage', 'name']] },
    monster: { label: '怪物圖鑑', from: [['monsters', 'name']] },
    map: { label: '地圖資訊', from: [['detailed_map', 'mapid']] },
    // NPC：清單旁邊標出在哪張地圖（同名、相似名字才分得出來）
    npc: {
        label: '地圖 NPC', appendSep: false, // 起點 NPC 欄只填一位，選了不用自動加「、」
        load: async () => {
            const set = new Set(), where = {};
            (await fetchAllRows('map_npcs', 'id,npc_name,map_name,visible')).forEach(r => {
                const n = String(r.npc_name ?? '').trim();
                if (!n) return;
                set.add(n);
                const m = String(r.map_name ?? '').trim() + (r.visible === '隱藏' ? '（隱藏）' : '');
                (where[n] = where[n] || new Set()).add(m);
            });
            SUGGEST_SUB.npc = Object.fromEntries(Object.entries(where).map(([n, s]) => [n, [...s].sort(sortZh).join('、')]));
            return set;
        },
    },
    // 材料：道具＋垃圾＋各生產表用過的材料名（去掉數量）。只帶入名稱，數量自己補
    material: {
        deps: ['items', 'garbage', 'works', 'weapons', 'equipment', 'accessories', 'medicine', 'beautiful'],
        label: '材料（道具、垃圾、製作材料、成品，和用過的材料）', sep: /[、,，\n.．]/, norm: (t) => t.replace(MATERIAL_QTY, '').trim(), appendSep: false,
        load: async () => {
            // set＝打字建議清單；strict＝不會紅字的名稱（清單表裡有的，或至少兩筆資料用過的）
            // 只在一筆資料出現過的名稱（多半是打錯字）會紅字提醒，不擋存檔
            const set = new Set(), strict = new Set();
            // 所有表同時抓（以前一張一張等，第一次開表單要好幾秒）
            const nameJobs = Object.entries(MATERIAL_NAME_COL).map(([t, c]) => fetchAllRows(t, `id,${c}`).catch(() => []).then(rows => ({ c, rows })));
            const matJobs = Object.entries(MATERIAL_COLS).concat([['items', 0]]).map(([t, n]) => {
                const cols = t === 'items' ? ['materials'] : Array.from({ length: n }, (_, i) => 'material' + (i + 1));
                return fetchAllRows(t, 'id,' + cols.join(',')).catch(() => fetchAllRows(t, 'id,' + cols.slice(0, 5).join(',')).catch(() => [])).then(rows => ({ cols, rows }));
            });
            const [nameRes, matRes] = await Promise.all([Promise.all(nameJobs), Promise.all(matJobs)]);
            nameRes.forEach(({ c, rows }) => rows.forEach(r => { const v = String(r[c] ?? '').trim(); if (v) { set.add(v); strict.add(v); } }));
            const usedIn = new Map(); // 名稱 → 用過的資料筆數
            for (const { cols, rows } of matRes) {
                rows.forEach(r => {
                    const names = new Set();
                    cols.forEach(c => String(r[c] ?? '').split(/[、,，\n.．]/).forEach(p => { const v = p.replace(MATERIAL_QTY, '').trim(); if (v && !/^\d+$/.test(v)) names.add(v); }));
                    names.forEach(v => { set.add(v); usedIn.set(v, (usedIn.get(v) || 0) + 1); });
                });
            }
            usedIn.forEach((n, v) => { if (n >= 2) strict.add(v); });
            SUGGEST_STRICT.material = strict;
            return set;
        },
    },
    // 文片：文片重鑄的道具＋材料名
    rune: {
        deps: ['runereset'],
        noDup: true, // 文片組合本來就會重複（例：天馬星+天馬星）
        label: '文片（文片重鑄用過的名稱）', sep: /[、,，\n+＋\s]/, appendSep: false,
        load: async () => {
            const set = new Set();
            (await fetchAllRows('runereset', 'id,item,material1,material2,material3,material4,material5')).forEach(r =>
                ['item', 'material1', 'material2', 'material3', 'material4', 'material5'].forEach(c => { const v = String(r[c] ?? '').trim(); if (v) set.add(v); }));
            return set;
        },
    },
};
const SUGGEST_SEP = /[、,，\n]/;
const srcOf = (f) => SUGGEST_SOURCES[f.suggest] || {};
const sepOf = (f) => srcOf(f).sep || SUGGEST_SEP;
const suggestCache = {};
const SUGGEST_STRICT = {}; // 有的話，紅字提醒用這份（比打字建議清單嚴格）
const SUGGEST_SUB = {};    // 有的話，建議清單每個名字旁邊的小字（例：NPC 在哪張地圖）
const suggestPending = {}; // 正在抓的清單，大家等同一份
export function loadSuggest(key) {
    if (suggestCache[key]) return Promise.resolve(suggestCache[key]);
    if (!SUGGEST_SOURCES[key]) return Promise.resolve([]);
    if (!suggestPending[key]) suggestPending[key] = fetchSuggest(key).finally(() => { delete suggestPending[key]; });
    return suggestPending[key];
}
async function fetchSuggest(key) {
    const src = SUGGEST_SOURCES[key];
    let set = new Set();
    if (src.load) set = await src.load();
    // 幾張表同時抓，比一張一張等快
    const lists = await Promise.all((src.from || []).map(([table, col]) => fetchAllRows(table, `id,${col}`).then(rows => rows.map(r => String(r[col] ?? '').trim()))));
    lists.flat().forEach(v => { if (v) set.add(v); });
    suggestCache[key] = [...set].sort(sortZh);
    return suggestCache[key];
}
export async function ensureSuggest() {
    const keys = new Set((TABLE_CONFIGS[app.currentTable]?.fields || []).filter(f => f.suggest).map(f => f.suggest));
    await Promise.all([...keys].map(async k => { try { await loadSuggest(k); } catch (e) { console.warn('建議清單載入失敗', k, e); } }));
}
function suggestTokens(f) {
    const el = document.getElementById('edit-' + f.id);
    if (!el) return [];
    const norm = srcOf(f).norm || ((t) => t);
    return el.value.split(sepOf(f)).map(s => norm(s.trim())).filter(Boolean);
}
function suggestUnknown(f) {
    if (f.suggestWarn === false) return [];
    const list = suggestCache[f.suggest];
    if (!list) return [];
    const set = SUGGEST_STRICT[f.suggest] || new Set(list);
    return suggestTokens(f).filter(t => !set.has(t) && !(f.suggestAllow || []).includes(t));
}
// ---------- 同一格重複輸入的提醒（只提醒，不擋存檔、不自動刪）----------
// 有 suggest 的欄位自動檢查（文片除外），其他用「、」分隔的欄位在 admin-config 加 dupCheck: true
export const checksDup = (f) => !!f.dupCheck || (!!f.suggest && !srcOf(f).noDup);
// 把整格拆成一個個名字和位置；括號裡的「、」不算分隔，例如「神通修為丹(下品、綁定)」是一個
function listSpans(f, v) {
    const sep = sepOf(f), norm = srcOf(f).norm || ((t) => t), out = [];
    const masked = v.replace(/[(（][^()（）\n]*[)）]/g, m => '\u0001'.repeat(m.length));
    let segStart = 0;
    for (let i = 0; i <= v.length; i++) {
        if (i < v.length && !sep.test(masked[i])) continue;
        const seg = v.slice(segStart, i), lead = seg.length - seg.trimStart().length, t = seg.trim();
        const name = norm(t);
        if (name) out.push({ start: segStart + lead, end: segStart + lead + t.length, name, segStart });
        segStart = i + 1;
    }
    return out;
}
// 回傳 Map(名字 → 重複的位置)，不含第一次出現的那個
function findDups(f, v) {
    const first = new Set(), dups = new Map();
    listSpans(f, v).forEach(sp => {
        if (!first.has(sp.name)) { first.add(sp.name); return; }
        if (!dups.has(sp.name)) dups.set(sp.name, []);
        dups.get(sp.name).push(sp);
    });
    return dups;
}
// 資料健檢用：這格重複的名字和次數，例如 ['比干（2 次）']
export const dupNames = (f, v) => [...findDups(f, String(v ?? ''))].map(([n, extra]) => `${n}（${extra.length + 1} 次）`);
// 欄位下方顯示重複的名字，回傳要標色的位置
function showDupWarn(f, el) {
    const box = document.getElementById('dupwarn-' + f.id);
    if (!box || !el) return [];
    const dups = checksDup(f) ? findDups(f, el.value) : new Map();
    const names = [...dups.keys()];
    box.innerHTML = names.length
        ? '⚠ 重複輸入：' + names.map((n, i) => `<a href="#" class="dup-jump" data-i="${i}">${escHtml(n)}</a>（${dups.get(n).length + 1} 次）`).join('、')
            + '<span class="sug-jump-tip">（點名字會選取多的那個，按 Delete 就能刪掉）</span>'
        : '';
    box.querySelectorAll('.dup-jump').forEach(a => a.onclick = (e) => {
        e.preventDefault();
        const sp = dups.get(names[+a.dataset.i])[0];
        el.focus(); el.setSelectionRange(Math.max(0, sp.segStart - 1), sp.end); // 連前面的「、」一起選
        scrollToMark(el, sp.start);
    });
    return [...dups.values()].flat().map(sp => ({ start: sp.start, end: sp.end, cls: 'dup' }));
}
function showSuggestWarn(f) {
    const el = document.getElementById('edit-' + f.id);
    const dupSpans = showDupWarn(f, el);
    const box = document.getElementById('refwarn-' + f.id);
    if (!box || !f.suggest) { paintSuggestMarks(el, dupSpans); return; }
    let unknown = suggestUnknown(f);
    let spans = suggestBadSpans(f, el, new Set(unknown));
    // 正在打的那個名字（游標所在那段）先不標紅，打完（離開那段或離開欄位）再檢查
    if (el && document.activeElement === el) {
        const c = el.selectionStart ?? -1;
        spans = spans.filter(sp => !(c >= sp.start && c <= sp.end));
        const left = new Set(spans.map(sp => (srcOf(f).norm || ((t) => t))(sp.text)));
        unknown = unknown.filter(u => left.has(u));
    }
    if (unknown.length) {
        box.innerHTML = `⚠ ${escHtml(srcOf(f).label || '')}找不到：` + spans.map((sp, i) => `<a href="#" class="sug-jump" data-i="${i}">${escHtml(sp.text)}</a>`).join('、')
            + (spans.length ? '<span class="sug-jump-tip">（點名字會跳到框裡那個位置）</span>' : '');
        box.querySelectorAll('.sug-jump').forEach(a => a.onclick = (e) => {
            e.preventDefault();
            const sp = spans[+a.dataset.i];
            el.focus(); el.setSelectionRange(sp.start, sp.end);
            scrollToMark(el, sp.start);
        });
    } else box.textContent = '';
    box.className = 'ref-warn ' + (unknown.length ? 'bad' : '');
    // 同一個名字又找不到又重複時，只標紅框
    paintSuggestMarks(el, spans.concat(dupSpans.filter(d => !spans.some(s => s.start < d.end && d.start < s.end))).sort((a, b) => a.start - b.start));
}
// 找出框裡每個「清單找不到」的名字的位置（start, end）
function suggestBadSpans(f, el, bad) {
    if (!el || !bad.size) return [];
    const sep = sepOf(f), norm = srcOf(f).norm || ((t) => t), v = el.value, out = [];
    let segStart = 0;
    for (let i = 0; i <= v.length; i++) {
        if (i < v.length && !sep.test(v[i])) continue;
        const seg = v.slice(segStart, i), lead = seg.length - seg.trimStart().length, t = seg.trim();
        if (t && bad.has(norm(t))) out.push({ start: segStart + lead, end: segStart + lead + t.length, text: t });
        segStart = i + 1;
    }
    return out;
}
// 在多行框的字後面墊一層，把找不到的名字用紅框標出來
// 墊底層要把輸入框搬進一個外框；搬動「正在打字的框」會讓游標跳出去（注音選字也會被打斷），
// 所以表單一打開就先包好（afterFormFilled），打字中絕不搬動
function sugWrapBack(el) {
    return el.parentElement && el.parentElement.classList.contains('sug-hl-wrap') ? el.previousElementSibling : null;
}
function ensureSugWrap(el) {
    if (!el || el.tagName !== 'TEXTAREA' || !el.isConnected) return null;
    let back = sugWrapBack(el);
    if (!back) {
        const cs = getComputedStyle(el);
        const wrap = document.createElement('div');
        wrap.className = 'sug-hl-wrap';
        wrap.style.background = cs.backgroundColor;
        wrap.style.borderRadius = cs.borderRadius;
        el.parentElement.insertBefore(wrap, el);
        back = document.createElement('div');
        back.className = 'sug-hl-back';
        ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle'].forEach(k => back.style[k] = cs[k]);
        wrap.appendChild(back);
        wrap.appendChild(el);
        el.classList.add('sug-hl-ta');
        el.addEventListener('scroll', () => { back.scrollTop = el.scrollTop; });
        // 拉大輸入框或視窗變寬時，底層跟著變寬，紅框才不會錯位
        if (window.ResizeObserver) new ResizeObserver(() => { back.style.width = el.offsetWidth + 'px'; back.scrollTop = el.scrollTop; }).observe(el);
    }
    return back;
}
export function wrapSuggestFields() {
    (TABLE_CONFIGS[app.currentTable]?.fields || []).filter(f => f.suggest || f.dupCheck).forEach(f => {
        const el = document.getElementById('edit-' + f.id);
        if (el && document.activeElement !== el) ensureSugWrap(el);
    });
}
function paintSuggestMarks(el, spans) {
    if (!el || el.tagName !== 'TEXTAREA') return;
    let back = sugWrapBack(el);
    if (!back) {
        if (!spans.length || document.activeElement === el) return; // 打字中不搬動輸入框
        back = ensureSugWrap(el);
        if (!back) return;
    }
    const v = el.value;
    let html = '', pos = 0;
    spans.forEach(sp => { html += escHtml(v.slice(pos, sp.start)) + `<mark data-s="${sp.start}"${sp.cls ? ` class="${sp.cls}"` : ''}>${escHtml(v.slice(sp.start, sp.end))}</mark>`; pos = sp.end; });
    back.innerHTML = html + escHtml(v.slice(pos)) + ' ';
    back.style.width = el.clientWidth + (el.offsetWidth - el.clientWidth) + 'px';
    back.style.paddingRight = (parseFloat(getComputedStyle(el).paddingRight) + el.offsetWidth - el.clientWidth - parseFloat(getComputedStyle(el).borderLeftWidth) - parseFloat(getComputedStyle(el).borderRightWidth)) + 'px';
    back.scrollTop = el.scrollTop;
}
// 名字在框裡看不到的地方時，捲到那一行
function scrollToMark(el, start) {
    const m = sugWrapBack(el)?.querySelector(`mark[data-s="${start}"]`);
    if (m) el.scrollTop = Math.max(0, m.offsetTop - el.clientHeight / 2);
}
let sugState = null; // { el, f, items, index, start, end }
export function closeSuggest() {
    const box = document.getElementById('suggestBox');
    if (box) box.style.display = 'none';
    sugState = null;
}
function currentToken(el, sep) {
    const pos = el.selectionStart ?? el.value.length;
    const before = el.value.slice(0, pos);
    let start = 0;
    for (let i = before.length - 1; i >= 0; i--) { if (sep.test(before[i])) { start = i + 1; break; } }
    let end = pos;
    while (end < el.value.length && !sep.test(el.value[end])) end++;
    return { start, end, text: el.value.slice(start, pos).trim() };
}
export function openSuggest(el, f) {
    const list = suggestCache[f.suggest];
    if (!list) return closeSuggest();
    const tok = currentToken(el, sepOf(f));
    const norm = srcOf(f).norm || ((t) => t);
    const text = norm(tok.text);
    if (!text) return closeSuggest();
    const kw = text.toLowerCase();
    // 打的字剛好是清單裡的名字，也要列出來（排第一）；不然只看到「賈郝仁」會以為「郝仁」不在清單
    const exact = [], starts = [], contains = [];
    for (const n of list) {
        const l = n.toLowerCase();
        if (l === kw) exact.push(n); else if (l.startsWith(kw)) starts.push(n); else if (l.includes(kw)) contains.push(n);
        if (starts.length >= 15) break;
    }
    const items = exact.concat(starts, contains).slice(0, 15);
    // 只有完全一樣的一個、沒有其他選擇時不用跳清單（Enter 照常換行）
    if (items.length === 1 && exact.length === 1) return closeSuggest();
    if (!items.length) return closeSuggest();
    let box = document.getElementById('suggestBox');
    if (!box) { box = document.createElement('div'); box.id = 'suggestBox'; document.body.appendChild(box); }
    sugState = { el, f, items, index: 0, start: tok.start, end: tok.end };
    // 這格其他位置已經有的名字，清單上標出來
    const used = new Set(checksDup(f) ? listSpans(f, el.value).filter(sp => sp.end <= tok.start || sp.start >= tok.end).map(sp => sp.name) : []);
    box.innerHTML = `<div class="sug-head">${escHtml(srcOf(f).label || '')}（↑↓ 選、Enter 確定）</div>` + items.map((n, i) => {
        const sub = SUGGEST_SUB[f.suggest]?.[n];
        return `<div class="sug-item${i === 0 ? ' active' : ''}" data-i="${i}">${escHtml(n)}${used.has(n) ? ' <span class="sug-sub sug-used">這格已經有了</span>' : n.toLowerCase() === kw ? ' <span class="sug-sub">✓ 已打好</span>' : ''}${sub ? ` <span class="sug-sub">${escHtml(sub)}</span>` : ''}</div>`;
    }).join('');
    const r = el.getBoundingClientRect();
    box.style.left = Math.round(r.left) + 'px';
    box.style.top = Math.round(r.bottom + 2) + 'px';
    box.style.minWidth = Math.min(Math.max(r.width, 180), 320) + 'px';
    box.style.display = 'block';
}
function pickSuggest(i) {
    if (!sugState) return;
    const { el, f, items, start, end } = sugState;
    const src = srcOf(f);
    const name = items[i];
    const v = el.value;
    const oldTok = v.slice(start, end);
    const qty = src.norm ? (oldTok.match(MATERIAL_QTY)?.[0] || '') : ''; // 原本有打數量就保留
    const after = v.slice(end);
    const insert = name + qty + (src.appendSep !== false && after.trim() === '' ? '、' : '');
    el.value = v.slice(0, start) + insert + after;
    const caret = start + name.length + (qty ? 0 : insert.length - name.length);
    el.focus();
    el.setSelectionRange(caret, caret);
    closeSuggest();
    app.isDirty = true;
    validateRefs();
}
// 離開欄位時，把剛剛打的那個名字也檢查一次（打字中先不標紅）
document.addEventListener('focusout', (e) => {
    if (!e.target.closest || !e.target.closest('#editForm')) return;
    const id = (e.target.id || '').replace(/^edit-/, '');
    const f = (TABLE_CONFIGS[app.currentTable]?.fields || []).find(x => x.id === id && x.suggest);
    if (f) setTimeout(() => showSuggestWarn(f), 0);
});
document.addEventListener('input', (e) => {
    if (!e.target.closest || !e.target.closest('#editForm')) return;
    const id = (e.target.id || '').replace(/^edit-/, '');
    const f = (TABLE_CONFIGS[app.currentTable]?.fields || []).find(x => x.id === id && x.suggest);
    if (f) openSuggest(e.target, f); else closeSuggest();
});
document.addEventListener('keydown', (e) => {
    if (!sugState) return;
    if (e.isComposing || e.keyCode === 229) return; // 注音/拼音選字中的 Enter 不要搶
    const box = document.getElementById('suggestBox');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        sugState.index = (sugState.index + (e.key === 'ArrowDown' ? 1 : -1) + sugState.items.length) % sugState.items.length;
        box.querySelectorAll('.sug-item').forEach((d, i) => d.classList.toggle('active', i === sugState.index));
    } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault(); e.stopImmediatePropagation();
        pickSuggest(sugState.index);
    } else if (e.key === 'Escape') {
        e.preventDefault(); e.stopImmediatePropagation();
        closeSuggest();
    }
}, true);
document.addEventListener('mousedown', (e) => {
    // 點提示裡的名字時不讓輸入框失焦，不然提示會先重畫，點擊就落空
    if (e.target.closest && e.target.closest('.dup-jump, .sug-jump')) e.preventDefault();
    const item = e.target.closest && e.target.closest('#suggestBox .sug-item');
    if (item) { e.preventDefault(); pickSuggest(Number(item.dataset.i)); return; }
    if (!(e.target.closest && e.target.closest('#suggestBox'))) closeSuggest();
});
// 視窗捲動時，建議清單跟著欄位移動
document.addEventListener('scroll', (e) => {
    if (!sugState || e.target === document.getElementById('suggestBox')) return;
    const box = document.getElementById('suggestBox');
    const r = sugState.el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return closeSuggest();
    box.style.left = Math.round(r.left) + 'px';
    box.style.top = Math.round(r.bottom + 2) + 'px';
}, true);

// ---------- 選好怪物，自動帶入等級 ----------
// admin-config 的 autoLevel: { mapField, monsterField } 。分區出沒怪物優先用同地圖「地圖出沒怪物」的等級，
// 找不到才用怪物圖鑑的等級。只填空白欄位，或之前自動帶入、還沒手動改過的欄位。
export let spawnLvCache = null; // Map('地圖｜怪物' -> [min,max])
export async function loadSpawnLv() {
    if (spawnLvCache) return spawnLvCache;
    const rows = await fetchAllRows('monster_spawns', 'id,map_name,monster_name,level_min,level_max');
    spawnLvCache = new Map(rows.map(r => [String(r.map_name ?? '').trim() + '｜' + String(r.monster_name ?? '').trim(), [r.level_min, r.level_max]]));
    return spawnLvCache;
}
async function autoFillLevel() {
    const al = TABLE_CONFIGS[app.currentTable]?.autoLevel;
    if (!al || !refCache) return;
    const mapName = (document.getElementById('edit-' + al.mapField)?.value || '').trim();
    const mon = (document.getElementById('edit-' + al.monsterField)?.value || '').trim();
    const minEl = document.getElementById('edit-level_min'), maxEl = document.getElementById('edit-level_max');
    if (!mon || !minEl || !maxEl) return;
    let lv = null, from = '';
    if (al.fromSpawns) {
        try { await loadSpawnLv(); } catch (e) { console.warn(e); }
        const hit = spawnLvCache && spawnLvCache.get(mapName + '｜' + mon);
        if (hit && hit[0] != null) { lv = hit; from = `「地圖出沒怪物」${mapName} 的等級`; }
    }
    if (!lv) {
        const m = refCache.monsterLv.get(mon);
        if (m && m[0] != null) { lv = m; from = '怪物圖鑑的等級'; }
    }
    if (!lv) return;
    const canFill = (el) => el.value === '' || el.dataset.auto === '1';
    if (!canFill(minEl) && !canFill(maxEl)) return;
    if (canFill(minEl)) { minEl.value = lv[0]; minEl.dataset.auto = '1'; }
    if (canFill(maxEl)) { maxEl.value = lv[1] ?? lv[0]; maxEl.dataset.auto = '1'; }
    app.isDirty = true;
    let tip = document.getElementById('autolv-tip');
    if (!tip) { tip = document.createElement('small'); tip.id = 'autolv-tip'; tip.className = 'ref-warn ok'; maxEl.parentElement.appendChild(tip); }
    tip.textContent = `✓ 已自動帶入${from}（可以自己改）`;
}
document.addEventListener('input', (e) => {
    const al = TABLE_CONFIGS[app.currentTable]?.autoLevel;
    if (!al || !e.target.closest || !e.target.closest('#editForm')) return;
    const id = (e.target.id || '').replace(/^edit-/, '');
    if (id === 'level_min' || id === 'level_max') { delete e.target.dataset.auto; return; } // 手動改過就不再自動蓋掉
    if (id === al.monsterField || id === al.mapField) autoFillLevel();
});

// 存檔後，清單來源的表有變就重抓。
// 有給 updates（剛存的那一筆、沒改名）：已經抓好的清單只把新名稱加進去，不用整份重抓，下一次開表單不用等
const MATERIAL_NAME_COL = { items: 'items', garbage: 'name', works: 'name', weapons: 'item', equipment: 'item', accessories: 'item', medicine: 'item' };
export function invalidateCachesFor(tableName, updates = null) {
    app.findCache.delete(tableName);
    Object.keys(relationOptions).forEach(key => {
        const [page, fid] = key.split('.');
        const r = (TABLE_CONFIGS[page]?.fields || []).find(f => f.id === fid)?.relation;
        if (r && (TABLE_CONFIGS[r.targetTable]?.tableName || r.targetTable) === tableName) delete relationOptions[key];
    });
    const u = updates && typeof updates === 'object' ? updates : null;
    const val = (k) => tt(u?.[k]);

    // 地圖／怪物／分區名稱
    if (['detailed_map', 'monsters', 'map_polygon_zones'].includes(tableName)) {
        if (u && refCache) {
            if (tableName === 'monsters' && val('name')) { refCache.monsters.add(val('name')); refCache.monsterLv.set(val('name'), [u.level_min, u.level_max]); }
            else if (tableName === 'detailed_map' && val('mapid')) refCache.mapInfo.set(val('mapid'), { ...(refCache.mapInfo.get(val('mapid')) || {}), mapid: val('mapid'), game_max_x: u.game_max_x, game_max_y: u.game_max_y });
            else if (tableName === 'map_polygon_zones' && val('map_name') && val('zone_name')) {
                if (!refCache.zonesByMap.has(val('map_name'))) refCache.zonesByMap.set(val('map_name'), new Set());
                refCache.zonesByMap.get(val('map_name')).add(val('zone_name'));
            } else refCache = null;
        } else refCache = null;
    }
    if (tableName === 'monster_spawns') {
        if (u && spawnLvCache && val('map_name') && val('monster_name')) spawnLvCache.set(val('map_name') + '｜' + val('monster_name'), [u.level_min, u.level_max]);
        else spawnLvCache = null;
    }
    if (tableName === 'map_zone_drops') app.zoneDropCache = null;

    // 打字建議清單
    Object.entries(SUGGEST_SOURCES).forEach(([k, s]) => {
        const fromCols = (s.from || []).filter(([t]) => t === tableName).map(([, c]) => c);
        const isDep = (s.deps || []).includes(tableName);
        if (!fromCols.length && !isDep) return;
        if (!suggestCache[k]) return; // 還沒抓過，之後要用時自然會抓新的
        if (!u) { delete suggestCache[k]; return; }
        const add = new Set();
        fromCols.forEach(c => { if (val(c)) add.add(val(c)); });
        if (k === 'material' && isDep) {
            const strict = SUGGEST_STRICT.material;
            const nameCol = MATERIAL_NAME_COL[tableName];
            if (nameCol && val(nameCol)) { add.add(val(nameCol)); if (strict) strict.add(val(nameCol)); }
            const cols = tableName === 'items' ? ['materials'] : Array.from({ length: MATERIAL_COLS[tableName] || 0 }, (_, i) => 'material' + (i + 1));
            cols.forEach(c => String(u[c] ?? '').split(/[、,，\n.．]/).forEach(p => { const v = p.replace(MATERIAL_QTY, '').trim(); if (v && !/^\d+$/.test(v)) add.add(v); }));
        } else if (k === 'rune' && isDep) {
            ['item', 'material1', 'material2', 'material3', 'material4', 'material5'].forEach(c => { if (val(c)) add.add(val(c)); });
        } else if (isDep && !fromCols.length) { delete suggestCache[k]; return; }
        const have = new Set(suggestCache[k]);
        const fresh = [...add].filter(v => !have.has(v));
        if (fresh.length) suggestCache[k] = suggestCache[k].concat(fresh).sort(sortZh);
    });
}

// 背景先抓好表單要用的清單（失敗也不吵，真的開表單時會再抓一次）
export function preloadFormLists() {
    ensureRefs();
    ensureSuggest();
}
