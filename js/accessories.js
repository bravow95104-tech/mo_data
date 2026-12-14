import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { Pagination } from '/mo_data/js/pagination.js'; // 👈 引入分頁模組

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

document.addEventListener("DOMContentLoaded", async () => {
  let heroesData = [];
  let lastFilteredData = [];
  let searchTimer = null;
  let activeFilters = {
    promotion: null,
    attr: null
  };

  // 🔹 輔助函式：處理 NULL 值
  const getVal = (v) => (v === null || v === undefined || String(v).trim() === "") ? "-" : v;

  // 2. 初始化 Pagination 實例
  const pager = new Pagination({
    pageSize: 20, // 每頁顯示 20 筆
    containerId: 'pagination-container',
    onPageChange: (pagedData) => {
      // 頁碼變更時，只渲染當頁資料
      applyLayout(pagedData);
    }
  });

  // 🔹 提前初始化 DOM 元素
  const modalOverlay = document.getElementById('modalOverlay');
  const modalBox = document.getElementById('modalBox');
  const modalContent = document.getElementById('modalContent');
  const closeModalBtn = document.querySelector('.close-btn');
  const tableContainer = document.getElementById('hero-table-container');
  const cardContainer = document.getElementById('hero-card-container');
  const searchInput = document.getElementById('searchInput');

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

  // === 載入資料 ===
  try {
    const { data, error } = await supabase
      .from('accessories')
      .select('*')
      .order('sort_id', { ascending: true });

    if (error) throw error;

    // 確保只顯示類別為「飾品」的資料
    heroesData = (data || []).filter(item => item.class && String(item.class).trim() === "飾品");
    
    handleUrlSearch(); // 載入資料後，先檢查 URL 參數
    applyFilters();    // 再執行過濾
  } catch (error) {
    console.error('載入飾品資料錯誤:', error);
    const tbody = document.querySelector('#heroes-table tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="7">無法載入雲端資料</td></tr>';
    if (cardContainer) cardContainer.innerHTML = '<p style="text-align:center; color:red; padding:20px;">無法載入雲端資料</p>';
  }

  // === 處理 URL 搜尋參數 ===
  function handleUrlSearch() {
    const urlParams = new URLSearchParams(window.location.search);
    const searchKey = urlParams.get('search');
    if (searchKey && searchInput) {
      searchInput.value = searchKey;
    }
  }

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => applyFilters(), 200);
    });
  }

  const filterButtons = document.querySelectorAll('.filter-btn');
  filterButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-type'); 
      const value = btn.getAttribute('data-value');

      if (btn.classList.contains('active')) {
        btn.classList.remove('active');
        activeFilters[type] = null;
      } else {
        document.querySelectorAll(`.filter-btn[data-type="${type}"]`)
          .forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        activeFilters[type] = value;
      }
      applyFilters();
    });
  });

  function applyFilters() {
    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";

    const filtered = heroesData.filter(hero => {
      const materialFields = [
        hero.material1, hero.material2, hero.material3, hero.material4,
        hero.material5, hero.material6, hero.material7, hero.material8,
        hero.material9, hero.material10, hero.material11
      ];

      const matchesSearch = [hero.item, hero.illustrate, ...materialFields]
        .some(field => String(field || "").toLowerCase().includes(keyword));

      const matchesPromotion = activeFilters.promotion
        ? (hero.sort === activeFilters.promotion)
        : true;

      const matchesAttr = activeFilters.attr
        ? (hero.illustrate && String(hero.illustrate).includes(activeFilters.attr))
        : true;

      return matchesSearch && matchesPromotion && matchesAttr;
    });

    lastFilteredData = filtered;
    // 3. 過濾完後將資料交給 pager，pager 會自動重置頁碼並觸發 applyLayout()
    pager.setData(lastFilteredData);

  }

  // 4. 修改 applyLayout 接收分頁後的資料
  function applyLayout(dataToRender = lastFilteredData) {
    if (resizeFlag) {
      renderCards(dataToRender);
      if (tableContainer) tableContainer.style.display = 'none';
      if (cardContainer) cardContainer.style.display = 'flex';
    } else {
      renderTable(dataToRender);
      if (tableContainer) {
        tableContainer.style.display = 'block';
        tableContainer.style.width = '100%';
      }
      const table = document.getElementById("heroes-table");
      if (table) {
        table.style.display = 'table';
        table.style.width = '100%';
      }
      if (cardContainer) cardContainer.style.display = 'none';
    }
  }

  const clearBtn = document.getElementById('clearFilters');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      activeFilters.promotion = null;
      activeFilters.attr = null;
      filterButtons.forEach(btn => btn.classList.remove('active'));
      applyFilters();
    });
  }

  // === 產生表格 ===
  function renderTable(data) {
    const tbody = document.querySelector('#heroes-table tbody');
    if (!tbody) return;
    tbody.innerHTML = '';
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding: 20px;">找不到符合條件的飾品</td></tr>';
      return;
    }

    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";
    const fragment = document.createDocumentFragment();

    data.forEach(hero => {
      const tr = document.createElement('tr');
      const imgTd = document.createElement('td');
      imgTd.style.cssText = 'width:50px; height:50px; text-align:center; vertical-align:middle;';
      
      if (hero.item) {
        const img = document.createElement('img');
        const basePath = `../pic/accessories/${hero.item}`;
        const extensions = ['.png'];
        let attempt = 0;
        img.src = basePath + extensions[attempt];
        img.style.cssText = 'width:40px; height:40px; object-fit:contain; display:block; margin:0 auto; background:var(--surface-2); border-radius:4px; border:1px solid var(--border);';
        img.onerror = () => {
          attempt++;
          if (attempt < extensions.length) {
            img.src = basePath + extensions[attempt];
          } else {
            imgTd.textContent = '-';
          }
        };
        imgTd.appendChild(img);
      } else {
        imgTd.textContent = '-';
      }
      tr.appendChild(imgTd);

      const fields = ['item', 'lv', 'property1', 'property2', 'durability', 'illustrate'];
      fields.forEach(field => {
        const td = document.createElement('td');
        if (field === 'item') td.classList.add('table-title-cell');
        let value = getVal(hero[field]);
        const highlightKey = activeFilters.attr || keyword;

        if (field === 'illustrate') {
          const specialRegex = /\^&([\s\S]*?)&\^/g;
          if (String(value).includes('^&') && String(value).includes('&^')) {
            value = String(value).replace(specialRegex, '<span class="keyword-link">$1</span>');
          }
          if (highlightKey && value !== "-") {
            const hRegex = new RegExp(`(${highlightKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
            value = String(value).replace(hRegex, '<span class="highlight">$1</span>');
          }
          td.innerHTML = String(value).replace(/\n/g, '<br>');
          td.querySelectorAll('.keyword-link').forEach(link => {
            link.addEventListener('click', (e) => {
              e.stopPropagation();
              showGainModal(hero, link.textContent);
            });
          });
        } else {
          if (highlightKey && value !== "-" && String(value).toLowerCase().includes(highlightKey.toLowerCase())) {
            const regex = new RegExp(`(${highlightKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
            td.innerHTML = String(value).replace(regex, '<span class="highlight">$1</span>').replace(/\n/g, '<br>');
          } else {
            td.innerHTML = String(value).replace(/\n/g, '<br>');
          }
        }
        tr.appendChild(td);
      });
      // 飾品有名稱就允許開啟 MODELBOX，實穿照片不依賴製作材料欄位。
      if (hero.item) {
          tr.style.cursor = 'pointer';
          tr.addEventListener('click', () => showDetailModal(hero, hero.item));
      }
      fragment.appendChild(tr);
    });
    tbody.appendChild(fragment);
  }

  // === 產生卡片 (手機版) ===
  function renderCards(data) {
    if (!cardContainer) return;
    cardContainer.innerHTML = '';
    if (data.length === 0) {
      cardContainer.innerHTML = '<p style="text-align:center; padding: 20px; color: var(--text-3);">找不到符合條件的飾品</p>';
      return;
    }

    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";
    const highlightKey = activeFilters.attr || keyword;
    const fragment = document.createDocumentFragment();

    data.forEach(hero => {
      const card = document.createElement('div');
      card.className = 'card-item';
      
      const highlight = (text) => {
        if (!highlightKey || text === "-") return text;
        const regex = new RegExp(`(${highlightKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        return String(text).replace(regex, '<span class="highlight">$1</span>');
      };

      const cardHeader = document.createElement('div');
      cardHeader.className = 'card-header';

      const img = document.createElement('img');
      img.className = 'card-icon';
      const basePath = `/mo_data/pic/accessories/${hero.item}`;
      const extensions = ['.png', '.bmp', '.jpg'];
      let attempt = 0;
      img.src = basePath + extensions[attempt];
      img.onerror = () => {
        attempt++;
        if (attempt < extensions.length) {
          img.src = basePath + extensions[attempt];
        } else {
          img.style.display = 'none';
          const noImgSpan = document.createElement('span');
          noImgSpan.textContent = '-';
          noImgSpan.style.cssText = 'width:50px; height:50px; display:flex; align-items:center; justify-content:center; background:var(--surface-2); border-radius:4px; border:1px solid var(--border); font-weight:bold; color: var(--text-3);';
          cardHeader.insertBefore(noImgSpan, img);
        }
      };

      const title = document.createElement('h3');
      title.className = 'card-title';
      title.innerHTML = highlight(getVal(hero.item));

      cardHeader.appendChild(img);
      cardHeader.appendChild(title);

      const rawIllustrate = hero.illustrate ? String(hero.illustrate).replace(/\^&|&\^/g, "") : "";
      const cleanIllustrate = getVal(rawIllustrate);
      const isLongDesc = cleanIllustrate.length > 50;
      const hasGain = hero.gain && String(hero.gain).trim() !== "";
      const hasMaterials = hero.material1 && String(hero.material1).trim() !== "" && hero.material1 !== null;
      
      // 飾品有名稱就允許開啟 MODELBOX，讓沒有材料但有實穿照片的資料也能查看。
      const shouldBeClickable = Boolean(hero.item) || isLongDesc || hasGain || hasMaterials;

      const cardBody = document.createElement('div');
      cardBody.className = 'card-body';
      cardBody.innerHTML = `
        <p><strong>等級：</strong>${getVal(hero.lv)}</p>
        <p><strong>防禦力：</strong>${getVal(hero.property1)}</p>
        <p><strong>閃避值：</strong>${getVal(hero.property2)}</p>
        <p><strong>耐用度：</strong>${getVal(hero.durability)}</p>
        <p><strong>說明：</strong>${highlight(cleanIllustrate.substring(0, 50))}${isLongDesc ? '...' : ''}</p>
        ${shouldBeClickable ? `<p style="text-align:right; color:var(--accent); font-size:12px; margin-top:5px;">${hasMaterials ? '查看製作配方' : '查看詳細資訊'} ▾</p>` : ''}
      `;

      card.appendChild(cardHeader);
      card.appendChild(cardBody);

      if (shouldBeClickable) {
          card.style.cursor = 'pointer';
          card.addEventListener('click', () => {
              showDetailModal(hero, hero.item);
          });
      }

      fragment.appendChild(card);
    });
    cardContainer.appendChild(fragment);
  }

  // === Modal 1: 完整資訊 (手機版點擊卡片 或 電腦版點擊行) ===
  function showDetailModal(equip, titleName) {
    if (!modalContent) return;
    const itemName = getVal(titleName);
    const itemIconHTML = equip.item
      ? `<div class="modal-item-icon-wrap">
           <img class="modal-item-icon" src="/mo_data/pic/accessories/${equip.item}.png" alt="${itemName}" onerror="this.parentElement.classList.add('is-empty'); this.remove();">
           <span class="modal-item-icon-fallback">無圖示</span>
         </div>`
      : '';

    // 製作材料 HTML
    const materialsHTML = [1, 2, 3, 4, 5]
      .map(num => (equip[`material${num}`] && String(equip[`material${num}`]).trim() !== "" && equip[`material${num}`] !== null) 
        ? `<p><strong>材料 ${num}：</strong>${equip[`material${num}`]}</p>` : '')
      .join('');

    const illustrateHTML = `
      <div class="hero-column-base hero-column-details accessory-description-panel">
        <h3 class="modal-sub-title">完整說明</h3>
        <p style="font-size: 16px; line-height: 1.6;">
          ${getVal(equip.illustrate).replace(/\^&|&\^/g, "").replace(/\n/g, "<br>")}
        </p>
      </div>
    `;

    const gainHTML = (equip.gain && String(equip.gain).trim() !== "")
      ? `<div class="hero-column-base hero-column-details" style="grid-column: span 2; border-top: 1px solid var(--border-separator); padding-top: 10px;">
           <h3 class="modal-sub-title">詳細效果</h3>
           <p style="font-size: 16px; line-height: 1.8;">
             ${String(equip.gain).replace(/\n/g, "<br>")}
           </p>
         </div>`
      : "";

    const photoItemName = equip.item || titleName || '';
    const encodePathPart = value => encodeURIComponent(String(value || '').trim());
    const accessoryPhotoHTML = photoItemName
      ? `
        <div class="accessory-photo-grid" id="accessory-photo-grid">
          ${[1, 2, 3].map(index => `
            <figure class="equipment-photo-card accessory-photo-card" data-photo-card="${index}">
              <figcaption>照片 ${index}</figcaption>
              <img data-accessory-photo="${index}" data-photo-src="/mo_data/pic/model_photos/accessories/${encodePathPart(photoItemName)}_實穿_${index}.png" alt="${itemName} 實穿照片 ${index}">
            </figure>
          `).join('')}
        </div>
        <div class="equipment-photo-empty-state" id="accessory-photo-empty">尚未建立實穿照片。</div>
      `
      : `<div class="equipment-photo-empty-state">尚未建立實穿照片。</div>`;

    modalContent.innerHTML = `
      <div class="modal-item-header">
        ${itemIconHTML}
        <h2 class="hero-name">${itemName}</h2>
      </div>
      <div class="equipment-detail-shell">
        <div class="equipment-detail-tabs" role="tablist" aria-label="飾品詳細資訊">
          <button type="button" class="equipment-detail-tab active" data-accessory-tab="basic" role="tab" aria-selected="true">基本資訊</button>
          <button type="button" class="equipment-detail-tab" data-accessory-tab="model" role="tab" aria-selected="false">實穿外觀</button>
        </div>
        <div class="equipment-detail-panels">
          <section class="equipment-detail-panel active" data-accessory-panel="basic" role="tabpanel">
            <div class="hero-details-container">
              <div class="hero-column-base hero-column">
                <h3 class="modal-sub-title">基礎數值</h3>
                <p><strong>等級：</strong>${getVal(equip.lv)}</p>
                <p><strong>防禦：</strong>${getVal(equip.property1)}</p>
                <p><strong>閃避：</strong>${getVal(equip.property2)}</p>
                <p><strong>耐用：</strong>${getVal(equip.durability)}</p>
              </div>
              <div class="hero-column-base hero-column">
                <h3 class="modal-sub-title">製作材料(需配方書)</h3>
                ${materialsHTML || '<p>暫無材料資訊</p>'}
              </div>
              ${illustrateHTML}
              ${gainHTML}
            </div>
          </section>
          <section class="equipment-detail-panel" data-accessory-panel="model" role="tabpanel" hidden>
            ${accessoryPhotoHTML}
          </section>
        </div>
      </div>
    `;

    const detailTabs = modalContent.querySelectorAll('[data-accessory-tab]');
    const detailPanels = modalContent.querySelectorAll('[data-accessory-panel]');
    detailTabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.accessoryTab;
        detailTabs.forEach(button => {
          const isActive = button === tab;
          button.classList.toggle('active', isActive);
          button.setAttribute('aria-selected', String(isActive));
        });
        detailPanels.forEach(panel => {
          const isActive = panel.dataset.accessoryPanel === target;
          panel.classList.toggle('active', isActive);
          panel.hidden = !isActive;
        });
      });
    });

    const photoGrid = modalContent.querySelector('#accessory-photo-grid');
    const emptyPhotoState = modalContent.querySelector('#accessory-photo-empty');
    const photoImages = modalContent.querySelectorAll('[data-accessory-photo]');
    photoImages.forEach(image => {
      image.addEventListener('load', () => {
        image.closest('.accessory-photo-card')?.classList.add('is-loaded');
        if (emptyPhotoState) emptyPhotoState.hidden = true;
      });
      image.addEventListener('error', () => {
        image.closest('.accessory-photo-card')?.remove();
        if (photoGrid && photoGrid.querySelector('[data-accessory-photo]') === null && emptyPhotoState) {
          emptyPhotoState.hidden = false;
        }
      });
      image.src = image.dataset.photoSrc;
    });
    openModal();
  }

  // === Modal 2: 詳細效果 (電腦版點擊連結) ===
  function showGainModal(equip, effectName) {
    if (!modalContent) return;
    const gainContent = (equip.gain && String(equip.gain).trim() !== "")
      ? `<div class="hero-column-accessories-details">
           <p style="font-size: 16px; line-height: 1.8; padding-top: 10px;">
             ${String(equip.gain).replace(/\n/g, "<br>")}
           </p>
         </div>`
      : `<div class="hero-column-accessories-details"><p>暫無詳細效果說明。</p></div>`;

    modalContent.innerHTML = `
      <h2 class="hero-name">${getVal(effectName)} 詳情</h2>
      <div class="hero-details-container" style="justify-content: center;">
        ${gainContent}
      </div>
    `;
    openModal();
  }

  function openModal() {
    modalOverlay.style.display = "block";
    modalBox.style.display = "block";
    document.body.style.overflow = "hidden";
    setTimeout(() => {
      modalBox.scrollTop = 0;
    }, 0);
  }

  function closeModal() {
    modalOverlay.style.display = "none";
    modalBox.style.display = "none";
    document.body.style.overflow = "";// 🚀 關鍵修改：解鎖底層背景滾動
  }
  if (closeModalBtn) closeModalBtn.addEventListener("click", closeModal);
  if (modalOverlay) modalOverlay.addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });
  document.querySelectorAll('.accordion-header').forEach(header => {
    header.addEventListener('click', () => header.parentElement.classList.toggle('collapsed'));
  });
});
