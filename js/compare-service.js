const STORAGE_KEY = 'modata-compare-list';
const MAX_ITEMS = 4;
const TYPE_LABELS = { weapons: '武器', equipment: '防具', accessories: '飾品' };

function readList() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list.filter(item => item?.type && item?.name) : [];
  } catch { return []; }
}
function writeList(list) { localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_ITEMS))); window.dispatchEvent(new CustomEvent('modata-compare-change')); }
function itemKey(item) { return `${item.type}:${item.name}`; }
function iconPath(type, name) { const folder = type === 'weapons' ? 'weapons' : type === 'accessories' ? 'accessories' : 'equipment'; return `/mo_data/pic/${folder}/${encodeURIComponent(name)}.png`; }
function getNameFromNode(node) { return node.matches?.('tr') ? node.querySelector('.table-title-cell')?.textContent.trim() || node.querySelectorAll('td')[1]?.textContent.trim() : node.querySelector?.('.card-title')?.textContent.trim() || ''; }
function makeButton(item, modal = false) {
  const selected = readList().some(entry => itemKey(entry) === itemKey(item));
  const button = document.createElement('button');
  button.type = 'button'; button.className = `compare-toggle${selected ? ' is-selected' : ''}`;
  button.dataset.compareType = item.type; button.dataset.compareName = item.name; button.setAttribute('aria-pressed', String(selected));
  button.title = selected ? '從比較清單移除' : '加入比較'; button.textContent = selected ? (modal ? '✓ 已在比較清單' : '✓ 已加入') : (modal ? '+ 加入比較' : '+ 比較');
  button.addEventListener('click', event => { event.stopPropagation(); toggle(item); });
  return button;
}
function toggle(item) {
  const list = readList(); const index = list.findIndex(entry => itemKey(entry) === itemKey(item));
  if (index >= 0) list.splice(index, 1);
  else if (list.length >= MAX_ITEMS) { window.alert(`比較清單最多 ${MAX_ITEMS} 件裝備`); return; }
  else list.push(item);
  writeList(list); refreshButtons(); renderFloatingBar();
}
function refreshButtons() {
  const list = readList();
  document.querySelectorAll('.compare-toggle').forEach(button => {
    const item = { type: button.dataset.compareType, name: button.dataset.compareName }; const selected = list.some(entry => itemKey(entry) === itemKey(item));
    button.classList.toggle('is-selected', selected); button.setAttribute('aria-pressed', String(selected));
    const modal = Boolean(button.closest('#modalContent')); button.textContent = selected ? (modal ? '✓ 已在比較清單' : '✓ 已加入') : (modal ? '+ 加入比較' : '+ 比較');
  });
}
function decorateNode(node, type) {
  if (node.dataset.compareDecorated) return; const name = getNameFromNode(node); if (!name || name === '-') return;
  node.dataset.compareDecorated = 'true'; const target = node.matches('tr') ? node.querySelector('td:last-child') : node.querySelector('.card-body') || node;
  if (target) { const wrap = document.createElement('div'); wrap.className = 'compare-action-wrap'; wrap.appendChild(makeButton({ type, name })); target.appendChild(wrap); }
}
function decorateModal(type) {
  const content = document.getElementById('modalContent'); if (!content || content.dataset.compareDecorated) return;
  const title = content.querySelector('.hero-name'); if (!title) return; const name = title.textContent.trim(); if (!name || name === '-') return;
  content.dataset.compareDecorated = 'true'; (content.querySelector('.modal-item-header') || title.parentElement).appendChild(makeButton({ type, name }, true));
}
function renderFloatingBar() {
  let bar = document.getElementById('compareFloatingBar'); const list = readList();
  if (!list.length) { bar?.remove(); return; }
  if (!bar) { bar = document.createElement('aside'); bar.id = 'compareFloatingBar'; document.body.appendChild(bar); }
  bar.innerHTML = `<div class="compare-floating-items"><strong>比較清單</strong><span class="compare-count">${list.length}/${MAX_ITEMS}</span><div class="compare-floating-icons">${list.map(item => `<span class="compare-mini-item" title="${item.name}"><img src="${iconPath(item.type, item.name)}" alt=""><b>${item.name}</b></span>`).join('')}</div></div><div class="compare-floating-actions"><button type="button" class="compare-clear-button">清空</button><a class="compare-start-button" href="/mo_data/compare.html?compare=${encodeShare(list)}">開始比較</a></div>`;
  bar.querySelector('.compare-clear-button').addEventListener('click', () => { writeList([]); renderFloatingBar(); refreshButtons(); });
}
function encodeShare(list) { return list.map(item => encodeURIComponent(`${item.type}:${item.name}`)).join(','); }
export function initCompareControls(type) {
  renderFloatingBar();
  const observer = new MutationObserver(() => { document.querySelectorAll('#heroes-table tbody tr, #hero-table-container tbody tr, #hero-card-container .card-item').forEach(node => decorateNode(node, type)); decorateModal(type); refreshButtons(); });
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('modata-compare-change', () => { renderFloatingBar(); refreshButtons(); });
}
export function getCompareList() { return readList(); }
export function setCompareList(list) { writeList(list); }
export function getCompareLabel(type) { return TYPE_LABELS[type] || type; }
export { encodeShare, MAX_ITEMS };
