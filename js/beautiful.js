import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

document.addEventListener("DOMContentLoaded", async () => {
  let heroesData = [];
  let lastFilteredData = [];
  let activeFilter = null;
  let searchTimer = null;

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
      .from('beautiful')
      .select('*')
      .order('sort_id', { ascending: true });

    if (error) throw error;

    heroesData = data || [];
    applyFilters();
    // 網址帶 ?name=名稱（分享出來的彈窗網址）：直接打開那一筆（電腦版表格本身點了不會開，所以在這裡開）
    const urlName = (new URLSearchParams(location.search).get('name') || '').trim();
    const urlHit = urlName && heroesData.find((h) => String(h.beauty_id || '').trim() === urlName);
    if (urlHit) setTimeout(() => showDetailModal(urlHit), 0); // 等下面的彈窗元素宣告完再開
  } catch (error) {
    console.error('載入資料錯誤:', error);
    const tbody = document.querySelector('#heroes-table tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</td></tr>';
  }

  // === 搜尋框（防抖）===
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => applyFilters(), 200);
    });
  }

  // === 篩選按鈕 ===
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const type = btn.dataset.type;
      const value = btn.dataset.value;
      activeFilter = { type, value };

      applyFilters();
    });
  });

  // === 清除篩選 ===
  document.getElementById('clearFilters').addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    activeFilter = null;
    document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
    applyFilters();
  });

  // === 綜合篩選 ===
  function applyFilters() {
    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";

    const filtered = heroesData.filter(hero => {
      const targetFields = [
        hero.beauty_id,
        hero.type,
        hero.material1,
        hero.material2,
        hero.material3,
        hero.material4,
        hero.material5
      ].join(' ').toLowerCase();
      const matchesKeyword = targetFields.includes(keyword);

      const matchesFilter = !activeFilter || (
        activeFilter.type === "promotion" && hero.type === activeFilter.value
      );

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

  // === 產生表格 (電腦版) ===
  function renderTable(data) {
    const tbody = document.querySelector('#heroes-table tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";

    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8">找不到符合條件的資料</td></tr>';
      return;
    }

    // 🚀 設定表格欄位寬度
    const table = document.getElementById('heroes-table');
    if (table && !table.querySelector('colgroup')) {
      const colgroup = document.createElement('colgroup');
      colgroup.innerHTML = `
        <col style="width: 50px;">
        <col style="width: 120px;">
        <col style="width: 100px;">
        <col style="width: 130px;">
        <col style="width: 130px;">
        <col style="width: 130px;">
        <col style="width: 130px;">
        <col style="width: 130px;">
      `;
      table.insertBefore(colgroup, table.firstChild);
    }

    const fragment = document.createDocumentFragment();

    data.forEach(hero => {
      const tr = document.createElement('tr');

      // 圖片
      const imgTd = document.createElement('td');
      imgTd.style.textAlign = 'center';

      const img = document.createElement('img');
      img.loading = "lazy"; // 捲到附近才下載
      const basePath = `/mo_data/pic/beautiful/${hero.beauty_id}`;
      const extensions = ['.png'];
      let attempt = 0;

      img.src = basePath + extensions[attempt];
      img.style.width = '40px';
      img.style.height = '40px';
      img.style.objectFit = 'contain';
      img.style.display = 'block';
      img.style.margin = '0 auto';
      img.style.borderRadius = '4px';

      img.onerror = () => {
        attempt++;
        if (attempt < extensions.length) {
          img.src = basePath + extensions[attempt];
        } else {
          imgTd.textContent = '—';
        }
      };
      imgTd.appendChild(img);
      tr.appendChild(imgTd);

      const fields = ['beauty_id', 'type', 'material1', 'material2', 'material3', 'material4', 'material5'];
      fields.forEach(field => {
        const td = document.createElement('td');
        if (field === 'beauty_id') td.classList.add('table-title-cell');
        const value = hero[field] !== undefined ? String(hero[field]) : '';
        const htmlValue = value.replace(/\n/g, '<br>');

        if (keyword && value.toLowerCase().includes(keyword)) {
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

  // === 產生卡片 (手機版) ===
  function renderCards(data) {
    if (!cardContainer) return;
    cardContainer.innerHTML = '';

    if (data.length === 0) {
      cardContainer.innerHTML = '<p style="text-align:center; padding: 20px; color: #999;">找不到符合條件的資料</p>';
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
      cardHeader.style.borderBottom = '1px solid var(--border-separator)';

      const img = document.createElement('img');
      img.loading = "lazy"; // 捲到附近才下載
      const basePath = `/mo_data/pic/beautiful/${hero.beauty_id}`;
      const extensions = ['.png'];
      let attempt = 0;
      img.src = basePath + extensions[attempt];
      img.style.width = '40px';
      img.style.height = '40px';
      img.style.objectFit = 'contain';
      img.onerror = () => {
        attempt++;
        if (attempt < extensions.length) {
          img.src = basePath + extensions[attempt];
        } else {
          img.style.display = 'none';
        }
      };

      const title = document.createElement('h3');
      title.style.margin = '0';
      title.style.fontSize = '1.1rem';
      title.style.color = 'var(--primary-blue)';
      title.style.borderBottom = 'none';
      title.style.textAlign = 'left';
      title.innerHTML = highlight(hero.beauty_id);

      cardHeader.appendChild(img);
      cardHeader.appendChild(title);

      const cardBody = document.createElement('div');
      cardBody.style.fontSize = '14px';
      cardBody.style.lineHeight = '1.6';
      cardBody.innerHTML = `
        <p><strong>種類：</strong>${hero.type}</p>
        <p><strong>材料：</strong>點擊查看詳情</p>
        <p style="text-align:right; color:var(--primary-blue); font-size:12px; margin-top:5px;">查看所需材料 ▾</p>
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
    for (let i = 1; i <= 5; i++) {
      const mat = hero[`material${i}`];
      if (mat && mat.trim() !== "" && mat !== "—") {
        materialsHTML += `<p><strong>材料 ${i}：</strong>${mat}</p>`;
      }
    }

    modalContent.innerHTML = `
      <h2 class="hero-name">${hero.beauty_id}</h2>
      <div class="hero-column-details" style="padding: 20px;">
        <h3 style="margin-top:0; color:var(--primary-blue); border-bottom:1px solid var(--border-separator); padding-bottom:8px;">所需材料</h3>
        <div style="font-size: 16px; line-height: 2; color: var(--text-main);">
          ${materialsHTML || '<p>無材料需求</p>'}
        </div>
      </div>
    `;
    openModal(hero.beauty_id);
  }

  function openModal(name) {
    MoModal.open({ name });
    if (modalBox) modalBox.scrollTop = 0;
  }

  function closeModal() {
    MoModal.close();
  }


  // === Accordion ===
  document.querySelectorAll('.accordion-header').forEach(header => {
    header.addEventListener('click', () => header.parentElement.classList.toggle('collapsed'));
  });
});
