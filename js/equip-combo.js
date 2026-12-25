import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { updateFilterButtons } from '/mo_data/js/filter-facets.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

document.addEventListener("DOMContentLoaded", async () => {
  try {
    const { data, error } = await supabase
      .from('equip_combo')
      .select('*')
      .order('sort_id', { ascending: true });

    if (error) throw error;
    initComboPage(data);
  } catch (err) {
    console.error("❌ Supabase 載入失敗：", err);
    const comboList = document.getElementById("comboList");
    if (comboList)
      comboList.innerHTML =
        '<p class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</p>';
  }
});

const PART_ORDER = ["武器", "盔甲", "頭盔", "鞋子", "眼睛", "嘴巴", "坐騎", "共用"];

function initComboPage(data) {
  const comboList = document.getElementById("comboList");
  const searchInput = document.getElementById("searchInput");
  const filterBtns = document.querySelectorAll(".filter-btn");
  const clearBtn = document.getElementById("clearFilters");
  const filterAccordion = document.querySelector("#filterContainer");

  // ✅ 篩選陣列 (對應 HTML data-type)
  let activeFilters = { promotion: [], commonly: [], category: [], equipmenttype1: [] };

  function renderList() {
    const searchText = searchInput.value.trim().toLowerCase();
    const keywords = searchText.split(/\s+/).filter(k => k); // 支援多關鍵字 (空白分隔)

    const searched = data.filter(item => {
      // 將欄位轉小寫
      const fieldsToSearch = [
        item.skillname,
        item.class,
        item.classskill,
        item.category,
        item.combinationmethod,
        item.equipmenttype1,
        item.equipmenttype2,
        item.description
      ].map(v => (v || "").toLowerCase());

      // 🔍 搜尋條件 (需匹配所有關鍵字)
      return keywords.length === 0 || keywords.every(kw => 
        fieldsToSearch.some(field => field.includes(kw))
      );
    });

    const matchFilters = (item, filters) => {
      const job = (item.class || "").toLowerCase();
      const cat = (item.category || "").toLowerCase();
      const equip1 = (item.equipmenttype1 || "").toLowerCase();
      const equip2 = (item.equipmenttype2 || "").toLowerCase();

      // 🧩 職業篩選
      const matchFilter =
        filters.promotion.length === 0 ||
        filters.promotion.some(f => job.includes(f.toLowerCase()) || job.includes("全職業"));

      // 📂 類別篩選
      const matchCategory =
        filters.category.length === 0 ||
        filters.category.some(f => cat.includes(f.toLowerCase()));

      // ⚙️ 裝備部位篩選
      const matchEquipType =
        filters.equipmenttype1.length === 0 ||
        filters.equipmenttype1.some(f =>
          equip1.includes(f.toLowerCase()) || equip2.includes(f.toLowerCase())
        );

      // ⭐ 常用篩選
      const matchCommonly =
        filters.commonly.length === 0 ||
        (filters.commonly.some(f => f.toLowerCase() === "true") &&
          String(item.commonly).toLowerCase() === "true");

      return matchFilter && matchCommonly && matchCategory && matchEquipType;
    };

    // 按下去會沒有結果的按鈕變灰
    updateFilterButtons({
      buttons: filterBtns,
      rows: searched,
      filters: activeFilters,
      matches: matchFilters
    });

    const filtered = searched.filter(item => matchFilters(item, activeFilters));

    // 清空列表
    comboList.innerHTML = "";

    // 無結果
    if (filtered.length === 0) {
      comboList.innerHTML = `<div class="combo-empty">查無符合條件的組合</div>`;
      return;
    }

    // 搜尋字詞高亮
    const regex = keywords.length > 0
      ? new RegExp(`(${keywords.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi")
      : null;
    const hl = v => {
      const text = String(v || "—");
      return regex ? text.replace(regex, '<span class="highlight">$1</span>') : text;
    };

    // 依裝備部位分組（篩選後才分組，沒資料的部位不顯示）
    const groups = new Map(PART_ORDER.map(p => [p, []]));
    filtered.forEach(item => {
      const part = (item.equipmenttype1 || "").trim() || "其他";
      if (!groups.has(part)) groups.set(part, []);
      groups.get(part).push(item);
    });

    // 部位跳轉列
    const jump = document.createElement("nav");
    jump.className = "combo-part-jump";
    comboList.appendChild(jump);

    groups.forEach((items, part) => {
      if (items.length === 0) return;
      const sectionId = `combo-part-${part}`;

      const link = document.createElement("a");
      link.href = `#${sectionId}`;
      link.innerHTML = `${part}<span>${items.length}</span>`;
      link.addEventListener("click", e => {
        e.preventDefault();
        document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      jump.appendChild(link);

      const section = document.createElement("section");
      section.className = "combo-part";
      section.id = sectionId;
      section.innerHTML = `
        <div class="combo-part-head">
          <h2>${part}</h2>
          <span class="combo-part-count">${items.length} 種組合</span>
        </div>`;

      const list = document.createElement("div");
      list.className = "combo-list";

      items.forEach(item => {
        const card = document.createElement("div");
        card.className = "combo-card";

        // 已依部位分組，只在有限制（限定1洞、拂塵…）時顯示部位列
        const limitRow = item.equipmenttype2
          ? `<p><strong>裝備部位：</strong><span>${hl(item.equipmenttype1)}<span class="combo-limit">${hl(item.equipmenttype2)}</span></span></p>`
          : "";

        const runes = (item.combinationmethod || "")
          .split(/[、,，]/)
          .map(r => r.trim())
          .filter(Boolean);
        const runeHtml = runes.length
          ? `<span class="rune-chips">${runes.map(r => `<span class="rune-chip">${hl(r)}</span>`).join("")}</span>`
          : "<span>—</span>";

        card.innerHTML = `
          <div class="combo-title">${hl(item.skillname)}</div>
          <div class="combo-category"><strong>職業技能：</strong>${hl(item.classskill)}</div>
          <div class="combo-details">
            <p><strong>職業：</strong><span>${hl(item.class)}</span></p>
            ${limitRow}
            <p><strong>文片組合：</strong>${runeHtml}</p>
            <p><strong>說明：</strong><span>${hl(item.description)}</span></p>
          </div>
        `;
        list.appendChild(card);
      });

      section.appendChild(list);
      comboList.appendChild(section);
    });
  }

  // 🔍 即時搜尋
  searchInput.addEventListener("input", renderList);

  // 🎯 篩選按鈕
  filterBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const type = btn.dataset.type;
      const value = btn.dataset.value;

      btn.classList.toggle("active");

      if (btn.classList.contains("active")) {
        activeFilters[type].push(value);
      } else {
        activeFilters[type] = activeFilters[type].filter(f => f !== value);
      }
      renderList();
    });
  });

  // ❌ 清除篩選
  clearBtn.addEventListener("click", () => {
    activeFilters = { promotion: [], commonly: [], category: [], equipmenttype1: [] };
    filterBtns.forEach(btn => btn.classList.remove("active"));
    searchInput.value = "";
    renderList();
  });

  // 🪄 初始化渲染
  renderList();

  // 📂 Accordion 展開／收合
  if (filterAccordion) {
    const header = filterAccordion.querySelector(".accordion-header");
    header.addEventListener("click", () => {
      filterAccordion.classList.toggle("collapsed");
    });
  }
}
