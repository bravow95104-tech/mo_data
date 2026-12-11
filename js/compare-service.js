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
  button.textContent = selected
    ? (isModal ? '✓ 已在比較清單' : '✓ 已加入')
    : (isModal ? '+ 加入比較' : '+ 比較');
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

function toggle(item) {
  const list = readList();
  const index = list.findIndex(entry => itemKey(entry) === itemKey(item));
  if (index >= 0) {
    list.splice(index, 1);
  } else if (list.length >= MAX_ITEMS) {
    window.alert(`比較清單最多 ${MAX_ITEMS} 件裝備`);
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
  if (node.dataset.compareDecorated === 'true') return;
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
  const title = content.querySelector('.hero-name');
  const name = title?.textContent.trim() || '';
  if (!title || !name || name === '-') return;

  let button = content.querySelector('.compare-toggle');
  if (!button) {
    const header = content.querySelector('.modal-item-header') || title.parentElement;
    if (!header) return;
    button = makeButton({ type, name }, true);
    header.appendChild(button);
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
    return;
  }
  if (!bar) {
    bar = document.createElement('aside');
    bar.id = 'compareFloatingBar';
    document.body.appendChild(bar);
  }

  const iconsHtml = list.map(item => {
    const safeName = String(item.name).replace(/"/g, '&quot;');
    return `<span class="compare-mini-item" title="${safeName}"><img src="${iconPath(item.type, item.name)}" alt=""><b>${item.name}</b></span>`;
  }).join('');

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

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';
import { getCompareList, setCompareList, getCompareLabel, encodeShare, MAX_ITEMS } from './compare-service.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const result = document.getElementById('compareResult');
const summary = document.getElementById('compareSummary');
const clearBtn = document.getElementById('clearCompare');
const copyBtn = document.getElementById('copyCompareUrl');

const VALID_TYPES = ['weapons', 'equipment', 'accessories'];
let activeRequestId = 0;
let copyResetTimer = null;

function parseUrlList() {
  const params = new URLSearchParams(location.search);
  if (!params.has('compare')) return null;
  const raw = params.get('compare');
  if (!raw) return [];

  return raw
    .split(',')
    .map(value => {
      try {
        const decoded = decodeURIComponent(value);
        const separator = decoded.indexOf(':');
        if (separator <= 0) return null;
        const type = decoded.slice(0, separator);
        const name = decoded.slice(separator + 1);
        return VALID_TYPES.includes(type) && name ? { type, name } : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .slice(0, MAX_ITEMS);
}

function syncUrlQuery(list) {
  const url = new URL(location.href);
  if (list.length) {
    url.searchParams.set('compare', list.map(item => `${item.type}:${item.name}`).join(','));
  } else {
    url.searchParams.delete('compare');
  }
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

function imagePath(item) {
  const folder = item.type === 'weapons' ? 'weapons' : item.type === 'accessories' ? 'accessories' : 'equipment';
  return `/mo_data/pic/${folder}/${encodeURIComponent(item.item ?? item.name)}.png`;
}

function safe(value) {
  return String(value ?? '-').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

async function loadItems(list) {
  if (!list.length) return [];

  const groups = await Promise.all(
    VALID_TYPES.map(async type => {
      const names = list.filter(item => item.type === type).map(item => item.name);
      if (!names.length) return [];
      const { data, error } = await supabase.from(type).select('*').in('item', names);
      if (error) throw error;
      return (data || []).map(row => ({ ...row, type }));
    })
  );

  const flatRows = groups.flat();

  return list.map(selected => {
    const matched = flatRows.find(
      row => row.type === selected.type && row.item != null && String(row.item) === selected.name
    );
    if (matched) {
      return { ...matched, type: selected.type, notFound: false };
    }
    return { type: selected.type, item: selected.name, notFound: true };
  });
}

function formatMaterials(item) {
  if (item.notFound) return '-';
  const materials = Array.from({ length: 11 }, (_, i) => item[`material${i + 1}`]).filter(Boolean);
  return materials.length ? materials.join('\n') : '-';
}

function render(items) {
  summary.textContent = items.length
    ? `已選 ${items.length}/${MAX_ITEMS} 件，數值與完整說明並排呈現`
    : '尚未選擇裝備';

  if (!items.length) {
    result.innerHTML = '<div class="compare-empty">請從武器、防具或飾品列表加入至少一件裝備。</div>';
    return;
  }

  const rows = [
    ['類別', item => getCompareLabel(item.type)],
    ['等級', item => (item.notFound ? '查無資料' : item.lv)],
    ['攻擊／防禦', item => (item.notFound ? '-' : item.property1)],
    ['命中／閃避', item => (item.notFound ? '-' : item.property2)],
    ['耐用度', item => (item.notFound ? '-' : item.durability)],
    ['說明', item => (item.notFound ? '資料庫中找不到此道具' : String(item.illustrate || '').replace(/\^&|&\^/g, ''))],
    ['詳細效果', item => (item.notFound ? '-' : item.gain)],
    ['製作材料', item => formatMaterials(item)]
  ];

  const headersHtml = items.map(item => {
    const displayName = item.item ?? item.name;
    const removeKey = `${item.type}:${displayName}`;
    const notFoundBadge = item.notFound ? '<span class="compare-item-missing">查無資料</span>' : '';
    return `
      <th>
        <div class="compare-item-head">
          <img src="${imagePath(item)}" alt="">
          <div>
            <span class="compare-item-type">${safe(getCompareLabel(item.type))}</span>
            <strong>${safe(displayName)}</strong>
            ${notFoundBadge}
          </div>
          <button class="compare-remove" type="button" data-remove="${safe(removeKey)}" aria-label="移除 ${safe(displayName)}">×</button>
        </div>
      </th>
    `;
  }).join('');

  const bodyHtml = rows.map(([label, getter]) => {
    const cellsHtml = items.map(item => {
      const rawValue = getter(item);
      const text = rawValue === 0 ? '0' : (rawValue || '-');
      return `<td class="compare-value">${safe(text)}</td>`;
    }).join('');
    return `<tr><th>${safe(label)}</th>${cellsHtml}</tr>`;
  }).join('');

  result.innerHTML = `
    <div class="compare-table-wrap">
      <table class="compare-table">
        <thead><tr><th>比較項目</th>${headersHtml}</tr></thead>
        <tbody>${bodyHtml}</tbody>
      </table>
    </div>
  `;

  result.querySelectorAll('[data-remove]').forEach(button => {
    button.addEventListener('click', () => {
      const rawKey = button.dataset.remove || '';
      const separator = rawKey.indexOf(':');
      if (separator <= 0) return;
      const type = rawKey.slice(0, separator);
      const name = rawKey.slice(separator + 1);
      const nextList = getCompareList().filter(entry => !(entry.type === type && entry.name === name));
      setCompareList(nextList);
      syncUrlQuery(nextList);
      renderPage();
    });
  });
}

async function renderPage() {
  const currentRequestId = ++activeRequestId;
  const list = getCompareList();
  syncUrlQuery(list);

  try {
    const items = await loadItems(list);
    if (currentRequestId !== activeRequestId) return;
    render(items);
  } catch (error) {
    if (currentRequestId !== activeRequestId) return;
    console.error(error);
    summary.textContent = '資料載入失敗';
    result.innerHTML = '<div class="compare-empty">目前無法載入比較資料，請稍後再試。</div>';
  }
}

const fromUrl = parseUrlList();
if (fromUrl !== null) {
  setCompareList(fromUrl);
}

clearBtn?.addEventListener('click', () => {
  setCompareList([]);
  syncUrlQuery([]);
  renderPage();
});

copyBtn?.addEventListener('click', async () => {
  const currentList = getCompareList();
  syncUrlQuery(currentList);
  const url = `${location.origin}${location.pathname}?compare=${encodeShare(currentList)}`;
  try {
    await navigator.clipboard.writeText(url);
    if (copyBtn) {
      copyBtn.textContent = '已複製網址';
      window.clearTimeout(copyResetTimer);
      copyResetTimer = window.setTimeout(() => {
        copyBtn.textContent = '複製網址';
      }, 2000);
    }
  } catch {
    window.prompt('請複製比較網址', url);
  }
});

window.addEventListener('modata-compare-change', () => {
  renderPage();
});

window.addEventListener('storage', event => {
  if (event.key === 'modata-compare-list') {
    renderPage();
  }
});

renderPage();
