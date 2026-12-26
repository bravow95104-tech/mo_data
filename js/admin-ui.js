// ==========================================
// 後台介面小元件：小提示、載入中、可搜尋下拉、開視窗鎖捲動
// ==========================================

// 🔒 編輯視窗（含技能管理視窗）打開時，在 body 加 modal-open 鎖住底下頁面的捲動
(function lockScrollWhenModalOpen() {
    const isOpen = () => ['editModal', 'skillManagerModal'].some(id => {
        const el = document.getElementById(id);
        return el && el.style.display && el.style.display !== 'none';
    });
    const sync = () => document.body.classList.toggle('modal-open', isOpen());
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['style'], subtree: true, childList: true });
    sync();
})();

// 🔎 選項多的下拉選單（例如前置技能、對應技能、篩選地圖）改成「邊打字邊搜尋」，原本的 select 還在，只是藏起來
(function searchableSelects() {
    const MIN_OPTIONS = 12;
    const SKIP = new Set(['bulkField']);
    const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    const idxDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
    let box = null, cur = null, items = [], active = -1;
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const textOf = (sel) => { const o = sel.options[sel.selectedIndex]; return o ? o.text : ''; };
    const getBox = () => {
        if (!box) {
            box = document.createElement('div');
            box.id = 'ssBox';
            box.addEventListener('mousedown', (e) => e.preventDefault());
            document.body.appendChild(box);
        }
        return box;
    };
    const place = () => {
        if (!cur || !box) return;
        const r = cur.input.getBoundingClientRect();
        if (!r.width) return close();
        const below = window.innerHeight - r.bottom;
        box.style.left = r.left + 'px';
        box.style.width = Math.max(r.width, 200) + 'px';
        if (below < 220 && r.top > below) { box.style.top = ''; box.style.bottom = (window.innerHeight - r.top + 2) + 'px'; }
        else { box.style.bottom = ''; box.style.top = (r.bottom + 2) + 'px'; }
    };
    const close = () => { if (box) box.style.display = 'none'; cur = null; items = []; active = -1; };
    const render = (q) => {
        const sel = cur.sel;
        const kw = q.trim().toLowerCase();
        items = Array.from(sel.options).filter(o => !o.disabled && (!kw || o.text.toLowerCase().includes(kw) || String(o.value).toLowerCase().includes(kw)));
        const b = getBox();
        const hi = (t) => { const e = esc(t); if (!kw) return e; const i = t.toLowerCase().indexOf(kw); return i < 0 ? e : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + kw.length)) + '</mark>' + esc(t.slice(i + kw.length)); };
        b.innerHTML = items.length
            ? items.map((o, i) => `<div class="ss-item${o.selected ? ' sel' : ''}" data-i="${i}">${hi(o.text || '（空白）')}</div>`).join('')
            : '<div class="ss-empty">找不到符合的選項</div>';
        active = items.findIndex(o => o.selected);
        if (kw && items.length) active = 0;
        mark();
        b.style.display = 'block';
        place();
    };
    const mark = () => {
        if (!box) return;
        box.querySelectorAll('.ss-item').forEach((el, i) => el.classList.toggle('active', i === active));
        const a = box.querySelector('.ss-item.active');
        if (a) a.scrollIntoView({ block: 'nearest' });
    };
    const pick = (o) => {
        const { sel, input } = cur;
        const changed = sel.value !== o.value;
        desc.set.call(sel, o.value);
        input.value = o.text;
        close();
        if (changed) { sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); }
    };
    const enhance = (sel) => {
        if (sel.dataset.ss || SKIP.has(sel.id) || sel.multiple || sel.options.length < MIN_OPTIONS) return;
        sel.dataset.ss = '1';
        const wrap = document.createElement('span');
        wrap.className = 'ss-wrap';
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'ss-input';
        input.autocomplete = 'off';
        input.placeholder = '打字搜尋…';
        if (sel.getAttribute('style')) input.setAttribute('style', sel.getAttribute('style'));
        if (sel.id) input.id = sel.id + '__search';
        sel.parentNode.insertBefore(wrap, sel);
        wrap.appendChild(input);
        wrap.appendChild(sel);
        sel.classList.add('ss-hidden');
        sel.tabIndex = -1;
        const sync = () => { if (!cur || cur.sel !== sel) input.value = textOf(sel); };
        // 程式改 value / selectedIndex 時，也同步顯示的文字
        Object.defineProperty(sel, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); sync(); } });
        Object.defineProperty(sel, 'selectedIndex', { configurable: true, get() { return idxDesc.get.call(this); }, set(v) { idxDesc.set.call(this, v); sync(); } });
        new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['selected'] });
        sel.addEventListener('change', sync);
        // 必填的選單被藏起來時，改在搜尋框上提醒
        sel.addEventListener('invalid', () => { input.setCustomValidity('請從清單選一個'); input.reportValidity(); setTimeout(() => input.setCustomValidity(''), 0); });
        const label = sel.id && document.querySelector(`label[for="${CSS.escape(sel.id)}"]`);
        if (label) label.htmlFor = input.id;
        input.addEventListener('focus', () => { cur = { sel, input }; input.select(); render(''); });
        input.addEventListener('click', () => { if (!cur || cur.sel !== sel || !box || box.style.display === 'none') { cur = { sel, input }; input.select(); render(''); } });
        input.addEventListener('input', () => { cur = { sel, input }; render(input.value); });
        input.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement !== input) { if (cur && cur.sel === sel) close(); input.value = textOf(sel); } }, 0); });
        input.addEventListener('keydown', (e) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (!cur || cur.sel !== sel || !box || box.style.display === 'none') {
                if (e.key === 'ArrowDown') { cur = { sel, input }; render(''); e.preventDefault(); }
                return;
            }
            if (e.key === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); mark(); e.preventDefault(); }
            else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); mark(); e.preventDefault(); }
            else if (e.key === 'Enter') { e.preventDefault(); if (items[active]) pick(items[active]); }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); input.value = textOf(sel); }
            else if (e.key === 'Tab') { if (items[active] && input.value.trim() && input.value !== textOf(sel)) pick(items[active]); }
        });
        sync();
    };
    document.addEventListener('mousedown', (e) => {
        if (!box || box.style.display === 'none') return;
        const it = e.target.closest && e.target.closest('#ssBox .ss-item');
        if (it && cur) { const o = items[+it.dataset.i]; if (o) pick(o); }
    });
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    const scan = (root) => {
        if (root.nodeType !== 1) return;
        if (root.tagName === 'SELECT') enhance(root);
        else root.querySelectorAll && root.querySelectorAll('select').forEach(enhance);
    };
    let pending = new Set(), timer = null;
    new MutationObserver((muts) => {
        muts.forEach(m => {
            if (m.type === 'childList') {
                m.addedNodes.forEach(n => pending.add(n));
                if (m.target.tagName === 'SELECT') pending.add(m.target);
                else if (m.target.closest && m.target.closest('select')) pending.add(m.target.closest('select'));
            }
        });
        if (!timer) timer = setTimeout(() => { timer = null; const list = pending; pending = new Set(); list.forEach(n => n.isConnected && scan(n)); }, 0);
    }).observe(document.body, { childList: true, subtree: true });
    scan(document.body);
})();
window.showToast = (msg) => showToast(msg);
let busyCount = 0;
export function busyAfter(ms, msg) {
    let shown = false, ended = false;
    const timer = setTimeout(() => {
        if (ended) return;
        shown = true; busyCount++;
        document.getElementById('adminBusyText').textContent = msg;
        document.getElementById('adminBusy').classList.add('show');
        document.body.style.cursor = 'progress';
    }, ms);
    return () => {
        if (ended) return;
        ended = true; clearTimeout(timer);
        if (shown && --busyCount <= 0) { busyCount = 0; document.getElementById('adminBusy').classList.remove('show'); document.body.style.cursor = ''; }
    };
}

// ---------- 小提示（取代成功時的 alert） ----------
export function showToast(msg) {
    const box = document.getElementById('adminToast');
    if (!box) return;
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    box.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
}
