import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { updateFilterButtons } from '/mo_data/js/filter-facets.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

document.addEventListener("DOMContentLoaded", async () => {
  let heroesData = [];
  let gloryDropData = []; // 🚀 新增：存放光輝掉落資料
  let sortConfig = { key: null, direction: "asc" }; // 記錄排序狀態
  let lastFilteredData = [];
  let gloryDropPlayerData = [];
  let heroCardDropMaps = {}; // 英雄名 → [{ map, zone }]（地圖區域掉落表）
  let heroCardWorldTiers = {}; // 英雄名 → [[min_lv, max_lv]]（世界掉落）

  // 🔹 輔助函式：處理 NULL 值 (確保回傳皆為字串)
  const getVal = (v) => (v === null || v === undefined || String(v).trim() === "" || String(v) === "null") ? "" : String(v);

  // === 判斷斷點是否在768以下 ===
  function isBreakpointBelow768() {
    return window.innerWidth <= 768;
  }
  let resizeFlag = isBreakpointBelow768();
  let resizeTimeout = null;

  // 隨時監聽窗口大小變化 (使用節流避免過度重排)
  window.addEventListener("resize", () => {
    if (resizeTimeout) clearTimeout(resizeTimeout);

    resizeTimeout = setTimeout(() => {
      const isBelowNow = isBreakpointBelow768();

      if (isBelowNow !== resizeFlag) {
        resizeFlag = isBelowNow;
        requestAnimationFrame(applyLayout);
      }
    }, 150);
  });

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
// --- 裝備卡、光輝連結：卡名連到裝備卡頁並打開那張卡；光輝連到地圖清單、只列出掉這個光輝的地圖 ---
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
// 同名的裝備卡（例如雲霄、碧霄的金蛟剪卡）：用專屬英雄判斷是哪一張，連結用「卡名_屬性」（跟圖檔檔名一樣）
let cardsByName = new Map();
function cardOf(name, heroName) {
  const list = cardsByName.get(String(name || '').trim()) || [];
  return list.find(c => String(c.hero_name || '').split('、').map(s => s.trim()).includes(String(heroName || '').trim())) || list[0];
}
function cardLink(name, label = name, heroName = '') {
  const n = String(name || '').trim();
  if (!n) return label || '';
  const same = cardsByName.get(n) || [];
  const key = same.length > 1 && heroName ? `${n}_${cardOf(n, heroName).card_property}` : n;
  return `<a href="../card/card-equip.html?card=${encodeURIComponent(key)}" class="hero-link" title="查看裝備卡「${escAttr(n)}」">${label}</a>`;
}
function gloryLink(name, label = name) {
  const n = String(name || '').trim();
  if (!n) return label || '';
  return `<a href="../map/detailed_map.html?glory=${encodeURIComponent(n)}" class="hero-link" title="查看掉落「${escAttr(n)}」的地圖">${label}</a>`;
}
const LINK_FIELDS = { equipment_new: cardLink, equipment_old: cardLink, glory: gloryLink };

  // === 動態新增排序箭頭 (最終修正版) ===
  document.querySelectorAll("th.sortable").forEach((th) => {
    // 防止重複執行
    if (th.querySelector(".th-flex-container")) return;

    const flexContainer = document.createElement("div");
    flexContainer.className = "th-flex-container";

    const textWrapper = document.createElement("span");
    textWrapper.className = "th-text-wrapper";

    // 將現有內容移入 textWrapper
    while (th.firstChild) {
      textWrapper.appendChild(th.firstChild);
    }

    // 建立箭頭容器
    const caretContainer = document.createElement("span");
    caretContainer.className = "sort-caret-container";
    caretContainer.innerHTML =
      '<span class="caret-up">▲</span><span class="caret-down">▼</span>';

    // 將文字和箭頭都放入 flex 總容器
    flexContainer.appendChild(textWrapper);
    flexContainer.appendChild(caretContainer);

    // 最後將總容器放回 th
    th.appendChild(flexContainer);
  });

  // === DOM 元素快取 ===
  const tableBody = document.querySelector("#heroes-table tbody");
  const searchInput = document.getElementById("searchInput");
  const clearFiltersBtn = document.getElementById("clearFilters");
  const modalOverlay = document.getElementById("modalOverlay");
  const modalBox = document.getElementById("modalBox");
  const modalContent = document.getElementById("modalContent");
  const closeModalBtn = document.querySelector("#modalBox .close-btn");
  const heroesTableContainer = document.getElementById("hero-table-container");
  const heroesCardContainer = document.getElementById("hero-card-container");


  // === 英雄卡掉落：地圖區域掉落表 drop_heroes ＋ 世界掉落 drop_card_hero ===
  async function loadHeroCardDrops() {
    const split = (v) => String(v || '').split(/[,，、\s]+/).map(x => x.trim()).filter(Boolean);
    try {
      const rows = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('map_zone_drops')
          .select('map_id, zone_name, sort_id, drop_heroes')
          .not('drop_heroes', 'is', null)
          .order('map_id').order('sort_id')
          .range(from, from + 999);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
      const maps = {};
      rows.forEach(r => split(r.drop_heroes).forEach(name => {
        const list = (maps[name] = maps[name] || []);
        if (!list.some(x => x.map === r.map_id && x.zone === r.zone_name)) list.push({ map: r.map_id, zone: r.zone_name });
      }));
      heroCardDropMaps = maps;
    } catch (e) { console.warn('英雄卡掉落地圖讀取失敗', e); }
    try {
      const { data, error } = await supabase.from('world_drop_tiers').select('min_lv, max_lv, drop_card_hero').order('min_lv');
      if (error) throw error;
      const tiers = {};
      (data || []).forEach(r => split(r.drop_card_hero).forEach(name => {
        const list = (tiers[name] = tiers[name] || []);
        const last = list[list.length - 1];
        if (last && Number(r.min_lv) === last[1] + 1) last[1] = Number(r.max_lv); // 相連的等級段合併
        else list.push([Number(r.min_lv), Number(r.max_lv)]);
      }));
      heroCardWorldTiers = tiers;
    } catch (e) { console.warn('英雄卡世界掉落讀取失敗', e); }
  }

  function heroCardDropHtml(name) {
    const key = String(name || '').trim();
    const maps = heroCardDropMaps[key] || [];
    const tiers = heroCardWorldTiers[key] || [];
    const mapHtml = maps.map(({ map, zone }) => {
      const link = `<a href="../map/detailed_map.html?map=${encodeURIComponent(map)}" class="hero-link">${map}</a>`;
      return zone && zone !== '全區' ? `${link}（${zone}）` : link;
    }).join('、');
    const tierHtml = tiers.map(([a, b]) => `Lv ${a}~${b}`).join('、');
    return `
          <hr style="margin: 20px 0; border: 0; border-top: 1px solid var(--border-separator);">
          <p><strong>英雄卡掉落：</strong>${mapHtml || '-'}</p>
          ${tierHtml ? `<p><strong>英雄卡世界掉落：</strong>${tierHtml}</p>` : ''}`;
  }

  // === 1. 從 Supabase 載入資料 ===
  async function loadData() {
  try {
    const heroDropsReady = loadHeroCardDrops();
    // 🚀 1. 併行讀取 heroes, glory_drop, glory_drop_player 以及 card_equip
    const [heroesRes, gloryRes, gloryPlayerRes, cardEquipRes] = await Promise.all([
      supabase.from('heroes').select('*').order('sort_id', { ascending: true }),
      supabase.from('glory_drop').select('*'),
      supabase.from('glory_drop_player').select('*'),
      supabase.from('card_equip').select('card_id, card_property, card_data, nemultiplier, hero_name') // 讀取卡片表
    ]);
    await heroDropsReady; // 英雄卡掉落（失敗也不影響英雄清單）

    if (heroesRes.error) throw heroesRes.error;
    if (gloryRes.error) throw gloryRes.error;
    if (gloryPlayerRes.error) throw gloryPlayerRes.error;
    if (cardEquipRes.error) throw cardEquipRes.error;

    // 🚀 2. 將 card_equip 建立成 Fast Lookup Map
    cardsByName = new Map();
    (cardEquipRes.data || []).forEach(item => {
      const n = String(item.card_id || '').trim();
      if (!cardsByName.has(n)) cardsByName.set(n, []);
      cardsByName.get(n).push(item);
    });

    heroesData = (heroesRes.data || []).map(hero => ({
      ...hero,
      // 新專倍率以裝備卡資料為準（英雄表的這一欄是空的）
      new_multiplier: cardOf(hero.equipment_new, hero.name)?.nemultiplier || hero.new_multiplier,
      _searchStr: Object.values(hero)
        .map(v => String(getVal(v)).toLowerCase())
        .join(" ")
    }));
    
    gloryDropData = gloryRes.data || [];
    gloryDropPlayerData = gloryPlayerRes.data || [];

    // URL 參數邏輯保持不變...
    const urlParams = new URLSearchParams(window.location.search);
    const heroParam = urlParams.get('hero');
    if (heroParam && searchInput) {
      searchInput.value = heroParam;
      applyFilters(); 
      if (lastFilteredData.length > 0) {
        const matchedHero = lastFilteredData.find(h => h.name === heroParam);
        if (matchedHero) showDetailModal(matchedHero);
      }
    } else {
      applyFilters(); 
    }
  } catch (error) {
    console.error("載入雲端資料錯誤:", error);
    if (tableBody) tableBody.innerHTML = '<tr><td colspan="15" class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</td></tr>';
  }
}

  loadData();

  function applyFilters() {
    const keyword = searchInput.value.trim().toLowerCase();

    // A. 取得篩選條件
    const filters = {
      promotion: [],
      personality: [],
      traits: [],
      new_multiplier: [],
    };

    const filterButtons = document.querySelectorAll(".filter-btn");
    filterButtons.forEach((btn) => {
      if (!btn.classList.contains("active")) return;
      const type = btn.dataset.type;
      const val = btn.dataset.value;
      if (filters[type]) filters[type].push(val);
    });

    // B. filter
    // 使用預先產生的搜尋字串
    const searched = heroesData.filter((hero) => !keyword || hero._searchStr.includes(keyword));

    const matchFilters = (hero, filters) => {
      if (
        filters.promotion.length &&
        !filters.promotion.includes(hero.promotion)
      )
        return false;

      if (
        filters.personality.length &&
        !filters.personality.includes(hero.personality)
      )
        return false;

      if (
        filters.traits.length &&
        !filters.traits.includes(String(hero.traits))
      )
        return false;

      if (
        filters.new_multiplier.length &&
        !filters.new_multiplier.includes(hero.new_multiplier)
      )
        return false;

      return true;
    };

    // 按下去會沒有結果的按鈕變灰
    updateFilterButtons({
      buttons: filterButtons,
      rows: searched,
      filters,
      matches: matchFilters,
    });

    const filtered = searched.filter((hero) => matchFilters(hero, filters));

    // C. sort
    if (sortConfig.key) {
      filtered.sort((a, b) => {
        let A = a[sortConfig.key];
        let B = b[sortConfig.key];

        const nA = parseFloat(A);
        const nB = parseFloat(B);

        if (!isNaN(nA) && !isNaN(nB)) {
          A = nA;
          B = nB;
        } else {
          A = String(A || "").toLowerCase();
          B = String(B || "").toLowerCase();
        }

        if (A < B) return sortConfig.direction === "asc" ? -1 : 1;
        if (A > B) return sortConfig.direction === "asc" ? 1 : -1;
        return 0;
      });
    }

    // D. 存起來
    lastFilteredData = filtered;

    // E. 只在「資料真的改變」時 render
    applyLayout();
  }

  function applyLayout() {
    requestAnimationFrame(() => {
      if (resizeFlag) {
        if (heroesTableContainer) heroesTableContainer.style.display = "none";
        if (heroesCardContainer) heroesCardContainer.style.display = "flex";
        renderCard(lastFilteredData);
      } else {
        if (heroesTableContainer) heroesTableContainer.style.display = "block";
        if (heroesCardContainer) heroesCardContainer.style.display = "none";
        const table = document.getElementById("heroes-table");
        if (table) table.style.display = "table";
        renderTable(lastFilteredData);
      }
    });
  }

  // === 3. 渲染表格 ===
  function renderTable(data) {
    if (!tableBody) return;
    tableBody.innerHTML = "";

    const keyword = searchInput.value.trim().toLowerCase();
    const regex = keyword ? new RegExp(`(${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, "gi") : null;

    if (data.length === 0) {
      tableBody.innerHTML =
        '<tr><td colspan="15">找不到符合條件的英雄</td></tr>';
      return;
    }

    const fragment = document.createDocumentFragment();
    const fields = [
      "name", "glory", "promotion", "initial", "traits", "personality", "element",
      "str", "int", "vit", "agi", "luk", "aggression_before", "equipment_new", "equipment_old"
    ];

    data.forEach((hero, index) => {
      const tr = document.createElement("tr");
      tr.dataset.index = index; // 供事件委託使用
      
      let rowHTML = "";
      for (let i = 0; i < fields.length; i++) {
        const field = fields[i];
        const value = getVal(hero[field]);
        const cellClass = (field === 'name') ? ' class="table-title-cell"' : '';
        const shown = (regex && value.toLowerCase().includes(keyword))
          ? value.replace(regex, '<span class="highlight">$1</span>')
          : value;
        const linkFn = LINK_FIELDS[field];
        rowHTML += `<td${cellClass}>${linkFn && value ? linkFn(value, shown, hero.name) : shown}</td>`;
      }
      tr.innerHTML = rowHTML;
      fragment.appendChild(tr);
    });
    tableBody.appendChild(fragment);
  }

  // 使用事件委託處理表格點擊
  tableBody.addEventListener("click", (e) => {
    if (e.target.closest("a")) return; // 點的是裝備卡、光輝連結：照連結走，不開英雄視窗
    const tr = e.target.closest("tr");
    if (tr && tr.dataset.index !== undefined) {
      const hero = lastFilteredData[parseInt(tr.dataset.index)];
      if (hero) showDetailModal(hero);
    }
  });

  // === 渲染手機版卡片 (簡化版以提升效能) ===
  function renderCard(data) {
    if (!heroesCardContainer) return;
    heroesCardContainer.innerHTML = "";

    if (data.length === 0) {
      heroesCardContainer.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-muted);">找不到符合條件的英雄</p>';
      return;
    }

    const keyword = searchInput.value.trim().toLowerCase();
    const regex = keyword ? new RegExp(`(${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, "gi") : null;
    const fragment = document.createDocumentFragment();

    data.forEach((hero, index) => {
      const card = document.createElement("div");
      card.className = "hero-summary-card";
      card.dataset.index = index;
      
      const highlight = (text) => {
        if (!regex) return text;
        return String(text).replace(regex, '<span class="highlight">$1</span>');
      };

      card.innerHTML = `
        <div class="card-header">
          <span class="hero-name">${highlight(getVal(hero.name))}</span>
          <span class="hero-promotion">${getVal(hero.promotion)}</span>
        </div>
        <div class="card-body">
          <p><strong>光輝：</strong>${gloryLink(getVal(hero.glory), highlight(getVal(hero.glory)))}</p>
          <p><strong>個性：</strong>${getVal(hero.personality)} | <strong>屬性：</strong>${getVal(hero.element)}</p>
          <p><strong>素質：</strong>${getVal(hero.traits)} | <strong>初始：</strong>${getVal(hero.initial)}</p>
        </div>
        <div class="card-footer">
          <span>點擊查看詳細資訊 ▾</span>
        </div>
      `;
      fragment.appendChild(card);
    });
    heroesCardContainer.appendChild(fragment);
  }

  // 使用事件委託處理卡片點擊
  heroesCardContainer.addEventListener("click", (e) => {
    if (e.target.closest("a")) return;
    const card = e.target.closest(".hero-summary-card");
    if (card && card.dataset.index !== undefined) {
      const hero = lastFilteredData[parseInt(card.dataset.index)];
      if (hero) showDetailModal(hero);
    }
  });
  // === 4. 事件監聽 (搜尋、按鈕、排序) ===
  let searchDebounceTimer = null;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(applyFilters, 250);
  });

  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      btn.classList.toggle("active");
      applyFilters();
    });
  });

  document.querySelectorAll("th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const col = th.dataset.col;
      if (sortConfig.key === col) {
        sortConfig.direction = sortConfig.direction === "asc" ? "desc" : "asc";
      } else {
        sortConfig.key = col;
        sortConfig.direction = "desc";
      }

      document.querySelectorAll("th.sortable").forEach((el) => {
        el.classList.remove("sort-asc", "sort-desc");
      });
      th.classList.add(
        sortConfig.direction === "asc" ? "sort-asc" : "sort-desc",
      );

      applyFilters();
    });
  });

  clearFiltersBtn.addEventListener("click", () => {
    searchInput.value = "";
    sortConfig = { key: null, direction: "asc" };
    document
      .querySelectorAll(".filter-btn")
      .forEach((btn) => btn.classList.remove("active"));
    document
      .querySelectorAll("th.sortable")
      .forEach((el) => el.classList.remove("sort-asc", "sort-desc"));
    applyFilters();
  });

  // === 5. Modal 詳細視窗 ===
  function showDetailModal(hero) {
    const safeName = getVal(hero.name).replace(/[^\w\u4e00-\u9fa5]/g, "");

    function createImageWithFallbacks(basePath, altText) {
      const img = document.createElement("img");
      img.loading = "lazy"; // 捲到附近才下載
      img.alt = altText;
      img.src = basePath + ".png";
      img.onerror = () => {
         const extensions = ['.bmp', '.jpg'];
         let attempt = 0;
         const tryNext = () => {
            if (attempt < extensions.length) {
                img.src = basePath + extensions[attempt];
                attempt++;
            } else {
                img.style.display = "none";
            }
         };
         img.onerror = tryNext;
         tryNext();
      };
      
      img.onload = () => {
        if (MoModal.isOpen()) {
          modalBox.scrollTop = 0;
        }
      };
      return img;
    }

    // 🚀 關鍵邏輯：比對光輝掉落地區
    const matchedGlory = getVal(hero.glory);
    const fallHighAreas = gloryDropData
      .filter(g => g.more && String(g.more).includes(matchedGlory))
      .map(g => g.area)
      .join('、');
    
    const fallLowAreas = gloryDropData
      .filter(g => g.low && String(g.low).includes(matchedGlory))
      .map(g => g.area)
      .join('、');
    
    // 🚀 新增：比對玩家提供光輝掉落 (對應 drop_content 欄位，並取出 area)
    const fallPlayerAreas = gloryDropPlayerData
      .filter(g => g.drop_content && String(g.drop_content).includes(matchedGlory))
      .map(g => g.area)
      .join('、');

      // 1. 取得新專卡片資料 (card_equip)
const newEquipInfo = cardOf(hero.equipment_new, hero.name) || {};
// 組合 card_property + card_data
const newEquipAttr = [newEquipInfo.card_property,"+", newEquipInfo.card_data]
  .filter(Boolean)
  .join(' ');
const newMultiplierVal = getVal(newEquipInfo.nemultiplier);

// 2. 取得舊專卡片資料 (card_equip)
const oldEquipInfo = cardOf(hero.equipment_old, hero.name) || {};
// 組合 card_property + card_data
const oldEquipAttr = [oldEquipInfo.card_property,"+", oldEquipInfo.card_data]
  .filter(Boolean)
  .join(' ');

    modalBox.scrollTop = 0;
    modalContent.innerHTML = `<h2 class="hero-name" id="modal-title">${getVal(hero.name)}</h2>`;

    const imgContainer = document.createElement("div");
    imgContainer.className = "hero-images";
    imgContainer.appendChild(
      createImageWithFallbacks(`../pic/heroes/${safeName}_正`, "正面"),
    );
    imgContainer.appendChild(
      createImageWithFallbacks(`../pic/heroes/${safeName}_反`, "反面"),
    );
    modalContent.appendChild(imgContainer);

    const detailHTML = `
      <div class="hero-details-container">
        <div class="hero-column-base hero-column">
          <p><strong>對應光輝：</strong>${gloryLink(getVal(hero.glory)) || "-"}</p>
          <p><strong>拜官：</strong>${getVal(hero.promotion)}</p>
          <p><strong>初始：</strong>${getVal(hero.initial)}</p>
          <p><strong>素質：</strong>${getVal(hero.traits)}</p>
          <p><strong>個性：</strong>${getVal(hero.personality)}</p>
          <p><strong>屬性：</strong>${getVal(hero.element)}</p>
          <hr style="margin: 20px 0; border: 0; border-top: 1px solid var(--border-separator);">
          <p><strong>力量：</strong>${getVal(hero.str)}</p>
          <p><strong>智慧：</strong>${getVal(hero.int)}</p>
          <p><strong>體質：</strong>${getVal(hero.vit)}</p>
          <p><strong>敏捷：</strong>${getVal(hero.agi)}</p>
          <p><strong>運氣：</strong>${getVal(hero.luk)}</p>
        </div>
        <div class="hero-column-base hero-column">
          <p><strong>積極度(生變前)：</strong>${getVal(hero.aggression_before)}</p>
          <p><strong>積極度(生變後)：</strong>${getVal(hero.aggression_after)}</p>
          <hr style="margin: 20px 0; border: 0; border-top: 1px solid var(--border-separator);">
          <p><strong>裝備卡(新專)：</strong>${cardLink(getVal(hero.equipment_new), undefined, hero.name) || "-"}</p>
          <p><strong>新專數值：</strong>${newEquipAttr || "-"}</p>
<p><strong>新專倍率：</strong>${newMultiplierVal || "-"}</p>
          <hr style="margin: 20px 0; border: 0; border-top: 1px solid var(--border-separator);">
          <p><strong>裝備卡(舊專)：</strong>${cardLink(getVal(hero.equipment_old), undefined, hero.name) || "-"}</p>
<p><strong>舊專數值：</strong>${oldEquipAttr || "-"}</p>
          <hr style="margin: 20px 0; border: 0; border-top: 1px solid var(--border-separator);">
          <p><strong>天生技：</strong>${getVal(hero.innate_skill)}</p>
          <p><strong>生變技能：</strong>${getVal(hero.transformation_skill)}</p>
        </div>
        <div class="hero-column-base hero-column-details">
          <p><strong>光輝掉落(掉落較多)：</strong>${formatMapLinks(fallHighAreas)}</p>
          <p><strong>光輝掉落(掉落較低)：</strong>${formatMapLinks(fallLowAreas)}</p>
          ${fallPlayerAreas ? `<p><strong>光輝掉落(玩家提供)：</strong>${formatMapLinks(fallPlayerAreas)}</p>` : ""}
          ${heroCardDropHtml(hero.name)}
        </div>
        ${
          hero.playerdata
            ? `
      <div class="hero-playerdata">
        <p><strong>資訊提供：</strong>${getVal(hero.playerdata)}</p>
      </div>
      `
            : ""
        }
      </div>
    `;
    modalContent.insertAdjacentHTML("beforeend", detailHTML);

  MoModal.open({ name: hero.name });
  

  modalBox.scrollTop = 0;
  setTimeout(() => {
    modalBox.scrollTop = 0;
  }, 10);
  }

  function closeModal() {
    MoModal.close();
    modalBox.scrollTop = 0;

  }


  // Accordion
  document.querySelectorAll(".accordion-header").forEach((header) => {
    header.addEventListener("click", () => {
      header.parentElement.classList.toggle("collapsed");
    });
  });
});
