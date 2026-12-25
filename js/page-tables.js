// page-tables.js
// 「固定頁面表格」：符石配方、鑲嵌符石、經驗需求這類一張張卡片表格，內容從資料表 page_tables 讀出來畫。
// 頁面放：<div class="quick-links" id="ptQuick"></div>
//        <div id="pageTables" data-page="頁名" data-cols="欄1,欄2" data-table-class="card-table rwd-card"
//             data-sections='{"卡片標題":["錨點id","快速連結文字"]}'></div>
// 後台「固定頁面表格」改資料，網站重新整理就會更新。表格順序＝每張表裡最小的顯示順序。
// 另一種用法（加工、打洞、家族科技…這些頁）：頁面上原本的表格加 data-pt="頁名|表格名稱"，
//   表頭跟卡片照舊，只有表身換成資料表的內容；資料表沒有這張表或讀不到時，留著頁面原本寫的內容。
//   快速按鈕那一排再加 data-pt-nav="頁名"，卡片和按鈕就會跟著資料表新增、改名、刪除、換順序。
//   按鈕文字：後台「導覽按鈕文字」> 頁面原本寫的 > 從表格名稱自動取（基礎職業 - 武器加工 → 基礎武器）。
//   整張表的欄位名稱、說明也能在後台填（col_labels、table_desc），留空就用頁面原本的。
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function fetchRows(page) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('page_tables')
      .select('*')
      .eq('page', page).order('sort_id', { ascending: true }).order('id', { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

function bindToggles(root) {
  root.querySelectorAll('.card-toggle').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const card = btn.closest('.card-ui');
      const content = card.querySelector('.card-content');
      const icon = btn.querySelector('.toggle-icon');
      if (card.classList.contains('open')) {
        content.style.maxHeight = content.scrollHeight + 'px';
        content.offsetHeight; // 觸發動畫
        content.style.maxHeight = '0px';
        content.style.overflow = 'hidden';
        icon.style.transform = 'rotate(0deg)';
        card.classList.remove('open');
      } else {
        content.style.maxHeight = content.scrollHeight + 'px';
        content.style.overflow = 'hidden';
        icon.style.transform = 'rotate(180deg)';
        card.classList.add('open');
        content.addEventListener('transitionend', function handler() {
          content.style.maxHeight = 'none';
          content.style.overflow = 'visible';
          content.removeEventListener('transitionend', handler);
        });
      }
    });
  });
  root.querySelectorAll('.card-ui.open .card-content').forEach((c) => { c.style.maxHeight = 'none'; c.style.overflow = 'visible'; });
}

// 長文字欄（例如「說明」）：電腦版靠左、其他欄不換行；手機卡片佔滿整列
const LONG_COLS = new Set(['說明', '備註']);
function injectStyle() {
  if (document.getElementById('pt-style')) return;
  const st = document.createElement('style');
  st.id = 'pt-style';
  st.textContent = `
    #pageTables td.pt-long { text-align: left; line-height: 1.6; }
    .pt-pop { font: inherit; color: var(--accent, #b45309); background: none; border: 0; border-bottom: 1px dashed currentColor; padding: 0 0 1px; cursor: pointer; }
    .pt-pop:hover { opacity: .8; }
    .pt-pop-i { margin-left: 3px; font-size: .85em; }

    @media (min-width: 769px) { #pageTables table:has(td.pt-long) td:not(.pt-long), #pageTables table:has(td.pt-long) th { white-space: nowrap; } }
    @media (max-width: 768px) {
      #pageTables .card-table.rwd-card td.pt-long { grid-column: 1 / -1 !important; flex-direction: column; align-items: flex-start !important; text-align: left; }
      #pageTables .card-table.rwd-card td.pt-long::before { margin: 0 0 4px 0; }
    }`;
  document.head.appendChild(st);
}

function ensureModal() {
  if (document.getElementById('modalBox')) return;
  document.body.insertAdjacentHTML('beforeend',
    '<div id="modalOverlay"></div><div id="modalBox"><span class="close-btn">&times;</span><div id="modalContent"></div></div>');
}
function openPopup(r, popup, cols) {
  ensureModal();
  const k = cols.indexOf(popup.on);
  const title = r.col1 || '';
  const sub = k >= 0 ? r['col' + (k + 1)] : '';
  const text = String(r[popup.text] ?? '').trim();
  // 用全站彈窗的共用零件（css/module/modal.css）：標題 .hero-name、區塊 .hero-column-base、<p><strong>標籤：</strong>內容</p>
  document.getElementById('modalContent').innerHTML = `
    <h2 class="hero-name">${esc(title)}</h2>
    <div class="hero-column-base">
      ${sub ? `<p><strong>${esc(popup.on)}：</strong>${esc(sub)}</p>` : ''}
      <p><strong>說明：</strong>${esc(text).replace(/\n+/g, '<br>')}</p>
    </div>`;
  if (window.MoModal) window.MoModal.open({ name: title });
  else { document.getElementById('modalOverlay').style.display = 'block'; document.getElementById('modalBox').style.display = 'block'; }
}

async function render() {
  injectStyle();
  const box = document.getElementById('pageTables');
  if (!box) return;
  const page = box.dataset.page;
  const cols = (box.dataset.cols || '').split(',').map((s) => s.trim()).filter(Boolean);
  const tableClass = box.dataset.tableClass || 'card-table rwd-card';
  // data-popup='{"on":"附加能力","text":"col6"}'：那一欄可以點，跳出彈窗顯示 text 欄的內容（沒填就照一般文字）
  let popup = null;
  try { popup = JSON.parse(box.dataset.popup || 'null'); } catch { popup = null; }
  let known = {};
  try { known = JSON.parse(box.dataset.sections || '{}'); } catch { known = {}; }

  let rows;
  try { rows = await fetchRows(page); } catch (e) {
    console.error(e);
    box.innerHTML = '<p class="state-error" style="text-align:center;padding:40px;">資料載入失敗，請稍後重新整理。</p>';
    return;
  }
  if (!rows.length) { box.innerHTML = '<p style="text-align:center;padding:40px;">目前沒有資料。</p>'; return; }

  // 依第一次出現的順序分組（rows 已照顯示順序排好）
  const sections = [];
  const bySec = new Map();
  rows.forEach((r) => {
    const name = String(r.section ?? '').trim() || '（未分類）';
    if (!bySec.has(name)) { bySec.set(name, []); sections.push(name); }
    bySec.get(name).push(r);
  });

  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const cellHtml = (r, c, k) => {
    const v = esc(r['col' + (k + 1)]);
    if (popup && c === popup.on && String(r[popup.text] ?? '').trim()) {
      return `<button type="button" class="pt-pop" data-id="${esc(r.id)}" title="看說明">${v}<span class="pt-pop-i" aria-hidden="true">ⓘ</span></button>`;
    }
    return v;
  };
  const anchorOf = (name, i) => (known[name] && known[name][0]) || ('sec-' + (i + 1));
  const quick = document.getElementById('ptQuick');
  if (quick) {
    quick.innerHTML = sections.map((name, i) => `<a href="#${esc(anchorOf(name, i))}" class="quick-link-btn">${esc((known[name] && known[name][1]) || name)}</a>`).join('');
  }

  box.innerHTML = sections.map((name, i) => `
    <div id="${esc(anchorOf(name, i))}" class="card-table-container card-ui open">
      <div class="card-header">
        <span class="card-title">${esc(name)}</span>
        <button class="card-toggle" aria-label="收合/展開"><span class="toggle-icon">▼</span></button>
      </div>
      <div class="card-content">
        <table class="${esc(tableClass)}">
          <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>
            ${bySec.get(name).map((r) => `<tr>${cols.map((c, k) => `<td data-label="${esc(c)}"${LONG_COLS.has(c) ? ' class="pt-long"' : ''}>${cellHtml(r, c, k)}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`).join('');
  bindToggles(box);
  if (popup) {
    box.addEventListener('click', (e) => {
      const btn = e.target.closest('.pt-pop');
      if (!btn) return;
      const r = byId.get(btn.dataset.id);
      if (r) openPopup(r, popup, cols);
    });
  }

  // 網址帶 #錨點 時，畫好之後捲過去
  if (location.hash) {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) target.scrollIntoView();
  }

  // 網址帶 ?name=名稱（分享出來的說明彈窗）：直接打開那一列的說明
  const want = (new URLSearchParams(location.search).get('name') || '').trim();
  if (popup && want) {
    const r = rows.find((x) => String(x.col1 ?? '').trim() === want && String(x[popup.text] ?? '').trim());
    if (r) openPopup(r, popup, cols);
  }
}

// ---------- 快速按鈕和卡片跟著資料表走（data-pt-nav）----------
const secOf = (r) => String(r.section ?? '').trim();
// 「基礎職業 - 武器加工」→ ['基礎', '武器']；沒有「-」的（飾品加工）→ ['', '飾品']
function splitSection(name) {
  const m = name.match(/^(.+?)(?:職業)?\s*[-－–—]\s*(.+)$/);
  return [m ? m[1] : '', (m ? m[2] : name).replace(/(.)加工$/, '$1')];
}
function autoNavLabel(name) {
  const [who, what] = splitSection(name);
  return who ? who + what : name.replace(/\s*[(（][^()（）]*[)）]\s*$/, '') || name; // 1020卡(佛跳牆) → 1020卡
}
// 整張表共用的設定（按鈕文字、欄位名稱、說明）：同一張表填在任一列都可以，取第一個有填的
function sectionValue(rows, field) {
  const r = rows.find((x) => String(x[field] ?? '').trim());
  return r ? String(r[field]).trim() : '';
}
const colLabels = (rows) => sectionValue(rows, 'col_labels').split(/[、,，\n]/).map((v) => v.trim()).filter(Boolean);
const cellsOf = (tr) => JSON.stringify([...tr.cells].map((td) => td.textContent.trim()));
const usedCols = (rows) => Math.max(1, ...rows.map((r) => [6, 5, 4, 3, 2, 1].find((k) => String(r['col' + k] ?? '').trim()) || 1));
// 後台改過名字的表格：內容有一半以上和頁面上某張卡片一樣，就是同一張（說明、欄名、錨點都留著）
function findRenamed(cards, secRows) {
  let best = null, score = 0;
  cards.forEach((card, sec) => {
    const trs = [...card.querySelectorAll('table[data-pt] tbody tr')];
    const left = secRows.map((r) => JSON.stringify([...(trs[0]?.cells || [])].map((_, k) => String(r['col' + (k + 1)] ?? '').trim())));
    let same = 0;
    trs.forEach((tr) => { const at = left.indexOf(cellsOf(tr)); if (at >= 0) { left.splice(at, 1); same++; } });
    const v = same / Math.max(trs.length, secRows.length, 1);
    if (v >= 0.5 && v > score) { best = sec; score = v; }
  });
  return best;
}
// 把表格的欄位換成指定的欄名（表身留一列空的，fillSlots 會照這一列的欄數填）
function setColumns(table, labels) {
  table.tHead?.remove();
  table.insertAdjacentHTML('afterbegin', `<thead><tr>${labels.map((v) => `<th>${esc(v)}</th>`).join('')}</tr></thead>`);
  const tbody = table.tBodies[0] || table.createTBody();
  tbody.innerHTML = `<tr>${labels.map((v) => `<td data-label="${esc(v)}"></td>`).join('')}</tr>`;
}
// 後台新增的表格：複製欄位最接近的卡片（加工頁都是武器就用武器那張），換掉標題、錨點和欄名
function cloneCard(cards, page, name, secRows) {
  const what = splitSection(name)[1];
  const used = usedCols(secRows);
  const width = (card) => card.querySelector('table[data-pt] tbody tr')?.cells.length || 0;
  const all = [...cards.entries()];
  const sameKind = all.find(([sec]) => splitSection(sec)[1] === what);
  const [srcName, src] = sameKind || all.slice().reverse().sort((a, b) => Math.abs(width(a[1]) - used) - Math.abs(width(b[1]) - used))[0];
  const card = src.cloneNode(true);
  card.id = 'pt-' + name;
  delete card.dataset.comboKey;
  card.classList.add('open');
  card.querySelector('.card-content').removeAttribute('style');
  card.querySelector('.toggle-icon')?.removeAttribute('style');
  card.querySelectorAll('.table-description, .player-reference-section').forEach((el) => el.remove()); // 那是原本那張卡片的內容
  const table = card.querySelector('table[data-pt]');
  if (!sameKind && width(card) !== used && !colLabels(secRows).length) {
    // 沒有欄數一樣的卡片，也沒填欄位名稱：先用空白欄名，內容不會少
    table.className = 'card-table rwd-keep';
    setColumns(table, Array(used).fill(''));
  } else {
    const tbody = table.tBodies[0];
    [...tbody.rows].slice(1).forEach((tr) => tr.remove());
    [...(tbody.rows[0]?.cells || [])].forEach((td) => { td.textContent = ''; });
    // 第一欄欄名就是表格種類的（武器加工 → 武器），跟著換
    const th = table.tHead?.rows[0]?.cells[0];
    if (th && th.textContent.trim() === splitSection(srcName)[1]) {
      th.textContent = what;
      tbody.rows[0]?.cells[0]?.setAttribute('data-label', what);
    }
  }
  bindToggles(card);
  return card;
}
// 卡片標題、後台自訂的欄位名稱和說明
function applySection(card, page, name, secRows) {
  const table = card.querySelector('table[data-pt]');
  if (table.dataset.pt !== page + '|' + name) {
    table.dataset.pt = page + '|' + name;
    card.querySelector('.card-title').textContent = name;
  }
  const labels = colLabels(secRows);
  const now = [...(table.tHead?.rows[0]?.cells || [])].map((th) => th.textContent.trim());
  if (labels.length && JSON.stringify(labels) !== JSON.stringify(now)) {
    if (table.classList.contains('rwd-compare')) table.classList.replace('rwd-compare', 'rwd-keep'); // 兩層表頭的手機排法不適用
    setColumns(table, labels);
  }
  const desc = sectionValue(secRows, 'table_desc');
  if (desc) {
    let box = card.querySelector('.table-description');
    if (!box) {
      box = document.createElement('div');
      box.className = 'table-description';
      table.before(box);
    }
    box.innerHTML = esc(desc).replace(/\r?\n/g, '<br>');
  }
}
function syncCards(nav, rows) {
  const page = nav.dataset.ptNav;
  const names = [...new Set(rows.map(secOf).filter(Boolean))]; // rows 已照顯示順序排好
  const cards = new Map(); // 表格名稱 → 頁面上的卡片
  document.querySelectorAll('table[data-pt]').forEach((t) => {
    const [pg, ...rest] = t.dataset.pt.split('|');
    const card = t.closest('.card-ui');
    if (pg === page && card) cards.set(rest.join('|').trim(), card);
  });
  if (!names.length || !cards.size) return; // 讀不到資料 → 按鈕和卡片都留著頁面原本的

  const written = new Map([...nav.querySelectorAll('a')].map((a) => [a.getAttribute('href').slice(1), a.textContent.trim()]));
  const rowsOf = new Map(names.map((name) => [name, rows.filter((r) => secOf(r) === name)]));
  const orphans = new Map([...cards].filter(([name]) => !rowsOf.has(name))); // 資料表已經沒有這個名字的卡片
  const renamed = new Set();
  const wanted = names.map((name) => {
    if (cards.has(name)) return cards.get(name);
    const old = findRenamed(orphans, rowsOf.get(name));
    if (!old) return cloneCard(cards, page, name, rowsOf.get(name));
    const card = orphans.get(old);
    orphans.delete(old);
    renamed.add(card);
    return card;
  });
  const start = document.createComment('');
  cards.values().next().value.before(start);
  orphans.forEach((card) => card.remove());
  let prev = start;
  wanted.forEach((card) => {
    if (prev.nextElementSibling !== card) prev.after(card); // 位置對的不搬
    prev = card;
  });
  start.remove();
  wanted.forEach((card, i) => applySection(card, page, names[i], rowsOf.get(names[i])));

  nav.innerHTML = names.map((name, i) => {
    const label = sectionValue(rowsOf.get(name), 'nav_label')
      || (!renamed.has(wanted[i]) && written.get(wanted[i].id)) || autoNavLabel(name);
    return `<a href="#${encodeURIComponent(wanted[i].id)}" class="quick-link-btn">${esc(label)}</a>`;
  }).join('');
}

// ---------- 原本頁面上的表格，表身改從資料表讀 ----------
async function fillSlots() {
  let tables = [...document.querySelectorAll('table[data-pt]')];
  if (!tables.length) return;
  const pages = [...new Set(tables.map((t) => t.dataset.pt.split('|')[0]))];
  const byPage = new Map();
  await Promise.all(pages.map(async (pg) => {
    try { byPage.set(pg, await fetchRows(pg)); } catch (e) { console.error(e); byPage.set(pg, []); }
  }));
  const navs = [...document.querySelectorAll('[data-pt-nav]')];
  const hashId = decodeURIComponent(location.hash.slice(1));
  const hadTarget = !!(hashId && document.getElementById(hashId));
  navs.forEach((nav) => syncCards(nav, byPage.get(nav.dataset.ptNav) || []));
  if (navs.length) tables = [...document.querySelectorAll('table[data-pt]')];
  tables.forEach((t) => {
    const [pg, ...rest] = t.dataset.pt.split('|');
    const sec = rest.join('|').trim();
    const rows = (byPage.get(pg) || []).filter((r) => String(r.section ?? '').trim() === sec);
    if (!rows.length) return; // 資料表沒有 → 留著頁面原本的內容
    const tbody = t.tBodies[0] || t.createTBody();
    const first = tbody.rows[0];
    const n = first ? first.cells.length : 6;
    const labels = first ? [...first.cells].map((td) => td.getAttribute('data-label')) : [];
    const want = rows.map((r) => Array.from({ length: n }, (_, k) => String(r['col' + (k + 1)] ?? '').trim()));
    const now = [...tbody.rows].map((tr) => [...tr.cells].map((td) => td.textContent.trim()));
    if (JSON.stringify(want) === JSON.stringify(now)) return; // 一樣就不動（搜尋標亮不會被洗掉）
    tbody.innerHTML = want.map((cells) => `<tr>${cells.map((v, k) => `<td${labels[k] ? ` data-label="${esc(labels[k])}"` : ''}>${esc(v)}</td>`).join('')}</tr>`).join('');
  });
  // 網址的 #錨點 是後台新增的表格：畫好之後才捲得過去
  if (hashId && !hadTarget) document.getElementById(hashId)?.scrollIntoView();
}

render();
fillSlots();
