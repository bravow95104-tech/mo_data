import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';
import { stripMarkup } from '/mo_data/js/markup-text.js';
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
  const cleanName = String(item.item ?? item.name).trim();
  return `/mo_data/pic/${folder}/${encodeURIComponent(cleanName)}.png`;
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

function normalizeName(str) {
  return String(str ?? '')
    .normalize('NFKC')
    .replace(/[\s\u200B-\u200D\uFEFF]/g, '');
}

async function fetchRowsByNames(tableName, names) {
  if (!names.length) return [];

  const { data: exactData, error: exactError } = await supabase
    .from(tableName)
    .select('*')
    .in('item', names);
  if (exactError) throw exactError;

  const exactList = exactData || [];
  const matchedNorms = new Set(exactList.map(row => normalizeName(row.item)));
  const missingNames = names.filter(name => !matchedNorms.has(normalizeName(name)));

  // 若有資料庫欄位帶 \r 或空白導致 .in() 沒命中，撈全表在前端做 normalizeName 比對
  if (missingNames.length > 0) {
    const { data: allData, error: allError } = await supabase
      .from(tableName)
      .select('*');
    if (allError) throw allError;

    const mergedMap = new Map();
    [...exactList, ...(allData || [])].forEach(row => {
      const key = `${row.id ?? ''}:${normalizeName(row.item)}`;
      if (!mergedMap.has(key)) mergedMap.set(key, row);
    });
    return Array.from(mergedMap.values());
  }

  return exactList;
}

async function loadItems(list) {
  if (!list.length) return [];

  const groups = await Promise.all(
    VALID_TYPES.map(async type => {
      const names = list.filter(item => item.type === type).map(item => item.name);
      if (!names.length) return [];
      const rows = await fetchRowsByNames(type, names);
      return rows.map(row => ({ ...row, type }));
    })
  );

  const flatRows = groups.flat();

  return list.map(selected => {
    const targetNorm = normalizeName(selected.name);
    const matched = flatRows.find(
      row => row.type === selected.type && row.item != null && normalizeName(row.item) === targetNorm
    );
    if (matched) {
      return {
        ...matched,
        item: String(matched.item).trim(),
        type: selected.type,
        notFound: false
      };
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
    ['說明', item => (item.notFound ? '資料庫中找不到此道具' : stripMarkup(item.illustrate || ''))],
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

const backBtn = document.getElementById('backToPrevPage');
if (backBtn && document.referrer.includes('/favorites.html')) backBtn.textContent = '回到我的收藏';

backBtn?.addEventListener('click', event => {
  event.preventDefault();
  if (window.history.length > 1 && document.referrer) {
    window.history.back();
  } else {
    window.location.href = '/mo_data/production/weapons.html';
  }
});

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