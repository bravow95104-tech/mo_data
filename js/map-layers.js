// 地圖視窗：圖層標記（傳點／NPC／採集／分區）、放大拖曳、傳點跳圖與返回
// map.js 開地圖時呼叫 MapLayers.init()，NPC 載好後呼叫 MapLayers.setLayer('npc', …)
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const LAYERS = [
  { key: 'portal', label: '傳點' },
  { key: 'npc', label: 'NPC' },
  { key: 'resource', label: '採集' },
  { key: 'zone', label: '分區' },
];
const DEFAULT_ON = { portal: true, npc: false, resource: false, zone: false };
const STORE_KEY = 'mo-map-layers';
const MIN_Z = 1, MAX_Z = 6;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loadPrefs() {
  try { return { ...DEFAULT_ON, ...JSON.parse(localStorage.getItem(STORE_KEY) || '{}') }; }
  catch (e) { return { ...DEFAULT_ON }; }
}
function savePrefs() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state.on)); } catch (e) { /* 忽略 */ }
}

const state = {
  token: 0,
  mapName: '',
  maxX: 0, maxY: 0,
  items: { portal: [], npc: [], resource: [] },
  on: loadPrefs(),
  z: 1, tx: 0, ty: 0,
  history: [],          // 由傳點跳過來時，記住上一張地圖
  navigating: false,
  els: {},
};

// ---------- 座標 ----------
function dims() {
  const img = state.els.img;
  const fx = (state.maxX && state.maxX > 1) ? state.maxX : (img ? img.naturalWidth : 1);
  const fy = (state.maxY && state.maxY > 1) ? state.maxY : (img ? img.naturalHeight : 1);
  return [fx || 1, fy || 1];
}
const pct = (x, y) => { const [fx, fy] = dims(); return [(x / fx) * 100, (y / fy) * 100]; };

// ---------- 標記 ----------
const ICONS = {
  portal: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 12h8m-3-3.5L16.5 12 13 15.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  npc: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="9.5" r="3" fill="#fff"/><path d="M6.8 17.5c1-2.6 3-3.8 5.2-3.8s4.2 1.2 5.2 3.8" fill="#fff"/></svg>',
  // 屋內 NPC：標在房子門口，用小房子圖示和一般 NPC 分開
  room: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M6.5 12.2 12 7.6l5.5 4.6V17a.6.6 0 0 1-.6.6h-3.2v-3.4h-3.4v3.4H7.1a.6.6 0 0 1-.6-.6z" fill="#fff"/></svg>',
  resource: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6.5l1.7 3.6 3.8.5-2.8 2.6.7 3.8L12 15.2 8.6 17l.7-3.8-2.8-2.6 3.8-.5z" fill="#fff"/></svg>',
};

function markerLabel(type, it) {
  if (type === 'portal') return it.to ? `往 ${it.to}` : '出口';
  if (type === 'npc' && it.room) return `${it.name || ''}｜在${it.room}裡，從這扇門進去`;
  return it.name || '';
}

function renderMarkers() {
  const layer = state.els.markers;
  if (!layer) return;
  const html = [];
  ['resource', 'npc', 'portal'].forEach((type) => {
    if (!state.on[type]) return;
    state.items[type].forEach((it, i) => {
      if (!Number.isFinite(it.x) || !Number.isFinite(it.y)) return;
      const [l, t] = pct(it.x, it.y);
      const can = type === 'portal' && it.to && canOpen(it.to);
      const room = type === 'npc' && it.room;
      html.push(`<button type="button" class="map-mk map-mk--${type}${room ? ' map-mk--room' : ''}${can ? ' is-link' : ''}" data-type="${type}" data-i="${i}"
        style="left:${l.toFixed(2)}%;top:${t.toFixed(2)}%" aria-label="${esc(markerLabel(type, it))}">
        ${room ? ICONS.room : ICONS[type]}<span class="map-mk-label">${esc(markerLabel(type, it))}${can ? ' ›' : ''}</span></button>`);
    });
  });
  layer.innerHTML = html.join('');
  queuePlace();
}

// ---------- 標籤自動翻面（12-21）----------
// 預設標在圖示上方；太靠上就改到下方，太靠左/右就改到右邊/左邊，
// 還是超出（例如角落或字很長）就整個推回地圖框內。放大、拖曳時一樣。
const LB_GAP = 4;
function placeLabel(mk) {
  const view = state.els.view, lb = mk.querySelector('.map-mk-label');
  if (!view || !lb || getComputedStyle(lb).display === 'none') return;
  lb.style.setProperty('--dx', '0px'); lb.style.setProperty('--dy', '0px');
  const V = view.getBoundingClientRect(), M = mk.getBoundingClientRect();
  // 放大後圖示本身已經在畫面外，就不用管它的標籤（不要把標籤拉進來）
  const mx = (M.left + M.right) / 2, my = (M.top + M.bottom) / 2;
  if (mx < V.left || mx > V.right || my < V.top || my > V.bottom) { delete mk.dataset.lb; return; }
  const w = lb.offsetWidth, h = lb.offsetHeight;
  const cx = (M.left + M.right) / 2;
  const up = M.top - V.top, down = V.bottom - M.bottom;
  let pos;
  if (cx - w / 2 >= V.left && cx + w / 2 <= V.right) pos = (up >= h + LB_GAP || up >= down) ? 'top' : 'bottom';
  else pos = (cx - V.left < V.right - cx) ? 'right' : 'left';
  if (mk.dataset.lb !== pos) mk.dataset.lb = pos;
  const R = lb.getBoundingClientRect();
  let dx = 0, dy = 0;
  if (R.right > V.right - 2) dx = V.right - 2 - R.right;
  if (R.left + dx < V.left + 2) dx = V.left + 2 - R.left;
  if (R.bottom > V.bottom - 2) dy = V.bottom - 2 - R.bottom;
  if (R.top + dy < V.top + 2) dy = V.top + 2 - R.top;
  if (dx) lb.style.setProperty('--dx', `${dx.toFixed(1)}px`);
  if (dy) lb.style.setProperty('--dy', `${dy.toFixed(1)}px`);
}
function placeLabels() {
  const layer = state.els.markers;
  if (layer) layer.querySelectorAll('.map-mk').forEach(placeLabel);
}
let placeRaf = 0;
function queuePlace() {
  if (placeRaf) return;
  placeRaf = requestAnimationFrame(() => { placeRaf = 0; placeLabels(); });
}

// 每個分區一個顏色（照分區按鈕順序），重疊時比較好分
const ZONE_COLORS = ['#60a5fa', '#f87171', '#34d399', '#fbbf24', '#c084fc', '#f472b6', '#22d3ee', '#fb923c', '#a3e635', '#e879f9', '#94a3b8', '#2dd4bf'];

function renderZones() {
  const svg = state.els.zones;
  if (!svg) return;
  svg.innerHTML = '';
  if (!state.on.zone) return;
  const [fx, fy] = dims();
  svg.setAttribute('viewBox', `0 0 ${fx} ${fy}`);
  const NS = 'http://www.w3.org/2000/svg';
  document.querySelectorAll('#modal-zone-list .zone-btn').forEach((btn, zi) => {
    const color = ZONE_COLORS[zi % ZONE_COLORS.length];
    // 只在不一樣時才改，避免觸發分區按鈕的 MutationObserver 造成無限重畫
    if (btn.style.getPropertyValue('--zc') !== color) btn.style.setProperty('--zc', color);
    if (!btn.classList.contains('has-zone-color')) btn.classList.add('has-zone-color');
    let pts;
    try { pts = JSON.parse(btn.getAttribute('data-points')); } catch (e) { return; }
    if (!Array.isArray(pts) || !pts.length) return;
    const bx = parseFloat(btn.getAttribute('data-maxx')) || fx;
    const by = parseFloat(btn.getAttribute('data-maxy')) || fy;
    const list = Array.isArray(pts[0]) && Array.isArray(pts[0][0]) ? pts : [pts];
    const name = btn.getAttribute('data-zone-name') || btn.textContent.trim();
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'map-zone-shape' + (btn.classList.contains('active') ? ' is-active' : ''));
    g.style.setProperty('--zc', color);
    let sx = 0, sy = 0, n = 0, best = null, bestArea = -1;
    list.forEach((poly) => {
      if (!poly || !poly.length) return;
      const mapped = poly.map((p) => [(p[0] / bx) * fx, (p[1] / by) * fy]);
      const el = document.createElementNS(NS, 'polygon');
      el.setAttribute('points', mapped.map((p) => p.join(',')).join(' '));
      el.setAttribute('vector-effect', 'non-scaling-stroke');
      g.appendChild(el);
      const xs = mapped.map((p) => p[0]), ys = mapped.map((p) => p[1]);
      const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
      if (area > bestArea) { bestArea = area; best = mapped; }
    });
    if (best) { best.forEach((p) => { sx += p[0]; sy += p[1]; n++; }); }
    const title = document.createElementNS(NS, 'title');
    title.textContent = name;
    g.appendChild(title);
    g.addEventListener('click', (e) => { if (state.dragged) return; e.stopPropagation(); btn.click(); });
    svg.appendChild(g);
    if (n) {
      const [l, t] = [(sx / n / fx) * 100, (sy / n / fy) * 100];
      const tag = document.createElement('span');
      tag.className = 'map-zone-tag';
      tag.style.setProperty('--zc', color);
      tag.style.left = `${l}%`; tag.style.top = `${t}%`;
      tag.textContent = name;
      state.els.zoneTags.appendChild(tag);
    }
  });
}

function refresh() {
  if (state.els.zoneTags) state.els.zoneTags.innerHTML = '';
  renderZones();
  renderMarkers();
  renderToolbar();
  renderExitList();
}

// ---------- 工具列、出口清單 ----------
function counts(key) {
  if (key === 'zone') return document.querySelectorAll('#modal-zone-list .zone-btn').length;
  return state.items[key].length;
}

function renderToolbar() {
  const bar = state.els.bar;
  if (!bar) return;
  const back = state.history.length ? state.history[state.history.length - 1] : '';
  const chips = LAYERS.map(({ key, label }) => {
    const n = counts(key);
    if (!n) return '';
    return `<button type="button" class="map-layer-chip map-layer-chip--${key}${state.on[key] ? ' is-on' : ''}" data-layer="${key}" aria-pressed="${state.on[key]}">${label}<span>${n}</span></button>`;
  }).join('');
  bar.innerHTML = `
    ${back ? `<button type="button" class="map-back-btn" data-act="back">← 回到 ${esc(back)}</button>` : ''}
    <div class="map-layer-chips">${chips}</div>
    <div class="map-zoom-btns">
      <button type="button" data-act="out" aria-label="縮小" title="縮小">−</button>
      <button type="button" data-act="in" aria-label="放大" title="放大（也可用滾輪、雙擊）">＋</button>
      <button type="button" data-act="reset" aria-label="還原大小" title="還原大小"${state.z === 1 ? ' disabled' : ''}>⟲</button>
    </div>`;
}

function renderExitList() {
  const box = state.els.exits;
  if (!box) return;
  const seen = new Set();
  const list = state.items.portal.filter((p) => p.to && !seen.has(p.to) && seen.add(p.to));
  if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = `<span class="map-exit-title">出口：</span>` + list.map((p) => {
    const can = canOpen(p.to);
    return `<button type="button" class="map-exit-btn${can ? '' : ' is-disabled'}" data-to="${esc(p.to)}"${can ? '' : ' disabled title="網站還沒有這張地圖"'}>往 ${esc(p.to)}${can ? ' ›' : ''}</button>`;
  }).join('');
}

// ---------- 跳圖 ----------
function canOpen(name) { return typeof window.hasMapDetail === 'function' ? window.hasMapDetail(name) : true; }

function jumpTo(name) {
  if (!name || !canOpen(name) || typeof window.openMapDetail !== 'function') return;
  state.history.push(state.mapName);
  if (state.history.length > 20) state.history.shift();
  state.navigating = true;
  window.openMapDetail(name);
}
function goBack() {
  const prev = state.history.pop();
  if (!prev) return;
  state.navigating = true;
  window.openMapDetail(prev);
}

// ---------- 放大拖曳 ----------
function viewSize() {
  const w = state.els.wrap;
  return w ? [w.offsetWidth, w.offsetHeight] : [1, 1];
}
function clamp() {
  const [w, h] = viewSize();
  state.tx = Math.min(0, Math.max(w - w * state.z, state.tx));
  state.ty = Math.min(0, Math.max(h - h * state.z, state.ty));
}
function applyZoom() {
  const w = state.els.wrap;
  if (!w) return;
  clamp();
  w.style.transform = state.z === 1 ? '' : `translate(${state.tx}px, ${state.ty}px) scale(${state.z})`;
  w.style.setProperty('--map-z', state.z);
  state.els.view.classList.toggle('is-zoomed', state.z > 1);
  const reset = state.els.bar && state.els.bar.querySelector('[data-act="reset"]');
  if (reset) reset.disabled = state.z === 1;
  queuePlace();
}
// 以畫面上 (px, py) 這點為中心縮放
function zoomAt(nz, px, py) {
  nz = Math.min(MAX_Z, Math.max(MIN_Z, nz));
  const k = nz / state.z;
  state.tx = px - (px - state.tx) * k;
  state.ty = py - (py - state.ty) * k;
  state.z = nz;
  applyZoom();
}
function zoomCenter(f) { const [w, h] = viewSize(); zoomAt(state.z * f, w / 2, h / 2); }

// 讓地圖上某個百分比位置出現在畫面中（放大時點清單用）
function reveal(lPct, tPct) {
  if (state.z === 1) return;
  const [w, h] = viewSize();
  state.tx = w / 2 - (lPct / 100) * w * state.z;
  state.ty = h / 2 - (tPct / 100) * h * state.z;
  applyZoom();
}

function bindView(view) {
  const pointers = new Map();
  let start = null, pinch = null;
  const local = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  view.addEventListener('wheel', (e) => {
    // 沒放大時往下滾就照常捲動視窗
    if (state.z === 1 && e.deltaY > 0) return;
    e.preventDefault();
    const [px, py] = local(e);
    zoomAt(state.z * (e.deltaY < 0 ? 1.25 : 0.8), px, py);
  }, { passive: false });

  view.addEventListener('dblclick', (e) => {
    if (e.target.closest('.map-mk')) return;
    const [px, py] = local(e);
    zoomAt(state.z >= MAX_Z ? 1 : state.z * 2, px, py);
  });

  view.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, local(e));
    state.dragged = false;
    if (pointers.size === 1) start = { p: local(e), tx: state.tx, ty: state.ty };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: state.z };
    }
  });
  view.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, local(e));
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomAt(pinch.z * (d / (pinch.d || 1)), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      state.dragged = true;
      return;
    }
    if (!start || state.z === 1) return;
    const p = local(e);
    const dx = p[0] - start.p[0], dy = p[1] - start.p[1];
    if (!state.dragged && Math.hypot(dx, dy) < 4) return;
    if (!state.dragged) { try { view.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ } }
    state.dragged = true;
    state.tx = start.tx + dx; state.ty = start.ty + dy;
    applyZoom();
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) start = null;
  };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);
  // 拖曳結束時不要觸發標記或分區的點擊
  view.addEventListener('click', (e) => { if (state.dragged) { e.stopPropagation(); e.preventDefault(); state.dragged = false; } }, true);
}

// ---------- 網址 ----------
function syncUrl(name) {
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.get('map') === name) return;
    u.searchParams.set('map', name);
    ['zone', 'resource', 'x', 'y', 'npc'].forEach((k) => u.searchParams.delete(k));
    history.replaceState(history.state, '', u);
  } catch (e) { /* 忽略 */ }
}
document.addEventListener('mo:modal-close', () => {
  state.history = [];
  try {
    const u = new URL(window.location.href);
    if (!u.searchParams.has('map')) return;
    ['map', 'zone', 'resource', 'x', 'y', 'npc'].forEach((k) => u.searchParams.delete(k));
    history.replaceState(history.state, '', u);
  } catch (e) { /* 忽略 */ }
});

// ---------- 傳點資料 ----------
async function loadPortals(mapName, token) {
  try {
    const { data, error } = await supabase.from('map_portals')
      .select('to_map, x, y, note, sort_id')
      .eq('map_name', mapName)
      .neq('visible', '隱藏')
      .order('sort_id', { ascending: true });
    if (error || token !== state.token) return;
    state.items.portal = (data || []).map((p) => ({ x: Number(p.x), y: Number(p.y), to: (p.to_map || '').trim(), note: p.note || '' }));
    refresh();
  } catch (e) { /* 沒有這張表時就不顯示傳點 */ }
}

// ---------- 對外 ----------
function init({ mapName, maxX, maxY, resources = [] }) {
  const img = document.querySelector('.map-image-relative-wrapper .hero-image');
  const wrap = img && img.closest('.map-image-relative-wrapper');
  if (!wrap) return;
  state.token++;
  if (!state.navigating) state.history = [];
  state.navigating = false;
  state.mapName = mapName;
  state.maxX = Number(maxX) || 0; state.maxY = Number(maxY) || 0;
  state.items = { portal: [], npc: [], resource: resources };
  state.z = 1; state.tx = 0; state.ty = 0;

  const view = document.createElement('div');
  view.className = 'map-zoom-view';
  wrap.parentNode.insertBefore(view, wrap);
  view.appendChild(wrap);

  const zones = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  zones.setAttribute('class', 'map-zone-layer');
  zones.setAttribute('preserveAspectRatio', 'none');
  const zoneTags = document.createElement('div');
  zoneTags.className = 'map-zone-tags';
  const markers = document.createElement('div');
  markers.className = 'map-marker-layer';
  wrap.appendChild(zones);
  wrap.appendChild(zoneTags);
  wrap.appendChild(markers);

  const bar = document.createElement('div');
  bar.className = 'map-toolbar';
  view.parentNode.insertBefore(bar, view);
  const exits = document.createElement('div');
  exits.className = 'map-exit-list';
  exits.hidden = true;
  view.parentNode.insertBefore(exits, view.nextSibling);

  state.els = { img, wrap, view, zones, zoneTags, markers, bar, exits };

  bar.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-layer]');
    if (chip) { const k = chip.dataset.layer; state.on[k] = !state.on[k]; savePrefs(); refresh(); return; }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'in') zoomCenter(1.5);
    else if (act.dataset.act === 'out') zoomCenter(1 / 1.5);
    else if (act.dataset.act === 'reset') { state.z = 1; state.tx = 0; state.ty = 0; applyZoom(); }
    else if (act.dataset.act === 'back') goBack();
  });
  exits.addEventListener('click', (e) => { const b = e.target.closest('.map-exit-btn'); if (b && !b.disabled) jumpTo(b.dataset.to); });
  exits.addEventListener('mouseover', (e) => {
    const b = e.target.closest('.map-exit-btn');
    markers.querySelectorAll('.map-mk--portal').forEach((m) => {
      const it = state.items.portal[Number(m.dataset.i)];
      m.classList.toggle('is-focus', !!b && !!it && it.to === b.dataset.to);
    });
  });
  exits.addEventListener('mouseleave', () => markers.querySelectorAll('.is-focus').forEach((m) => m.classList.remove('is-focus')));

  markers.addEventListener('click', (e) => {
    const mk = e.target.closest('.map-mk');
    if (!mk) return;
    const type = mk.dataset.type, it = state.items[type][Number(mk.dataset.i)];
    if (!it) return;
    if (type === 'portal' && it.to && canOpen(it.to)) { jumpTo(it.to); return; }
    const was = mk.classList.contains('is-pinned');
    markers.querySelectorAll('.is-pinned').forEach((m) => m.classList.remove('is-pinned'));
    if (!was) mk.classList.add('is-pinned');
    // 對應的清單按鈕一起亮
    const sel = type === 'npc' ? '.map-npc-btn' : (type === 'resource' ? '.resource-list .resource-btn' : null);
    if (sel) document.querySelectorAll(sel).forEach((b) => {
      const on = !was && (b.dataset.name === it.name || b.textContent.trim().startsWith(it.name));
      b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
    });
  });

  // 標籤顯示時（滑過、鍵盤、點選、出口清單滑過、路線下一站）重新決定放哪一邊
  markers.addEventListener('mouseover', (e) => { const mk = e.target.closest('.map-mk'); if (mk) placeLabel(mk); });
  markers.addEventListener('focusin', (e) => { const mk = e.target.closest('.map-mk'); if (mk) placeLabel(mk); });
  new MutationObserver(queuePlace).observe(markers, { subtree: true, attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', queuePlace);

  bindView(view);
  if (!img.complete) img.addEventListener('load', refresh, { once: true });

  // 分區按鈕是稍後才載入的
  const zoneList = document.getElementById('modal-zone-list');
  if (zoneList) new MutationObserver(() => refresh()).observe(zoneList, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

  syncUrl(mapName);
  refresh();
  loadPortals(mapName, state.token);
}

function setLayer(type, list) {
  if (!state.items[type]) return;
  state.items[type] = (list || []).map((it) => ({ ...it, x: Number(it.x), y: Number(it.y) }));
  refresh();
}

// map.js 的單點標記（點清單時）放大狀態下自動移到畫面中
function revealPing(ping) {
  if (!ping) return;
  reveal(parseFloat(ping.style.left) || 0, parseFloat(ping.style.top) || 0);
}

window.MapLayers = { init, setLayer, revealPing, jumpTo };
