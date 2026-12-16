// area-diagram.js － 區域地圖連接圖（用資料畫 SVG，取代 Excel 截圖）
// 用法：<div class="area-diagram" data-area="jingcheng"></div>
// 點地圖名稱 → openMapDetail(名稱)；滑鼠移到地圖上 → 標出相連的地圖。
//
// 版面用「格子」：c = 第幾欄、r = 第幾列（可以填 0.5 這種半格）。
// type：town 主城 / town2 新手村 / field 野外 / dungeon 洞窟·地城 / special 需破邪護符
// 連線：預設自動畫直線；要轉彎就寫 via（經過的點，格子座標或 {dx,dy} 像素微調）。

const AREAS = {
  jingcheng: {
    title: '京城區域',
    cols: 8, rows: 11,
    nodes: [
      { name: '齊山密穴', c: 3, r: 0, type: 'dungeon' },
      { name: '北門關', c: 4, r: 0, type: 'field', exits: [{ to: '北邙山', side: 'top' }] },
      { name: '回春谷入口', c: 5, r: 0, type: 'field' },
      { name: '回春谷', c: 6, r: 0, type: 'field' },
      { name: '北都道', c: 4, r: 1, type: 'field' },
      { name: '七星壇', c: 0, r: 2, type: 'field' },
      { name: '杏花谷', c: 1, r: 2, type: 'field' },
      { name: '末日京城', c: 3, r: 2, type: 'dungeon' },
      { name: '匯星高原', c: 0, r: 3, type: 'field', exits: [{ to: '西門關', side: 'left' }] },
      { name: '西都道', c: 1, r: 3, type: 'field' },
      { name: '京城', c: 4, r: 3, type: 'town' },
      { name: '東都道', c: 6, r: 3, type: 'field' },
      { name: '東門關', c: 7, r: 3, type: 'field' },
      { name: '地牢', c: 2, r: 4.2, type: 'dungeon' },
      { name: '水牢', c: 2, r: 5.2, type: 'dungeon' },
      { name: '火牢', c: 2, r: 6.2, type: 'dungeon' },
      { name: '死牢', c: 2, r: 7.2, type: 'dungeon' },
      { id: 'dihuang', names: ['帝皇殿地下', '明鏡堂地牢'], c: 3, r: 4.45, type: 'dungeon' },
      { name: '青葉礦坑', label: '青葉村礦坑', c: 5, r: 4.2, type: 'dungeon' },
      { name: '青葉村', c: 6, r: 4.2, type: 'town2' },
      { name: '飛煞洞', label: '飛煞洞窟', c: 6, r: 5.2, type: 'special' },
      { name: '地煞洞第1層', c: 7, r: 4.2, type: 'dungeon' },
      { name: '地煞洞第2層', c: 7, r: 5.2, type: 'dungeon' },
      { name: '伏龍洞', c: 0, r: 8.4, type: 'dungeon' },
      { name: '碧沙湖', c: 1, r: 8.4, type: 'field' },
      { name: '南都道', c: 4, r: 8.4, type: 'field' },
      { name: '天煞洞第1層', c: 3, r: 9.6, type: 'dungeon' },
      { name: '天煞洞第2層', c: 3, r: 10.6, type: 'dungeon' },
      { name: '南門關', c: 4, r: 10.6, type: 'field', exits: [{ to: '月鏡湖', side: 'bottom' }] },
    ],
    edges: [
      ['齊山密穴', '北門關'], ['北門關', '回春谷入口'], ['回春谷入口', '回春谷'],
      ['北門關', '北都道'], ['北都道', '京城'],
      // 北都道 往左繞到 西都道（從杏花谷右邊下來）
      { a: '北都道', b: '西都道', from: 'left', to: 'right', toDy: -8,
        via: [{ c: 1, r: 1, dx: 84 }, { c: 1, r: 3, dx: 84, dy: -8 }] },
      // 北都道 往右繞到 東都道上方
      { a: '北都道', b: '東都道', from: 'right', to: 'top', via: [{ c: 6, r: 1 }] },
      ['七星壇', '匯星高原'], ['匯星高原', '西都道'], ['杏花谷', '西都道'],
      ['西都道', '京城'], ['京城', '東都道'], ['東都道', '東門關'],
      // 末日京城 → 京城上方
      { a: '末日京城', b: '京城', from: 'right', to: 'top', toDx: -30, via: [{ c: 4, r: 2, dx: -30 }] },
      // 京城 → 地牢、帝皇殿地下/明鏡堂地牢（同一條支線）
      { a: '京城', b: '地牢', from: 'bottom', fromDx: -30, to: 'top',
        via: [{ c: 4, r: 3.6, dx: -30 }, { c: 2, r: 3.6 }] },
      { a: '京城', b: 'dihuang', from: 'bottom', fromDx: -30, to: 'top', junction: true,
        via: [{ c: 4, r: 3.6, dx: -30 }, { c: 3, r: 3.6 }] },
      ['地牢', '水牢'], ['水牢', '火牢'], ['火牢', '死牢'],
      ['東都道', '青葉村'], ['青葉礦坑', '青葉村'], ['青葉村', '飛煞洞'],
      // 東都道 → 地煞洞第1層
      { a: '東都道', b: '地煞洞第1層', from: 'bottom', fromDx: 32, to: 'top',
        via: [{ c: 6, r: 3.6, dx: 32 }, { c: 7, r: 3.6 }] },
      ['地煞洞第1層', '地煞洞第2層'],
      ['西都道', '碧沙湖'], ['京城', '南都道'],
      ['伏龍洞', '碧沙湖'], ['碧沙湖', '南都道'],
      // 南都道 → 東都道（從京城右下繞上去）
      { a: '南都道', b: '東都道', from: 'right', to: 'left', toDy: 9,
        via: [{ c: 4, r: 8.4, dx: 70 }, { c: 4, r: 3, dx: 70, dy: 9 }] },
      // 南都道 → 天煞洞
      { a: '南都道', b: '天煞洞第1層', from: 'bottom', fromDx: -30, to: 'top',
        via: [{ c: 4, r: 9, dx: -30 }, { c: 3, r: 9 }] },
      ['天煞洞第1層', '天煞洞第2層'], ['南都道', '南門關'],
    ],
  },
};

const G = { colW: 140, rowH: 62, w: 112, h: 42, padL: 170, padR: 70, padT: 62, padB: 100, radius: 9 };
const SVGNS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

const px = (c) => G.padL + c * G.colW;
const py = (r) => G.padT + r * G.rowH;

function nodeBox(n) {
  const rows = n.names ? n.names.length : 1;
  const h = G.h * rows;
  return { x: px(n.c), y: py(n.r), w: G.w, h };
}

function anchor(n, side, dx = 0, dy = 0) {
  const b = nodeBox(n);
  switch (side) {
    case 'left': return [b.x - b.w / 2, b.y + dy];
    case 'right': return [b.x + b.w / 2, b.y + dy];
    case 'top': return [b.x + dx, b.y - b.h / 2];
    case 'bottom': return [b.x + dx, b.y + b.h / 2];
  }
}

// 折線轉成圓角路徑
function roundedPath(pts) {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1);
    const r = Math.min(G.radius, l1 / 2, l2 / 2);
    const ax = x1 - ((x1 - x0) / l1) * r, ay = y1 - ((y1 - y0) / l1) * r;
    const bx = x1 + ((x2 - x1) / l2) * r, by = y1 + ((y2 - y1) / l2) * r;
    d += ` L${ax},${ay} Q${x1},${y1} ${bx},${by}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L${last[0]},${last[1]}`;
}

// 地圖等級：map.js 載完資料後提供 window.getMapLevel(地圖名)，並發出 mapdata:ready 事件
function getLevel(name) {
  try { return typeof window.getMapLevel === 'function' ? window.getMapLevel(name) || '' : ''; } catch { return ''; }
}

function autoSides(A, B) {
  if (Math.abs(A.r - B.r) < 0.01) return A.c < B.c ? ['right', 'left'] : ['left', 'right'];
  return A.r < B.r ? ['bottom', 'top'] : ['top', 'bottom'];
}

function renderArea(container, area) {
  const byId = new Map();
  area.nodes.forEach((n) => byId.set(n.id || n.name, n));
  const W = G.padL + G.padR + (area.cols - 1) * G.colW;
  const H = G.padT + G.padB + (area.rows - 1) * G.rowH;

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ad-svg', role: 'img', 'aria-label': `${area.title}地圖連接圖` });
  const gEdges = el('g', { class: 'ad-edges' }, svg);
  const gExits = el('g', { class: 'ad-exits' }, svg);
  const gNodes = el('g', { class: 'ad-nodes' }, svg);
  const links = new Map(); // id -> Set(edge elements)
  const neighbors = new Map();
  const addLink = (id, e, other) => {
    if (!links.has(id)) { links.set(id, new Set()); neighbors.set(id, new Set()); }
    links.get(id).add(e); neighbors.get(id).add(other);
  };

  // 連線
  for (const raw of area.edges) {
    const e = Array.isArray(raw) ? { a: raw[0], b: raw[1] } : raw;
    const A = byId.get(e.a), B = byId.get(e.b);
    if (!A || !B) { console.warn('[area-diagram] 找不到地圖', e); continue; }
    const [sa, sb] = e.from && e.to ? [e.from, e.to] : autoSides(A, B);
    const p0 = anchor(A, sa, e.fromDx || 0, e.fromDy || 0);
    const p1 = anchor(B, sb, e.toDx || 0, e.toDy || 0);
    const mid = (e.via || []).map((v) => [px(v.c) + (v.dx || 0), py(v.r) + (v.dy || 0)]);
    const pts = [p0, ...mid, p1];
    const path = el('path', { d: roundedPath(pts), class: 'ad-edge' }, gEdges);
    if (e.junction && mid.length >= 2) el('circle', { cx: mid[1][0], cy: mid[1][1], r: 3.5, class: 'ad-junction' }, gEdges);
    addLink(e.a, path, e.b); addLink(e.b, path, e.a);
  }

  // 地圖方塊
  for (const n of area.nodes) {
    const id = n.id || n.name;
    const b = nodeBox(n);
    const g = el('g', { class: `ad-node ad-${n.type}`, 'data-id': id }, gNodes);
    el('rect', { x: b.x - b.w / 2, y: b.y - b.h / 2, width: b.w, height: b.h, rx: 7, class: 'ad-box' }, g);
    const names = n.names || [n.name];
    names.forEach((nm, i) => {
      const cy = b.y - b.h / 2 + G.h * i + G.h / 2;
      const hit = el('g', { class: 'ad-hit', tabindex: 0, role: 'button', 'aria-label': `查看${nm}地圖資料` }, g);
      el('rect', { x: b.x - b.w / 2, y: cy - G.h / 2, width: b.w, height: G.h, rx: 7, class: 'ad-hitbox' }, hit);
      const lv = getLevel(nm);
      const t = el('text', { x: b.x, y: lv ? cy - 8 : cy, class: 'ad-label' }, hit);
      t.textContent = (i === 0 && n.label) || nm;
      if (lv) {
        const l = el('text', { x: b.x, y: cy + 10, class: 'ad-lv' }, hit);
        l.textContent = `Lv ${lv}`;
      }
      if (n.type === 'special') {
        // 鎖頭：需要破邪護符才能進場
        const lx = b.x + b.w / 2 - 15, ly = cy - G.h / 2 + 9;
        const lock = el('g', { class: 'ad-lock', transform: `translate(${lx},${ly})` }, g);
        el('path', { d: 'M-3.2,-0.5 v-2.3 a3.2,3.2 0 0 1 6.4,0 v2.3', class: 'ad-lock-shackle' }, lock);
        el('rect', { x: -4.6, y: -0.8, width: 9.2, height: 7, rx: 1.5, class: 'ad-lock-body' }, lock);
      }
      const title = el('title', {}, hit); title.textContent = `${nm}${n.type === 'special' ? '（需要破邪護符才能進場）' : ''}（點擊查看地圖資料）`;
      const open = () => typeof window.openMapDetail === 'function' && window.openMapDetail(nm);
      hit.addEventListener('click', open);
      hit.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); } });
      if (i > 0) el('line', { x1: b.x - b.w / 2 + 8, x2: b.x + b.w / 2 - 8, y1: cy - G.h / 2, y2: cy - G.h / 2, class: 'ad-sep' }, g);
    });

    // 通往其他區域
    for (const x of n.exits || []) {
      const gap = 34;
      let p0, p1, tx, ty, anchorTxt = 'middle';
      if (x.side === 'top') { p0 = [b.x, b.y - b.h / 2]; p1 = [b.x, b.y - b.h / 2 - gap + 10]; tx = b.x; ty = b.y - b.h / 2 - gap; }
      if (x.side === 'bottom') { p0 = [b.x, b.y + b.h / 2]; p1 = [b.x, b.y + b.h / 2 + gap - 10]; tx = b.x; ty = b.y + b.h / 2 + gap; }
      if (x.side === 'left') { p0 = [b.x - b.w / 2, b.y]; p1 = [b.x - b.w / 2 - 34, b.y]; tx = b.x - b.w / 2 - 38; ty = b.y; anchorTxt = 'end'; }
      if (x.side === 'right') { p0 = [b.x + b.w / 2, b.y]; p1 = [b.x + b.w / 2 + 22, b.y]; tx = b.x + b.w / 2 + 26; ty = b.y; anchorTxt = 'start'; }
      const gx = el('g', { class: 'ad-exit', tabindex: 0, role: 'button' }, gExits);
      el('line', { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], class: 'ad-exit-line' }, gx);
      const t = el('text', { x: tx, y: ty, class: 'ad-exit-label', 'text-anchor': anchorTxt }, gx);
      t.textContent = `往 ${x.to}`;
      const title = el('title', {}, gx); title.textContent = `${x.to}（其他區域，點擊查看地圖資料）`;
      gx.addEventListener('click', () => typeof window.openMapDetail === 'function' && window.openMapDetail(x.to));
    }

    // 滑鼠移上去：標出相連的地圖
    const on = () => {
      svg.classList.add('is-focus');
      g.classList.add('is-hot');
      (links.get(id) || []).forEach((p) => p.classList.add('is-hot'));
      (neighbors.get(id) || []).forEach((o) => gNodes.querySelector(`[data-id="${o}"]`)?.classList.add('is-near'));
    };
    const off = () => {
      svg.classList.remove('is-focus');
      svg.querySelectorAll('.is-hot, .is-near').forEach((x) => x.classList.remove('is-hot', 'is-near'));
    };
    g.addEventListener('mouseenter', on); g.addEventListener('mouseleave', off);
    g.addEventListener('focusin', on); g.addEventListener('focusout', off);
  }

  container.innerHTML = '';
  const legend = document.createElement('div');
  legend.className = 'ad-legend';
  legend.innerHTML = `
    <span><i class="ad-sw ad-sw-town"></i>主城</span>
    <span><i class="ad-sw ad-sw-town2"></i>新手村</span>
    <span><i class="ad-sw ad-sw-field"></i>野外</span>
    <span><i class="ad-sw ad-sw-dungeon"></i>洞窟／地城</span>
    <span><i class="ad-sw ad-sw-special"></i>需破邪護符</span>
    <span><i class="ad-sw ad-sw-exit"></i>通往其他區域</span>`;
  const scroller = document.createElement('div');
  scroller.className = 'ad-scroll';
  scroller.appendChild(svg);
  container.append(legend, scroller);
}

export function renderAreaDiagrams(root = document) {
  root.querySelectorAll('.area-diagram[data-area]').forEach((box) => {
    const area = AREAS[box.dataset.area];
    if (area) renderArea(box, area);
  });
}

document.addEventListener('mapdata:ready', () => renderAreaDiagrams());

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => renderAreaDiagrams());
else renderAreaDiagrams();
