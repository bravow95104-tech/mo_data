import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

document.addEventListener("DOMContentLoaded", async () => {
  let heroesData = [];
  let lastFilteredData = [];
  let activeFilters = {};  // 🔹記錄目前的篩選條件（每一列各一個：種類 promotion、效果 sort）
  let searchTimer = null;  // ✅ 防抖用變數

  const heroesTable = document.getElementById('heroes-table');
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
      .from('medicine')
      .select('*')
      .order('sort_id', { ascending: true });

    if (error) throw error;

    // ✅ 預先篩出 class = "藥品"
    heroesData = (data || []).filter(item => item.class === "藥品");
    applyFilters();
    // 網址帶 ?name=名稱（分享出來的彈窗網址）：直接打開那一筆（電腦版表格本身點了不會開，所以在這裡開）
    const urlName = (new URLSearchParams(location.search).get('name') || '').trim();
    const urlHit = urlName && heroesData.find((h) => String(h.item || '').trim() === urlName);
    if (urlHit) setTimeout(() => showDetailModal(urlHit), 0); // 等下面的彈窗元素宣告完再開
  } catch (error) {
    console.error('載入藥品資料錯誤:', error);
    const tbody = document.querySelector('#heroes-table tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="9" class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</td></tr>';
    if (cardContainer) cardContainer.innerHTML = `<p class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</p>`;
  }

  // === 搜尋框（防抖動版）===
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => applyFilters(), 200); // ✅ 停止輸入 0.2 秒後再篩選
    });
  }

  // === 篩選按鈕 ===
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.type;
      const value = btn.dataset.value;
      const wasActive = btn.classList.contains('active');
      // 同一列只能選一個；再點一次已選的就取消
      document.querySelectorAll(`.filter-btn[data-type="${type}"]`).forEach(b => b.classList.remove('active'));
      if (wasActive) {
        delete activeFilters[type];
      } else {
        btn.classList.add('active');
        activeFilters[type] = value;
      }

      applyFilters();
    });
  });

  // === 清除篩選 ===
  const clearBtn = document.getElementById('clearFilters');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      activeFilters = {};
      document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
      applyFilters();
    });
  }

  // === 綜合篩選 ===
  function applyFilters() {
    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";

    const filtered = heroesData.filter(hero => {
      // 🔹 搜尋條件
      const targetFields = [
        hero.job,
        hero.item,
        hero.sort,
        hero.lv,
        hero.illustrate
      ].join(' ').toLowerCase();
      const matchesKeyword = targetFields.includes(keyword);

      // 🔹 篩選條件
      const matchesFilter =
        (!activeFilters.promotion || hero.job === activeFilters.promotion) &&
        (!activeFilters.sort || hero.sort === activeFilters.sort);

      return matchesKeyword && matchesFilter;
    });

    lastFilteredData = filtered;
    applyLayout();
  }

  function applyLayout() {
    if (resizeFlag) {
      renderCards(lastFilteredData);
      if (heroesTable) heroesTable.style.display = 'none';
      if (cardContainer) cardContainer.style.display = 'flex';
    } else {
      renderTable(lastFilteredData);
      if (heroesTable) heroesTable.style.display = 'table';
      if (cardContainer) cardContainer.style.display = 'none';
    }
  }

  // === 產生表格（電腦版）===
  function renderTable(data) {
    const tbody = document.querySelector('#heroes-table tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";

    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9">找不到符合條件的藥品</td></tr>';
      return;
    }

    const fragment = document.createDocumentFragment();

    data.forEach(hero => {
      const tr = document.createElement('tr');

      // === 圖片 ===
      const imgTd = document.createElement('td');
      imgTd.style.width = '50px';
      imgTd.style.textAlign = 'center';

      if (hero.item) {
        const img = document.createElement('img');
        img.loading = "lazy"; // 捲到附近才下載
        const basePath = `/mo_data/pic/medicine/${hero.item}`;
        const extensions = ['.png'];
        let attempt = 0;

        const tryLoad = () => {
          img.src = basePath + extensions[attempt];
          img.onerror = () => {
            attempt++;
            if (attempt < extensions.length) tryLoad();
            else imgTd.textContent = '—';
          };
        };
        img.style.width = '40px';
        img.style.height = '40px';
        img.style.objectFit = 'contain';
        tryLoad();
        imgTd.appendChild(img);
      } else {
        imgTd.textContent = '—';
      }
      tr.appendChild(imgTd);

      // === 其他欄位 ===
      const fields = [
        'item', 'lv', 'material1', 'material2', 'material3', 'material4', 'material5', 'illustrate'
      ];

      fields.forEach(field => {
        const td = document.createElement('td');
        if (field === 'item') td.classList.add('table-title-cell');
        let rawValue = hero[field];
        // 🔹 處理 null, undefined 或空字串
        if (rawValue === null || rawValue === undefined || String(rawValue).trim() === "") {
          rawValue = "-";
        }
        const value = String(rawValue);
        const htmlValue = value.replace(/\n/g, '<br>');

        if (keyword && value !== "-" && value.toLowerCase().includes(keyword)) {
          const regex = new RegExp(`(${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
          td.innerHTML = htmlValue.replace(regex, '<span class="highlight">$1</span>');
        } else {
          td.innerHTML = htmlValue;
        }
        tr.appendChild(td);
      });

      fragment.appendChild(tr);
    });

    tbody.appendChild(fragment);
  }

  // === 產生卡片（手機版）===
  function renderCards(data) {
    if (!cardContainer) return;
    cardContainer.innerHTML = '';

    if (data.length === 0) {
      cardContainer.innerHTML = '<p style="text-align:center; padding: 20px; color: var(--text-3);">找不到符合條件的藥品</p>';
      return;
    }

    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";
    const fragment = document.createDocumentFragment();

    data.forEach(hero => {
      const card = document.createElement('div');
      card.className = 'card-item';
      card.style.cursor = 'pointer';
      card.onclick = () => showDetailModal(hero);

      const highlight = (text) => {
        if (!keyword) return text;
        const regex = new RegExp(`(${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
        return String(text).replace(regex, '<span class="highlight">$1</span>');
      };

      const cardHeader = document.createElement('div');
      cardHeader.style.display = 'flex';
      cardHeader.style.alignItems = 'center';
      cardHeader.style.gap = '10px';
      cardHeader.style.marginBottom = '10px';
      cardHeader.style.paddingBottom = '8px';
      cardHeader.style.borderBottom = '1px solid var(--border)';

      const img = document.createElement('img');
      img.loading = "lazy"; // 捲到附近才下載
      const basePath = `../pic/medicine/${hero.item}`;
      const extensions = ['.png'];
      let attempt = 0;
      const tryLoadImg = () => {
        img.src = basePath + extensions[attempt];
        img.onerror = () => {
          attempt++;
          if (attempt < extensions.length) tryLoadImg();
          else img.style.display = 'none';
        };
      };
      img.style.width = '40px';
      img.style.height = '40px';
      img.style.objectFit = 'contain';
      if (hero.item) tryLoadImg();

      const title = document.createElement('h3');
      title.style.margin = '0';
      title.style.fontSize = '1.1rem';
      title.style.color = 'var(--accent)';
      title.style.borderBottom = 'none';
      title.style.textAlign = 'left';
      title.innerHTML = highlight(hero.item || '');

      cardHeader.appendChild(img);
      cardHeader.appendChild(title);

      const cardBody = document.createElement('div');
      cardBody.style.fontSize = '14px';
      cardBody.style.lineHeight = '1.6';
      
      // 處理卡片內的 NULL 顯示
      const getVal = (v) => (v === null || v === undefined || String(v).trim() === "") ? "-" : v;
      
      cardBody.innerHTML = `
        <p><strong>等級：</strong>${highlight(getVal(hero.lv))}</p>
        <p><strong>說明：</strong>${highlight(getVal(hero.illustrate))}</p>
        <p style="text-align:right; color:var(--accent); font-size:12px; margin-top:5px;">查看所需材料 ▾</p>
      `;

      card.appendChild(cardHeader);
      card.appendChild(cardBody);
      fragment.appendChild(card);
    });

    cardContainer.appendChild(fragment);
  }

  // === Modal 控制 ===
  const modalOverlay = document.getElementById('modalOverlay');
  const modalBox = document.getElementById('modalBox');
  const modalContent = document.getElementById('modalContent');
  const closeBtn = document.querySelector('.close-btn');

  function showDetailModal(hero) {
    if (!modalContent) return;

    let materialsHTML = '';
    const getVal = (v) => (v === null || v === undefined || String(v).trim() === "") ? "-" : v;

    for (let i = 1; i <= 5; i++) {
      const mat = hero[`material${i}`];
      if (mat && mat.trim() !== "" && mat !== "—" && mat !== "-") {
        materialsHTML += `<p><strong>材料 ${i}：</strong>${mat}</p>`;
      }
    }

    modalContent.innerHTML = `
      <h2 class="hero-name">${getVal(hero.item)}</h2>
      <div class="hero-column-details" style="padding: 20px; border-radius:8px;">
        <h3 class="modal-sub-title">所需材料 (個 / 組)</h3>
        <div style="font-size: 16px; line-height: 2;">
          ${materialsHTML || '<p>無材料需求</p>'}
        </div>
      </div>
    `;
    openModal(hero.item);
    import('/mo_data/js/obtain.js').then((m) => m.appendObtain(modalContent.querySelector('.hero-column-details'), hero.item, { plain: true }));
  }

  function openModal(name) {
    MoModal.open({ name });
    if (modalBox) modalBox.scrollTop = 0;
  }

  function closeModal() {
    MoModal.close();
  }


  // === Accordion 展開／收合 ===
  document.querySelectorAll('.accordion-header').forEach(header => {
    header.addEventListener('click', () => {
      const accordion = header.parentElement;
      accordion.classList.toggle('collapsed');
    });
  });
});
