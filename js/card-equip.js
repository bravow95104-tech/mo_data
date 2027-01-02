import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { updateFilterButtons } from '/mo_data/js/filter-facets.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

let allCardData = [];
let mapData = [];
let heroNames = null; // 英雄清單有的名字（有才做成連結）
let lastFilteredData = []; // 存儲最後過濾出的資料
// 這張卡在網址上的名字：有同名的卡（例如金蛟剪卡）用「卡名_屬性」分開，跟圖檔檔名一樣
const cardKey = (card) => (allCardData.some(c => c !== card && c.card_id === card.card_id) ? `${card.card_id}_${card.card_property}` : card.card_id);
let sortConfig = { key: null, direction: 'asc' };

// --- 🚀 新增：地圖連結格式化 ---
function formatMapLinks(text) {
  if (!text || text === "-") return "-";
  const excludeWords = ["未知", "儲值活動贈送", "抽包", "紫箱"];
  // 支援、或逗號分隔
  return text.split(/[、,]\s*/).map(mapName => {
    const trimmed = mapName.trim();
    if (!trimmed) return "";
    if (excludeWords.includes(trimmed)) {
      return trimmed; // 直接回傳純文字，不加超連結
    }
    // 串接到地圖頁面，並帶上 map 參數
    return `<a href="../map/detailed_map.html?map=${encodeURIComponent(trimmed)}" class="hero-link">${trimmed}</a>`;
  }).join('、');
}

// --- 專屬英雄連結：點了開英雄彈窗，滑過由 link-preview.js 顯示小卡 ---
const escHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function heroLinksHtml(value, keyword) {
  const mark = (text) => {
    const safe = escHtml(text);
    if (!keyword) return safe;
    const regex = new RegExp(`(${escHtml(keyword).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, "gi");
    return safe.replace(regex, "<span class='highlight2'>$1</span>");
  };
  const names = String(value || '').split(/[、,，]/).map(n => n.trim()).filter(Boolean);
  if (!names.length) return '-';
  return names.map(n => {
    if (n === '無' || (heroNames && !heroNames.has(n))) return mark(n);
    return `<a class="hero-link" href="/mo_data/hero/heroes.html?name=${encodeURIComponent(n)}">${mark(n)}</a>`;
  }).join('、');
}

document.addEventListener("DOMContentLoaded", async () => {
  // === 響應式判斷 ===
  const isBelow768 = () => window.innerWidth <= 768;
  let resizeFlag = isBelow768();
  let resizeTimeout;

  window.addEventListener("resize", () => {
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
      const currentFlag = isBelow768();
      if (currentFlag !== resizeFlag) {
        resizeFlag = currentFlag;
        applyLayout();
      }
    }, 150);
  });

  // === DOM 元素快取 ===
  const tableBody = document.querySelector('#card-equip-table tbody');
  const cardContainer = document.getElementById('card-equip-container');
  const searchInput = document.getElementById('searchInput');
  const clearFiltersBtn = document.getElementById('clearFilters');
  const modalOverlay = document.getElementById('modalOverlay');
  const modalBox = document.getElementById('modalBox');
  const modalContent = document.getElementById('modalContent');
  const closeModalBtn = document.querySelector('#modalBox .close-btn');

  // 1. 載入資料
  try {
    const [cardRes, mapsRes, heroesRes] = await Promise.all([
      supabase.from('card_equip').select('*').order('sort_id', { ascending: true }),
      supabase.from('map_zone_drops').select('map_id, drop_equidcard'),
      supabase.from('heroes').select('name')
    ]);

    if (cardRes.error) throw cardRes.error;
    if (mapsRes.error) throw mapsRes.error;
    
    allCardData = cardRes.data || [];
    // 英雄清單讀不到時不影響本頁，名字一樣做成連結
    if (!heroesRes.error && heroesRes.data?.length) heroNames = new Set(heroesRes.data.map(h => h.name));
    // 🚀 將新表的 map_id 轉換對齊原本變數所預期的 mapid 欄位名稱
    mapData = (mapsRes.data || []).map(m => ({
      mapid: m.map_id,
      drop_equidcard: m.drop_equidcard
    }));
    
    initializeSortIcons();

    // 🚀 新增：檢查 URL 是否有 ?card=名稱 參數
    const urlParams = new URLSearchParams(window.location.search);
    // 同名卡片的網址是 ?name=卡名_屬性，清單上沒有這串字，由這裡直接打開
    const nameParam = (urlParams.get('name') || '').trim();
    const cardParam = urlParams.get('card') || (allCardData.some(c => c.card_id !== nameParam && cardKey(c) === nameParam) ? nameParam : null);
    if (cardParam) {
      if (searchInput) searchInput.value = cardParam;
      applyFiltersAndSort(); 
      
      const targetCard = allCardData.find(c => cardKey(c) === cardParam) || allCardData.find(c => c.card_id === cardParam);
      if (targetCard) {
        setTimeout(() => showDetailModal(targetCard), 100);
      } else {
        // 找不到，跳轉到靈具卡頁面
        window.location.href = `card-spirit.html?card=${encodeURIComponent(cardParam)}`;
      }
    } else {
      applyFiltersAndSort(); 
    }
    updateSortIcons();
  } catch (err) {
    console.error("❌ Failed to load data:", err)
    if (tableBody) tableBody.innerHTML = '<tr><td colspan="6" class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</td></tr>';
    if (cardContainer) cardContainer.innerHTML = '<p class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</p>'; // 手機版
  }

  // 2. 核心邏輯：套用篩選與排序
  function applyFiltersAndSort() {
    const keyword = searchInput.value.trim().toLowerCase();
    const filterButtons = document.querySelectorAll('.filter-btn');
    const activeFilters = { card_property: [], nemultiplier: [], new_old: [] };
    filterButtons.forEach(btn => {
      if (btn.classList.contains('active')) activeFilters[btn.dataset.type].push(btn.dataset.value);
    });

    const searched = allCardData.filter(card => {
      return !keyword || [
        card.card_id,
        cardKey(card),
        card.hero_name,
        card.card_property,
        card.card_lv,
        card.card_data,
        card.nemultiplier
      ].some(val => String(val || "").toLowerCase().includes(keyword));
    });

    // 同一組可複選（符合其中一個就算），不同組要同時符合
    const matchFilters = (card, filters) => Object.entries(filters)
      .every(([type, values]) => values.length === 0 || values.includes(card[type]));

    // 按下去會沒有結果的按鈕變灰
    updateFilterButtons({
      buttons: filterButtons,
      rows: searched,
      filters: activeFilters,
      matches: matchFilters
    });

    const filteredData = searched.filter(card => matchFilters(card, activeFilters));

    if (sortConfig.key) {
      filteredData.sort((a, b) => {
        let valA = a[sortConfig.key];
        let valB = b[sortConfig.key];
        const numA = parseFloat(valA);
        const numB = parseFloat(valB);
        if (!isNaN(numA) && !isNaN(numB)) {
            valA = numA;
            valB = numB;
        } else {
            valA = String(valA || "").toLowerCase();
            valB = String(valB || "").toLowerCase();
        }
        if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    
    lastFilteredData = filteredData;
    applyLayout();
  }

  // 3. 佈局切換
  function applyLayout() {
    const keyword = searchInput.value.trim().toLowerCase();
    if (resizeFlag) {
      renderCards(lastFilteredData, keyword);
    } else {
      renderTable(lastFilteredData, keyword);
    }
  }

  // 4. 渲染表格 (電腦版)
  function renderTable(data, keyword) {
    if (!tableBody) return;
    tableBody.innerHTML = '';
    if (data.length === 0) {
      tableBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:20px; color:#999;">沒有找到符合條件的裝備卡</td></tr>';
      return;
    }
    const fragment = document.createDocumentFragment();
    data.forEach(card => {
      const row = document.createElement('tr');
      const fields = ['card_id', 'card_lv', 'card_property', 'card_data', 'nemultiplier', 'hero_name'];
      fields.forEach(field => {
        const td = document.createElement('td');
        if (field === 'card_id') td.classList.add('table-title-cell');
        const value = card[field] || '-';
        const str = String(value);
        if (field === 'hero_name') {
          td.innerHTML = heroLinksHtml(card.hero_name, keyword);
        } else if (keyword && str.toLowerCase().includes(keyword)) {
          const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const regex = new RegExp(`(${escapedKeyword})`, "gi");
          td.innerHTML = str.replace(regex, "<span class='highlight2'>$1</span>");
        } else {
          td.textContent = str;
        }
        row.appendChild(td);
      });
      row.addEventListener('click', (e) => {
        if (e.target.closest('a')) return; // 點英雄連結就去英雄頁，不開裝備卡視窗
        showDetailModal(card);
      });
      fragment.appendChild(row);
    });
    tableBody.appendChild(fragment);
  }

  // 5. 渲染卡片 (手機版)
  function renderCards(data, keyword) {
    if (!cardContainer) return;
    cardContainer.innerHTML = '';
    if (data.length === 0) {
      cardContainer.innerHTML = '<p style="text-align:center; padding:20px; color:#999;">沒有找到符合條件的裝備卡</p>';
      return;
    }
    const fragment = document.createDocumentFragment();
    data.forEach(card => {
      const cardDiv = document.createElement('div');
      cardDiv.className = 'card-item';
      
      const highlight = (text) => {
        if (!keyword) return text;
        const escapedKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(${escapedKeyword})`, "gi");
        return String(text).replace(regex, "<span class='highlight2'>$1</span>");
      };

      cardDiv.innerHTML = `
        <h3>${highlight(card.card_id)}</h3>
        <p><strong>等級：</strong>${card.card_lv || '-'}</p>
        <p><strong>屬性：</strong>${highlight(card.card_property)} + ${card.card_data}</p>
        <p><strong>倍率：</strong>${highlight(card.nemultiplier || '-')}</p>
        <p><strong>專屬英雄：</strong>${heroLinksHtml(card.hero_name, keyword)}</p>
      `;
      cardDiv.addEventListener('click', (e) => {
        if (e.target.closest('a')) return;
        showDetailModal(card);
      });
      fragment.appendChild(cardDiv);
    });
    cardContainer.appendChild(fragment);
  }

  // 6. 事件監聽 (篩選、排序、清除)
  searchInput.addEventListener('input', applyFiltersAndSort);
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.classList.toggle('active');
      applyFiltersAndSort();
    });
  });
  document.querySelectorAll('#card-equip-table th[data-sort]').forEach(header => {
    header.addEventListener('click', () => {
      const column = header.dataset.sort;
      if (sortConfig.key === column) {
        sortConfig.direction = sortConfig.direction === 'asc' ? 'desc' : 'asc';
      } else {
        sortConfig.key = column;
        sortConfig.direction = 'desc';
      }
      updateSortIcons();
      applyFiltersAndSort();
    });
  });
  clearFiltersBtn.addEventListener('click', () => {
    searchInput.value = '';
    sortConfig = { key: null, direction: 'asc' };
    document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
    updateSortIcons();
    applyFiltersAndSort();
  });
  document.querySelectorAll('.accordion-header').forEach(header => {
    header.addEventListener('click', () => header.parentElement.classList.toggle('collapsed'));
  });

  // 7. Modal 事件
  if (modalOverlay && modalBox && closeModalBtn) {
  }
});

function initializeSortIcons() {
  document.querySelectorAll('#card-equip-table th[data-sort]').forEach(th => {
    if (th.querySelector('.header-content')) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'header-content';
    const textSpan = document.createElement('span');
    while (th.firstChild) textSpan.appendChild(th.firstChild);
    const iconContainer = document.createElement('span');
    iconContainer.className = 'sort-icon-container';
    iconContainer.innerHTML = '<span class="sort-arrow arrow-up">▲</span><span class="sort-arrow arrow-down">▼</span>';
    wrapper.appendChild(textSpan);
    wrapper.appendChild(iconContainer);
    th.appendChild(wrapper);
  });
}

function updateSortIcons() {
  document.querySelectorAll('#card-equip-table th[data-sort]').forEach(th => {
    th.classList.remove('sorted-asc', 'sorted-desc');
    if (th.dataset.sort === sortConfig.key) th.classList.add(`sorted-${sortConfig.direction}`);
  });
}

function showDetailModal(item) {
  const overlay = document.getElementById('modalOverlay');
  const modalBox = document.getElementById('modalBox');
  const contentDiv = document.getElementById('modalContent');
  if (!overlay || !modalBox || !contentDiv) return;

  const img = document.createElement('img');
  img.loading = "lazy"; // 捲到附近才下載
  img.alt = item.card_id;
  img.className = 'hero-image';
  img.style.width = '100%';
  img.style.height = 'auto';
  img.style.objectFit = 'contain';

  const encodeFileName = (name) => encodeURIComponent(String(name || ''));
  const id = encodeFileName(item.card_id);
  const prop = encodeFileName(item.card_property);
  
  const imageCandidates = [
    `/mo_data/pic/card-equip/${id}_${prop}.png`,
    `/mo_data/pic/card-equip/${id}.png`,
  ];

  let index = 0;
  img.style.display = 'none'; // 找到圖才顯示，缺圖時不出現破圖圖示
  const tryLoadImage = () => {
    if (index >= imageCandidates.length) {
      if (img.parentElement) img.parentElement.style.display = 'none'; // 沒有圖就不留空白
      return;
    }
    const path = imageCandidates[index];
    const testImg = new Image();
    testImg.onload = () => { img.src = path; img.style.display = ''; };
    testImg.onerror = () => { index++; tryLoadImage(); };
    testImg.src = path;
  };
  tryLoadImage();

  let displayDrop = item.drop || '';
  if (!displayDrop || displayDrop === '未知') {
    const foundMaps = mapData.filter(map => (map.drop_equidcard || "").split('、').includes(item.card_id));
    displayDrop = foundMaps.length > 0 ? foundMaps.map(m => m.mapid).join('、 ') : '未知';
  }

  const isMobile = window.innerWidth <= 768;

  if (isMobile) {
    // 手機版：標題 + 圖片 (移除 DIV) + 僅顯示掉落地圖
    contentDiv.innerHTML = `
      <h2 class="hero-name">${item.card_id}</h2>
      <div id="modal-img-col" class="equipment-card-modal-image" style="margin-bottom: 20px;"></div>
      <div class="hero-column right" style="flex: 1 1 100%;">
        ${item.directions ? `<p><strong>說明：</strong>${item.directions}</p>` : ''}
        <p><strong>掉落地圖：</strong><br>${formatMapLinks(displayDrop)}</p>
      </div>
    `;
  } else {
    // 電腦版：左右排列，圖片不帶框
    contentDiv.innerHTML = `
      <h2 class="hero-name">${item.card_id}</h2>
      <div class="hero-details-container" style="display: flex; gap: 30px; align-items: flex-start;">
        <div id="modal-img-col" class="equipment-card-modal-image" style="flex: 0 0 240px; display: flex; justify-content: center;"></div>
        <div class="hero-column right" style="flex: 1; margin-top: 0;">
          <p><strong>專卡名稱：</strong>${item.card_id}</p>
          <p><strong>等級：</strong>${item.card_lv}</p>
          <p><strong>屬性：</strong>${item.card_property} + ${item.card_data}</p>
          <p><strong>倍率：</strong>${item.nemultiplier || item.multiplier || '-'}</p>
          <p><strong>專屬英雄：</strong>${heroLinksHtml(item.hero_name)}</p>
          ${item.directions ? `<p><strong>說明：</strong>${item.directions}</p>` : ''}
          <hr style="margin: 15px 0; border: 0; border-top: 1px solid var(--border-separator);">
          <p><strong>掉落地圖：</strong>${formatMapLinks(displayDrop)}</p>
        </div>
      </div>
    `;
  }
  contentDiv.querySelector('#modal-img-col').appendChild(img);

  MoModal.open({ name: cardKey(item) });
  modalBox.scrollTop = 0;
  // 如何取得（掉落地圖上面已經有，這裡只補怪物、世界掉寶、任務）
  import('/mo_data/js/obtain.js').then((m) => m.appendObtain(contentDiv.querySelector('.hero-column.right'), item.card_id, { plain: true, skip: ['map'] }));
}

function closeModal() {
  MoModal.close();
}
