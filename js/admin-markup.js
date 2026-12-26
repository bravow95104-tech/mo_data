// ==========================================
// 後台特殊標記 ^&…&^：按鈕、挑選清單、預覽
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { parseMark, LINK_KINDS } from './markup.js'
import { supabase, app, escHtml, sortZh, fetchAllRows } from './admin-core.js'
import { closeSuggest } from './admin-suggest.js'

// ---------- 特殊標記 ^&…&^：按鈕、寫法說明、網站預覽（解析規則和網站共用 js/markup.js） ----------
// 欄位的 markup：這一欄「沒寫種類」時的效果
const MARKUP_DEFAULT = { modelbox: '彈窗', color: '色', highlight: '亮', system: '系統', link: '亮' };
const MARKUP_EFFECT_LABEL = { '彈窗': '點了打開「詳細效果」視窗', '色': '變色', '亮': '亮度提示', '系統': '連到遊戲系統' };
const mkDefault = (f) => MARKUP_DEFAULT[f.markup] || '亮';
// 數量開頭的道具（99個茯苓）連結時，預設目標拿掉數量
const guessMarkTarget = (t) => String(t || '').trim().replace(/^\d+\s*[個條束張顆隻份把瓶塊枚件組片根支粒包袋本兩斤株朵]?\s*/, '');

function markupHelpHtml(f) {
    const ex = (code, desc) => `<tr><td><code>${escHtml(code)}</code></td><td>${desc}</td></tr>`;
    const kinds = Object.keys(LINK_KINDS).join('、');
    return `<details class="mk-help"><summary>標記寫法說明</summary>
            <p>先選取文字再按上面的按鈕，或照下表直接打。這一欄<b>沒寫種類</b>時：<b>${MARKUP_EFFECT_LABEL[mkDefault(f)]}</b>。</p>
            <table>
                ${ex('^&99個茯苓&^', '沒寫種類：照這一欄的預設效果')}
                ${ex('^&99個茯苓|亮&^', '亮度提示（橘色底）')}
                ${ex('^&天外|色&^', '只變色')}
                ${f.markup === 'modelbox' ? ex('^&備戰效果|彈窗&^', '點了打開這一筆的「詳細效果」視窗（只有武器、防具、飾品清單能用）') : ''}
                ${ex('^&七寶琉璃塔|系統&^', '連到遊戲系統那一篇')}
                ${ex('^&茯苓|道具&^', '連到道具頁的「茯苓」')}
                ${ex('^&99個茯苓|道具:茯苓&^', '顯示「99個茯苓」，連到「茯苓」')}
                ${ex('^&王大夫|NPC&^', '連到地圖上的 NPC（打開那張地圖並標出位置）')}
                ${ex('^&仙鶴|NPC:仙鶴@崑崙山&^', '同名 NPC 指定哪張地圖（從「連結到…」選就會自動寫好）')}
                ${ex('^&世界掉寶|頁:map/world-drops.html&^', '連到網站上任一個頁面')}
                ${ex('^&官方公告|https://…&^', '連到外部網址（開新分頁）')}
            </table>
            <p>可以連結的種類：${escHtml(kinds)}。種類打錯或找不到那一筆，網站上只會變成亮度提示，下面的預覽會用紅字提醒。</p>
        </details>`;
}
export function markupBarHtml(f) {
    const kindOpts = Object.keys(LINK_KINDS).map(k => `<option value="${escHtml(k)}">${escHtml(k)}</option>`).join('');
    return `<div class="mk-bar">
            <button type="button" class="btn mk-btn" onclick="applyMarkup('${f.id}', '亮')" title="選取的文字變成亮度提示">✨ 亮度</button>
            ${f.markup === 'modelbox' ? `<button type="button" class="btn mk-btn" onclick="applyMarkup('${f.id}', '彈窗')" title="點了打開這一筆的「詳細效果」視窗">🗔 彈窗</button>` : ''}
            <select class="mk-kind" onchange="applyMarkupLink('${f.id}', this)" title="選取的文字變成連結">
                <option value="">🔗 連結到…</option>${kindOpts}<option value="頁">網站上的頁面…</option><option value="網址">外部網址…</option>
            </select>
            ${markupHelpHtml(f)}
        </div>`;
}
function wrapMarkup(id, spec, range) {
    const el = document.getElementById('edit-' + id);
    if (!el) return;
    const s = range ? range[0] : (el.selectionStart ?? el.value.length), e = range ? range[1] : (el.selectionEnd ?? s);
    const sel = el.value.slice(s, e);
    const tail = spec ? '|' + spec : '';
    el.value = el.value.slice(0, s) + '^&' + sel + tail + '&^' + el.value.slice(e);
    const caret = sel ? s + 2 + sel.length + tail.length + 2 : s + 2; // 沒選字就把游標放在 ^& 後面，直接打字
    el.focus(); el.setSelectionRange(caret, caret);
    app.isDirty = true;
    updateMarkupPreviews();
}
window.applyMarkup = (id, kind) => wrapMarkup(id, kind);
window.applyMarkupLink = (id, select) => {
    const kind = select.value;
    select.value = '';
    if (!kind) return;
    const el = document.getElementById('edit-' + id);
    const sel = el ? el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0).trim() : '';
    if (kind === '網址') {
        const url = (prompt('外部網址（https:// 開頭）', 'https://') || '').trim();
        if (!/^https?:\/\/./i.test(url)) return;
        return wrapMarkup(id, url);
    }
    if (kind === '頁') {
        const path = (prompt('網站上的頁面路徑，例如 map/world-drops.html', '') || '').trim().replace(/^\/?(mo_data\/)?/, '');
        if (!path) return;
        return wrapMarkup(id, '頁:' + path);
    }
    const range = el ? [el.selectionStart ?? 0, el.selectionEnd ?? 0] : null;
    // 等這次點擊處理完再開：下拉選單是在 mousedown 時觸發 change，同一個 mousedown 會傳到 document，
    // 馬上開的話會被「點外面就關」關掉（第一次開之前還沒有那個監聽，所以只有第二次以後會壞）
    setTimeout(() => openMarkPicker(id, kind, sel, select.closest('.ss-wrap') || select, range), 0);
};

// 「連到哪一筆」選單：打字篩選那一種的名稱，點一下或 Enter 就套用
// NPC 會列出所在地圖；同名 NPC 在好幾張地圖時，選哪一張就寫成「NPC:名稱@地圖」
const mkNameCache = {};
function loadMarkNames(kind) {
    if (mkNameCache[kind]) return mkNameCache[kind];
    const def = LINK_KINDS[kind];
    let job;
    if (kind === 'NPC') {
        job = fetchAllRows('map_npcs', 'id,npc_name,map_name,visible').then(rows => {
            const seen = new Set(), list = [];
            rows.forEach(r => {
                const name = String(r.npc_name ?? '').trim(), map = String(r.map_name ?? '').trim();
                if (!name || seen.has(name + '@' + map)) return;
                seen.add(name + '@' + map);
                list.push({ name, map, hidden: r.visible === '隱藏' });
            });
            const count = {};
            list.forEach(n => { count[n.name] = (count[n.name] || 0) + 1; });
            return list.map(n => ({ name: n.name, target: count[n.name] > 1 ? `${n.name}@${n.map}` : n.name,
                sub: n.map + (n.hidden ? '（網站隱藏）' : '') + (count[n.name] > 1 ? '・同名' : '') }))
                .sort((a, b) => sortZh(a.name, b.name) || sortZh(a.sub, b.sub));
        });
    } else if (def && def.table && def.col) {
        job = fetchAllRows(def.table, 'id,' + def.col)
            .catch(() => supabase.from(def.table).select(def.col).limit(5000).then(({ data }) => data || []))
            .then(rows => [...new Set(rows.map(r => String(r[def.col] ?? '').trim()).filter(Boolean))].sort(sortZh).map(n => ({ name: n, target: n, sub: '' })));
    } else job = Promise.resolve([]);
    mkNameCache[kind] = job.catch(e => { delete mkNameCache[kind]; console.warn('連結名稱載入失敗', kind, e); return []; });
    return mkNameCache[kind];
}
let mkPickState = null;
function closeMarkPicker() {
    const box = document.getElementById('mkPick');
    if (box) box.style.display = 'none';
    mkPickState = null;
}
async function openMarkPicker(id, kind, sel, anchor, range) {
    closeSuggest();
    let box = document.getElementById('mkPick');
    if (!box) {
        box = document.createElement('div');
        box.id = 'mkPick';
        box.innerHTML = `<div class="mkp-head"></div><input class="mkp-input" type="text" autocomplete="off" spellcheck="false"><div class="mkp-list"></div>
                <div class="mkp-foot">↑↓ 選、Enter 確定、Esc 取消。清單沒有的名稱也可以照打，按 Enter。</div>`;
        document.body.appendChild(box);
        const input = box.querySelector('.mkp-input');
        input.addEventListener('input', () => renderMarkPicker());
        input.addEventListener('keydown', (e) => {
            if (!mkPickState) return;
            const n = mkPickState.shown.length;
            if (e.key === 'ArrowDown' && n) { e.preventDefault(); mkPickState.index = (mkPickState.index + 1) % n; paintMarkPicker(); }
            else if (e.key === 'ArrowUp' && n) { e.preventDefault(); mkPickState.index = (mkPickState.index - 1 + n) % n; paintMarkPicker(); }
            else if (e.key === 'Enter') { e.preventDefault(); pickMark(mkPickState.index >= 0 ? mkPickState.shown[mkPickState.index] : null); }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const el = document.getElementById('edit-' + mkPickState.id); closeMarkPicker(); el && el.focus(); }
        });
        box.querySelector('.mkp-list').addEventListener('mousedown', (e) => {
            const it = e.target.closest('.mkp-item');
            if (!it || !mkPickState) return;
            e.preventDefault();
            pickMark(mkPickState.shown[+it.dataset.i]);
        });
        // 點選單外面就關（點「連結到…」本身不算）
        document.addEventListener('mousedown', (e) => {
            const t = e.target;
            if (!mkPickState || !t || !t.closest || t.closest('#mkPick') || t.closest('.mk-kind')) return;
            closeMarkPicker();
        });
    }
    mkPickState = { id, kind, sel, range, items: [], shown: [], index: -1, loading: true };
    box.querySelector('.mkp-head').textContent = `🔗 連到哪一筆「${kind}」？` + (sel ? `（顯示文字：${sel}）` : '');
    const input = box.querySelector('.mkp-input');
    input.value = guessMarkTarget(sel) || sel;
    box.style.display = 'block';
    const r = anchor.getBoundingClientRect();
    box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - box.offsetWidth - 8)) + 'px';
    box.style.top = Math.max(8, Math.min(r.bottom + 4, window.innerHeight - 400)) + 'px';
    input.focus(); input.select();
    paintMarkPicker();
    const items = await loadMarkNames(kind);
    if (!mkPickState || mkPickState.kind !== kind || mkPickState.id !== id) return;
    mkPickState.items = items;
    mkPickState.loading = false;
    renderMarkPicker();
}
function renderMarkPicker() {
    const box = document.getElementById('mkPick');
    if (!box || !mkPickState) return;
    const kw = box.querySelector('.mkp-input').value.trim().toLowerCase();
    const exact = [], starts = [], contains = [];
    for (const it of mkPickState.items) {
        const l = it.name.toLowerCase();
        if (!kw) { starts.push(it); continue; }
        // 選的字多了或少了幾個字也找得到（例：選到「騎將軍」也會列出「標騎將軍」）
        if (l === kw) exact.push(it); else if (l.startsWith(kw)) starts.push(it); else if (l.includes(kw) || kw.includes(l)) contains.push(it);
    }
    mkPickState.shown = exact.concat(starts, contains).slice(0, 50);
    mkPickState.index = mkPickState.shown.length ? 0 : -1;
    paintMarkPicker();
}
function paintMarkPicker() {
    const box = document.getElementById('mkPick');
    const st = mkPickState;
    if (!box || !st) return;
    const list = box.querySelector('.mkp-list');
    if (st.loading) { list.innerHTML = '<div class="mkp-empty">名稱載入中…</div>'; return; }
    list.innerHTML = st.shown.length
        ? st.shown.map((it, i) => `<div class="mkp-item${i === st.index ? ' active' : ''}" data-i="${i}"><span>${escHtml(it.name)}</span>${it.sub ? `<span class="mkp-sub">${escHtml(it.sub)}</span>` : ''}</div>`).join('')
        : `<div class="mkp-empty">清單裡找不到，按 Enter 就照打的名稱連結</div>`;
    list.querySelector('.mkp-item.active')?.scrollIntoView({ block: 'nearest' });
}
function pickMark(item) {
    const st = mkPickState;
    if (!st) return;
    const typed = document.querySelector('#mkPick .mkp-input').value.trim();
    const t = item ? item.target : typed;
    closeMarkPicker();
    wrapMarkup(st.id, t && t !== st.sel ? `${st.kind}:${t}` : st.kind, st.range);
}

// 預覽：和網站一樣的效果；連結會查一下那一筆存不存在
const mkExistCache = new Map();
function markExists(kind, target) {
    const def = LINK_KINDS[kind];
    if (!def || !def.table || !def.col || !target) return Promise.resolve(null);
    const key = kind + '|' + target;
    if (!mkExistCache.has(key)) {
        let q = supabase.from(def.table).select(def.col);
        if (kind === 'NPC') {
            const at = target.lastIndexOf('@');
            q = at > 0 ? q.eq('npc_name', target.slice(0, at).trim()).eq('map_name', target.slice(at + 1).trim()) : q.eq('npc_name', target);
        } else q = q.eq(def.col, target);
        mkExistCache.set(key, q.limit(1)
            .then(({ data, error }) => (error ? null : (data || []).length > 0)));
    }
    return mkExistCache.get(key);
}
function markPreviewHtml(raw, def) {
    const re = /\^&([\s\S]*?)&\^/g;
    let out = '', last = 0, m;
    while ((m = re.exec(raw))) {
        out += escHtml(raw.slice(last, m.index));
        last = re.lastIndex;
        const p = parseMark(m[1], def);
        const t = escHtml(p.text);
        if (p.unknown) out += `<span class="mk-p mk-p-hl">${t}</span><span class="mk-warn">（「${escHtml(p.unknown)}」不是可用的種類，網站上只會是亮度提示）</span>`;
        else if (p.kind === '亮') out += `<span class="mk-p mk-p-hl">${t}</span>`;
        else if (p.kind === '色') out += `<span class="mk-p mk-p-color">${t}</span>`;
        else if (p.kind === '彈窗') out += `<span class="mk-p mk-p-modal" title="點了打開「詳細效果」">${t}</span>`;
        else {
            const to = p.kind === '網址' ? p.url : p.kind + (p.target && p.target !== p.text ? '：' + p.target : '');
            out += `<a class="mk-p mk-p-link" href="${escHtml(p.url)}" target="_blank" rel="noopener">${t}</a><span class="mk-tag">→ ${escHtml(to)}</span>`
                + (LINK_KINDS[p.kind] ? `<span class="mk-check" data-kind="${escHtml(p.kind)}" data-target="${escHtml(p.target)}"></span>` : '');
        }
    }
    return (out + escHtml(raw.slice(last))).replace(/\n/g, '<br>');
}
export function updateMarkupPreviews() {
    (TABLE_CONFIGS[app.currentTable]?.fields || []).filter(f => f.markup).forEach(f => {
        const el = document.getElementById('edit-' + f.id), box = document.getElementById('mkprev-' + f.id);
        if (!el || !box) return;
        const has = el.value.includes('^&');
        box.innerHTML = has ? `<span class="mk-label">網站預覽：</span>${markPreviewHtml(el.value, mkDefault(f))}` : '';
        box.style.display = has ? 'block' : 'none';
        box.querySelectorAll('.mk-check').forEach(c => {
            markExists(c.dataset.kind, c.dataset.target).then(ok => {
                if (!c.isConnected || ok === null) return;
                c.textContent = ok ? ' ✓' : ` ⚠ 找不到這一筆${c.dataset.kind}「${c.dataset.target}」`;
                c.className = 'mk-check ' + (ok ? 'is-ok' : 'is-missing');
            });
        });
    });
}
document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('#editForm')) updateMarkupPreviews(); });
