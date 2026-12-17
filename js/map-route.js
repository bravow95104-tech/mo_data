// 地圖路線查詢：用傳點資料（map_portals）找出「從 A 到 B」最少要經過哪些地圖
// 只用到 map.html 裡的 <div id="map-route"></div>，開地圖沿用 map.js 的 window.openMapDetail
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').replace(/\s+/g, '').trim();

// 主城之間有馬車可以直接互傳（傳點資料裡沒有，這裡另外加）
const CARRIAGE_TOWNS = ['京城', '川都', '郡業', '梁山', '昌碇'];
// NPC 傳送（單向）：[從, 到, NPC 名稱]
const NPC_LINKS = [
  ['川都', '雲海村', '雲姬'],
];

const box = document.getElementById('map-route');
const st = {
  ready: null,
  names: [],           // 所有地圖名稱（地圖清單＋傳點裡出現的）
  out: new Map(),      // 地圖 → Set(可以傳到的地圖)
  inCount: new Map(),  // 地圖 → 有幾張地圖能傳進來
  back: new Map(),     // 地圖 → Set(有傳點通到這裡的地圖)，資料只記單邊時備用
  route: [],
};

// ---------- 資料 ----------
async function loadGraph() {
  const [pRes, mRes] = await Promise.all([
    supabase.from('map_portals').select('map_name, to_map').neq('visible', '隱藏').range(0, 4999),
    supabase.from('detailed_map').select('mapid').range(0, 4999),
  ]);
  if (pRes.error) throw pRes.error;
  const names = new Set();
  (mRes.data || []).forEach((m) => { const n = (m.mapid || '').trim(); if (n) names.add(n); });
  (pRes.data || []).forEach((p) => {
    const a = (p.map_name || '').trim(), b = (p.to_map || '').trim();
    if (!a || !b || a === b) return;
    names.add(a); names.add(b);
    if (!st.out.has(a)) st.out.set(a, new Set());
    if (!st.out.get(a).has(b)) {
      st.out.get(a).add(b);
      st.inCount.set(b, (st.inCount.get(b) || 0) + 1);
      if (!st.back.has(b)) st.back.set(b, new Set());
      st.back.get(b).add(a);
    }
  });
  CARRIAGE_TOWNS.forEach((a) => CARRIAGE_TOWNS.forEach((b) => {
    if (a === b) return;
    names.add(a);
    if (!st.out.has(a)) st.out.set(a, new Set());
    st.out.get(a).add(b);
    st.inCount.set(b, (st.inCount.get(b) || 0) + 1);
    if (!st.back.has(b)) st.back.set(b, new Set());
    st.back.get(b).add(a);
  }));
  NPC_LINKS.forEach(([a, b]) => {
    names.add(a); names.add(b);
    if (!st.out.has(a)) st.out.set(a, new Set());
    st.out.get(a).add(b);
    st.inCount.set(b, (st.inCount.get(b) || 0) + 1);
    if (!st.back.has(b)) st.back.set(b, new Set());
    st.back.get(b).add(a);
  });
  st.names = [...names].sort((x, y) => x.localeCompare(y, 'zh-Hant'));
  const dl = document.getElementById('map-route-names');
  if (dl) dl.innerHTML = st.names.map((n) => `<option value="${esc(n)}"></option>`).join('');
}

// 最少傳送次數（廣度優先）；loose = 也走「只有對面有傳點」的路段
function neighbors(cur, loose) {
  const set = new Set(st.out.get(cur) || []);
  if (loose) (st.back.get(cur) || []).forEach((n) => set.add(n));
  return set;
}
const isCarriage = (a, b) => a !== b && CARRIAGE_TOWNS.includes(a) && CARRIAGE_TOWNS.includes(b);
const hasEdge = (a, b) => !!(st.out.get(a) && st.out.get(a).has(b));
function findRoute(from, to, loose = false) {
  if (from === to) return [from];
  const prev = new Map([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    for (const nx of neighbors(cur, loose)) {
      if (prev.has(nx)) continue;
      prev.set(nx, cur);
      if (nx === to) {
        const path = [to];
        let p = cur;
        while (p !== null) { path.unshift(p); p = prev.get(p); }
        return path;
      }
      queue.push(nx);
    }
  }
  return null;
}

// 輸入的名稱對到哪張地圖：完全相同 → 去空白相同 → 唯一一張包含這幾個字
function resolve(input) {
  const raw = (input || '').trim();
  if (!raw) return { error: 'empty' };
  if (st.names.includes(raw)) return { name: raw };
  const k = norm(raw);
  const same = st.names.filter((n) => norm(n) === k);
  if (same.length === 1) return { name: same[0] };
  const part = st.names.filter((n) => norm(n).includes(k));
  if (part.length === 1) return { name: part[0] };
  if (part.length > 1) return { error: 'many', list: part.slice(0, 12), more: part.length > 12 };
  return { error: 'none' };
}

// ---------- 畫面 ----------
function renderBox() {
  box.innerHTML = `
    <form class="map-route-form" autocomplete="off">
      <span class="map-route-title">路線查詢</span>
      <label class="map-route-field"><span>從</span>
        <input type="text" name="from" list="map-route-names" placeholder="出發地圖，例如 京城" /></label>
      <button type="button" class="map-route-swap" data-act="swap" title="出發和目的地對調" aria-label="出發和目的地對調">⇄</button>
      <label class="map-route-field"><span>到</span>
        <input type="text" name="to" list="map-route-names" placeholder="目的地圖" /></label>
      <button type="submit" class="map-route-go">查詢</button>
      <button type="button" class="map-route-clear" data-act="clear" hidden>清除</button>
      <datalist id="map-route-names"></datalist>
    </form>
    <div class="map-route-result" aria-live="polite"></div>`;
}

const $ = (sel) => box.querySelector(sel);
const canOpen = (n) => (typeof window.hasMapDetail === 'function' ? window.hasMapDetail(n) : true);

function mapBtn(n, i) {
  const ok = canOpen(n);
  return `<button type="button" class="map-route-stop${ok ? '' : ' is-disabled'}" data-map="${esc(n)}" data-i="${i ?? ''}"${ok ? '' : ' disabled title="網站還沒有這張地圖的資料"'}>${esc(n)}</button>`;
}

function showMsg(html, cls = '') {
  const r = $('.map-route-result');
  r.className = 'map-route-result' + (cls ? ' ' + cls : '');
  r.innerHTML = html;
  $('.map-route-clear').hidden = false;
}

function pickHtml(label, field, res, raw) {
  if (res.error === 'empty') return `請輸入${label}。`;
  if (res.error === 'none') return `找不到「${esc(raw)}」這張地圖，請從下拉選單選擇。`;
  return `「${esc(raw)}」符合好幾張地圖，請選一張：<span class="map-route-picks">${res.list.map((n) =>
    `<button type="button" class="map-route-pick" data-field="${field}" data-name="${esc(n)}">${esc(n)}</button>`).join('')}${res.more ? '…' : ''}</span>`;
}

async function search() {
  const fromRaw = $('input[name="from"]').value, toRaw = $('input[name="to"]').value;
  showMsg('查詢中…', 'is-loading');
  try { await st.ready; } catch (e) { showMsg('傳點資料載入失敗，請稍後重新整理頁面。', 'is-error'); return; }
  const a = resolve(fromRaw), b = resolve(toRaw);
  if (a.error || b.error) {
    showMsg([a.error && pickHtml('出發地圖', 'from', a, fromRaw), b.error && pickHtml('目的地圖', 'to', b, toRaw)].filter(Boolean).join('<br>'), 'is-warn');
    return;
  }
  $('input[name="from"]').value = a.name;
  $('input[name="to"]').value = b.name;
  syncUrl(a.name, b.name);

  if (a.name === b.name) { st.route = []; announce(); showMsg('出發和目的地是同一張地圖。', 'is-warn'); return; }
  let path = findRoute(a.name, b.name);
  let loose = false;
  if (!path) { path = findRoute(a.name, b.name, true); loose = !!path; }
  st.route = path || [];
  announce();
  if (!path) {
    const why = !st.out.has(a.name)
      ? `目前還沒有「${esc(a.name)}」的出口資料。`
      : !st.inCount.get(b.name)
        ? `目前還沒有通往「${esc(b.name)}」的傳點資料（可能要找 NPC 傳送）。`
        : '在目前的傳點資料裡找不到可以走到的路線，中間可能要靠 NPC 傳送。';
    showMsg(`找不到從 ${mapBtn(a.name)} 到 ${mapBtn(b.name)} 的路線。${why}`, 'is-warn');
    return;
  }
  const hops = path.length - 1;
  showMsg(`
    <div class="map-route-summary">從 <b>${esc(a.name)}</b> 到 <b>${esc(b.name)}</b>：最少傳送 <b>${hops}</b> 次</div>
    <ol class="map-route-path">${path.map((n, i) => {
      if (i >= hops) return `<li>${mapBtn(n, i)}</li>`;
      const rev = loose && !hasEdge(n, path[i + 1]);
      const npc = NPC_LINKS.find(([a, b]) => a === n && b === path[i + 1]);
      if (npc) return `<li>${mapBtn(n, i)}<span class="map-route-arrow is-carriage" title="在${esc(n)}找 NPC ${esc(npc[2])} 傳送">› 找${esc(npc[2])} ›</span></li>`;
      if (isCarriage(n, path[i + 1])) return `<li>${mapBtn(n, i)}<span class="map-route-arrow is-carriage" title="主城之間可以搭馬車直達">› 搭馬車 ›</span></li>`;
      return `<li>${mapBtn(n, i)}${rev
        ? '<span class="map-route-arrow is-unsure" title="這段只有對面地圖有傳點資料，可能是單向或資料還沒補齊">› ?</span>'
        : '<span class="map-route-arrow" aria-hidden="true">›</span>'}</li>`;
    }).join('')}</ol>
    ${loose ? '<div class="map-route-note">標「?」的路段，資料裡只有從對面走過來的傳點，可能是單向或資料還沒補齊，請以遊戲內為準。</div>' : ''}
    <div class="map-route-tip">點地圖名稱可以打開地圖，地圖裡下一站的出口會標成金色。</div>`, 'is-ok');
  markNext();
}

function syncUrl(from, to) {
  try {
    const u = new URL(window.location.href);
    if (from && to) { u.searchParams.set('from', from); u.searchParams.set('to', to); }
    else { u.searchParams.delete('from'); u.searchParams.delete('to'); }
    history.replaceState(history.state, '', u);
  } catch (e) { /* 忽略 */ }
}

function clearAll() {
  $('input[name="from"]').value = '';
  $('input[name="to"]').value = '';
  const r = $('.map-route-result');
  r.className = 'map-route-result'; r.innerHTML = '';
  $('.map-route-clear').hidden = true;
  st.route = [];
  announce();
  syncUrl('', '');
  markNext();
}

// 通知世界地圖（world-map.js）把路線畫出來
function announce() {
  window.__moRoute = st.route.slice();
  document.dispatchEvent(new CustomEvent('mo:route', { detail: { path: window.__moRoute } }));
}

// ---------- 地圖視窗裡標出「下一站」的出口 ----------
function currentMap() {
  try { return new URL(window.location.href).searchParams.get('map') || ''; } catch (e) { return ''; }
}
function markNext() {
  const i = st.route.indexOf(currentMap());
  const next = i >= 0 && i < st.route.length - 1 ? st.route[i + 1] : '';
  document.querySelectorAll('.map-exit-btn').forEach((b) => {
    const on = !!next && b.dataset.to === next;
    if (b.classList.contains('is-route-next') !== on) b.classList.toggle('is-route-next', on);
  });
  document.querySelectorAll('.map-mk--portal').forEach((m) => {
    const on = !!next && m.getAttribute('aria-label') === `往 ${next}`;
    if (m.classList.contains('is-route-next') !== on) m.classList.toggle('is-route-next', on);
  });
}
let raf = 0;
new MutationObserver(() => {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; markNext(); });
}).observe(document.body, { childList: true, subtree: true });

// ---------- 啟動 ----------
if (box) {
  renderBox();
  st.ready = loadGraph();
  st.ready.catch((e) => console.error('載入傳點資料錯誤:', e));

  box.addEventListener('submit', (e) => { e.preventDefault(); search(); });
  box.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act && act.dataset.act === 'swap') {
      const f = $('input[name="from"]'), t = $('input[name="to"]');
      [f.value, t.value] = [t.value, f.value];
      if (f.value && t.value) search();
      return;
    }
    if (act && act.dataset.act === 'clear') { clearAll(); return; }
    const pick = e.target.closest('.map-route-pick');
    if (pick) { $(`input[name="${pick.dataset.field}"]`).value = pick.dataset.name; search(); return; }
    const stop = e.target.closest('.map-route-stop');
    if (stop && !stop.disabled && typeof window.openMapDetail === 'function') window.openMapDetail(stop.dataset.map);
  });

  // 網址帶 ?from=…&to=… 時直接查
  const q = new URLSearchParams(window.location.search);
  if (q.get('from') && q.get('to')) {
    $('input[name="from"]').value = q.get('from');
    $('input[name="to"]').value = q.get('to');
    search();
  }
}
