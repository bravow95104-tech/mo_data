const STORAGE_KEY = 'modata-compare-list';
const MAX_ITEMS = 4;
const TYPE_LABELS = { weapons: '武器', equipment: '防具', accessories: '飾品' };

let isMutatingDom = false;
let scheduledScanId = null;

function readList() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list.filter(item => item?.type && item?.name) : [];
  } catch {
    return [];
  }
}

function writeList(list, { emitEvent = true } = {}) {
  const normalized = Array.isArray(list) ? list.slice(0, MAX_ITEMS) : [];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  if (emitEvent) {
    window.dispatchEvent(new CustomEvent('modata-compare-change', { detail: { list: normalized } }));
  }
}

function itemKey(item) {
  return `${item.type}:${item.name}`;
}

function iconPath(type, name) {
  const folder = type === 'weapons' ? 'weapons' : type === 'accessories' ? 'accessories' : 'equipment';
  return `/mo_data/pic/${folder}/${encodeURIComponent(name)}.png`;
}

function getNameFromNode(node) {
  if (node.matches?.('tr')) {
    return node.querySelector('.table-title-cell')?.textContent.trim() || node.querySelectorAll('td')[1]?.textContent.trim() || '';
  }
  return node.querySelector?.('.card-title')?.textContent.trim() || '';
}

function setButtonLabel(button, selected, isModal) {
  button.classList.toggle('is-selected', selected);
  button.setAttribute('aria-pressed', String(selected));
  button.title = selected ? '從比較清單移除' : '加入比較';
  const label = selected
    ? (isModal ? '✓ 已在比較清單' : '✓ 已加入')
    : (isModal ? '+ 加入比較' : '+ 比較');
  // 文字沒變就不要重寫，不然會一直觸發下面的 MutationObserver
  if (button.textContent !== label) button.textContent = label;
}

function makeButton(item, isModal = false) {
  const selected = readList().some(entry => itemKey(entry) === itemKey(item));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'compare-toggle';
  button.dataset.compareType = item.type;
  button.dataset.compareName = item.name;
  setButtonLabel(button, selected, isModal);
  button.addEventListener('click', event => {
    event.stopPropagation();
    toggle(item);
  });
  return button;
}

function applyUiState() {
  isMutatingDom = true;
  try {
    refreshButtons();
    renderFloatingBar();
  } finally {
    isMutatingDom = false;
  }
}

// 提示訊息：用全站的 MoToast，沒有的話退回 alert
const notify = (msg) => (window.MoToast ? window.MoToast.show(msg, 'warn') : window.alert(msg));

function toggle(item) {
  const list = readList();
  const index = list.findIndex(entry => itemKey(entry) === itemKey(item));
  if (index >= 0) {
    list.splice(index, 1);
  } else if (list.length >= MAX_ITEMS) {
    notify(`比較清單最多 ${MAX_ITEMS} 件裝備`);
    return;
  } else {
    list.push(item);
  }
  writeList(list, { emitEvent: false });
  applyUiState();
}

function refreshButtons() {
  const list = readList();
  const selectedSet = new Set(list.map(itemKey));
  document.querySelectorAll('.compare-toggle').forEach(button => {
    const item = { type: button.dataset.compareType, name: button.dataset.compareName };
    const selected = selectedSet.has(itemKey(item));
    const isModal = Boolean(button.closest('#modalContent'));
    setButtonLabel(button, selected, isModal);
  });
}

function decorateNode(node, type) {
  if (node.dataset.compareDecorated === 'true' || node.classList.contains('mo-loading-row')) return;
  const name = getNameFromNode(node);
  if (!name || name === '-') return;
  const target = node.matches('tr')
    ? node.querySelector('td:last-child')
    : node.querySelector('.card-body') || node;
  if (!target) return;

  node.dataset.compareDecorated = 'true';
  const wrap = document.createElement('div');
  wrap.className = 'compare-action-wrap';
  wrap.appendChild(makeButton({ type, name }, false));
  target.appendChild(wrap);
}

function decorateModal(type) {
  const content = document.getElementById('modalContent');
  if (!content) return;

  // 增益詳情等非裝備 Modal：清理可能殘留的比較按鈕並直接返回
  const hasEquipmentHeader = Boolean(content.querySelector('.modal-item-header, .modal-item-icon-wrap'));
  const title = content.querySelector('.hero-name');
  const rawName = title?.textContent.trim() || '';
  const isBuffDetailModal = !hasEquipmentHeader || /詳情\s*$/.test(rawName);

  if (isBuffDetailModal) {
    content.querySelectorAll('.modal-compare-bar, .compare-toggle').forEach(el => el.remove());
    return;
  }

  const name = rawName.replace(/\s*詳情\s*$/, '').trim();
  if (!title || !name || name === '-') return;

  const header = content.querySelector('.modal-item-header') || title.parentElement;
  if (!header) return;

  // 避免重複建立多個 .modal-compare-bar
  const bars = content.querySelectorAll('.modal-compare-bar');
  let wrap = bars[0] || null;
  bars.forEach((bar, index) => {
    if (index > 0) bar.remove();
  });

  let button = wrap?.querySelector('.compare-toggle') || null;

  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'modal-compare-bar';
    button = makeButton({ type, name }, true);
    wrap.appendChild(button);
    header.insertAdjacentElement('afterend', wrap);
  } else if (!button) {
    button = makeButton({ type, name }, true);
    wrap.appendChild(button);
  } else {
    button.dataset.compareType = type;
    button.dataset.compareName = name;
  }

  const selected = readList().some(entry => itemKey(entry) === itemKey({ type, name }));
  setButtonLabel(button, selected, true);
}

function renderFloatingBar() {
  let bar = document.getElementById('compareFloatingBar');
  const list = readList();
  if (!list.length) {
    bar?.remove();
    document.documentElement.style.removeProperty('--compare-bar-h');
    return;
  }
  if (!bar) {
    bar = document.createElement('aside');
    bar.id = 'compareFloatingBar';
    document.body.appendChild(bar);
    // 浮動分頁列和回到頂部鈕要讓開比較列（見 pagination.css）
    const fit = () => {
      if (bar.offsetHeight) document.documentElement.style.setProperty('--compare-bar-h', `${bar.offsetHeight + 8}px`);
    };
    if (window.ResizeObserver) new ResizeObserver(fit).observe(bar);
    else requestAnimationFrame(fit);
  }

  const iconsHtml = list.map(item => {
    const safeName = String(item.name).replace(/"/g, '&quot;');
    const safeType = String(item.type).replace(/"/g, '&quot;');
    return `
      <span class="compare-mini-item" title="${safeName}" data-initial="${safeName.charAt(0)}">
        <img src="${iconPath(item.type, item.name)}" alt="" onerror="this.parentElement.classList.add('is-noimg')">
        <b>${item.name}</b>
        <button
          type="button"
          class="compare-mini-remove"
          data-remove-type="${safeType}"
          data-remove-name="${safeName}"
          aria-label="從比較清單移除 ${safeName}"
          title="移除 ${safeName}"
        >×</button>
      </span>
    `;
  }).join('')
    // 手機版用虛線圈表示還能再放幾件（電腦版不顯示）
    + '<span class="compare-slot" aria-hidden="true"></span>'.repeat(Math.max(0, MAX_ITEMS - list.length));

  bar.innerHTML = `
    <div class="compare-floating-items">
      <strong>比較清單</strong>
      <span class="compare-count">${list.length}/${MAX_ITEMS}</span>
      <div class="compare-floating-icons">${iconsHtml}</div>
    </div>
    <div class="compare-floating-actions">
      <button type="button" class="compare-clear-button">清空</button>
      <a class="compare-start-button" href="/mo_data/compare.html?compare=${encodeShare(list)}">開始比較</a>
    </div>
  `;

  bar.querySelectorAll('.compare-mini-remove').forEach(button => {
    button.addEventListener('click', event => {
      event.stopPropagation();
      const targetType = button.dataset.removeType;
      const targetName = button.dataset.removeName;
      const nextList = readList().filter(entry => !(entry.type === targetType && entry.name === targetName));
      writeList(nextList, { emitEvent: false });
      applyUiState();
    });
  });

  bar.querySelector('.compare-clear-button')?.addEventListener('click', () => {
    writeList([], { emitEvent: false });
    applyUiState();
  });
}

function encodeShare(list) {
  return list.map(item => encodeURIComponent(`${item.type}:${item.name}`)).join(',');
}

export function initCompareControls(type) {
  applyUiState();

  const scanTargets = () => {
    scheduledScanId = null;
    isMutatingDom = true;
    try {
      document
        .querySelectorAll('#heroes-table tbody tr, #hero-table-container tbody tr, #hero-card-container .card-item')
        .forEach(node => decorateNode(node, type));
      decorateModal(type);
      refreshButtons();
    } finally {
      isMutatingDom = false;
    }
  };

  const scheduleScan = () => {
    if (isMutatingDom || scheduledScanId !== null) return;
    scheduledScanId = window.requestAnimationFrame(scanTargets);
  };

  scheduleScan();

  const observer = new MutationObserver(mutations => {
    if (isMutatingDom) return;
    const hasExternalChange = mutations.some(mutation => {
      const target = mutation.target instanceof Element ? mutation.target : mutation.target?.parentElement;
      return !target?.closest('#compareFloatingBar');
    });
    if (hasExternalChange) scheduleScan();
  });

  observer.observe(document.body, { childList: true, subtree: true });

  window.addEventListener('modata-compare-change', () => {
    if (!isMutatingDom) applyUiState();
  });

  window.addEventListener('storage', event => {
    if (event.key === STORAGE_KEY) applyUiState();
  });
}

// 我的收藏 頁：按鈕由 my-data.js 產生，這裡接上點擊、已加入狀態和下方比較清單
export function initCompareForFavorites() {
  document.getElementById('favPage')?.addEventListener('click', event => {
    const button = event.target.closest('.compare-toggle');
    if (button) toggle({ type: button.dataset.compareType, name: button.dataset.compareName });
  });
  initCompareControls();
}

export function getCompareList() {
  return readList();
}

export function setCompareList(list) {
  writeList(list, { emitEvent: true });
}

export function getCompareLabel(type) {
  return TYPE_LABELS[type] || type;
}

export { encodeShare, MAX_ITEMS };