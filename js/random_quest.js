// random_quest.js — 隨機任務：表格列表，點一列開啟詳細彈窗（和一般任務同一套）
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

let allData = [];
const filters = { location: null, quest_type: null, search: "" };

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const splitRewards = (t) => String(t || "").split(/[,，\n]/).map((s) => s.trim()).filter(Boolean);
const fmtExp = (v) => {
  if (v === null || v === undefined || v === "") return "";
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n.toLocaleString() : String(v);
};

function typeClass(type) {
  if (!type) return "tag-common";
  if (type.includes("稀有")) return "tag-rare";
  if (type.includes("菁英")) return "tag-elite";
  return "tag-common";
}
const typeTag = (type) => `<span class="rq-type ${typeClass(type)}">${esc(type || "隨機")}</span>`;

document.addEventListener("DOMContentLoaded", () => {
  initAccordion();
  initSearch();
  initTable();
  loadData();
});

async function loadData() {
  const tbody = document.querySelector("#quest-table tbody");
  try {
    const { data, error } = await supabase
      .from("random_quest")
      .select("id, sort_id, quest_name, quest_type, quest_lv, location, target_monster, collect_item, amount, exp, rewards, map_id, zone_name, item_icons")
      .order("sort_id", { ascending: true });
    if (error) throw error;
    allData = data || [];
    renderFilterButtons();
    render();
    openFromQuery();
  } catch (err) {
    console.error("隨機任務載入失敗：", err);
    if (tbody) tbody.innerHTML = `<tr><td colspan="5" class="quest-empty">資料載入失敗，請稍後重新整理頁面</td></tr>`;
  }
}

/* ---------- 篩選 ---------- */
function renderFilterButtons() {
  const fill = (id, type, values) => {
    const box = document.getElementById(id);
    if (!box) return;
    box.innerHTML = values.map((v) => `<button class="filter-btn" data-type="${type}" data-value="${esc(v)}">${esc(v)}</button>`).join("");
  };
  fill("areaFilterContainer", "location", [...new Set(allData.map((q) => q.location).filter(Boolean))]);
  fill("typeFilterContainer", "quest_type", [...new Set(allData.map((q) => q.quest_type).filter(Boolean))]);

  document.querySelectorAll("#filterContainer .filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const { type, value } = btn.dataset;
      const on = !btn.classList.contains("active");
      btn.parentElement.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.toggle("active", on);
      filters[type] = on ? value : null;
      render();
    });
  });

  const clear = document.getElementById("clearFiltersBtn");
  if (clear) clear.addEventListener("click", () => {
    document.querySelectorAll("#filterContainer .filter-btn").forEach((b) => b.classList.remove("active"));
    filters.location = filters.quest_type = null;
    filters.search = "";
    const input = document.getElementById("searchInput");
    if (input) input.value = "";
    render();
  });
}

function initSearch() {
  const input = document.getElementById("searchInput");
  if (!input) return;
  let timer = null;
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      filters.search = input.value.trim().toLowerCase();
      render();
    }, 150);
  });
}

function filtered() {
  return allData.filter((q) => {
    if (filters.location && q.location !== filters.location) return false;
    if (filters.quest_type && q.quest_type !== filters.quest_type) return false;
    if (filters.search) {
      const hay = [q.quest_name, q.location, q.quest_type, q.target_monster, q.collect_item, q.rewards].join(" ").toLowerCase();
      if (!hay.includes(filters.search)) return false;
    }
    return true;
  });
}

/* ---------- 表格 ---------- */
function goalText(q) {
  const what = q.collect_item || q.target_monster || "";
  if (!what) return "-";
  return `${esc(what)}${q.amount ? ` <span class="rq-amount">× ${esc(q.amount)}</span>` : ""}`;
}

function rewardBadges(q) {
  const parts = [];
  const exp = fmtExp(q.exp);
  if (exp) parts.push(`<span class="q-badge q-badge-exp">經驗 ${esc(exp)}</span>`);
  if (splitRewards(q.rewards).length) parts.push(`<span class="q-badge q-badge-item">物品</span>`);
  return parts.length ? `<div class="badge-list">${parts.join("")}</div>` : "-";
}

function render() {
  const tbody = document.querySelector("#quest-table tbody");
  if (!tbody) return;
  const rows = filtered();
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="quest-empty">找不到符合條件的隨機任務</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map((q) => `
    <tr class="quest-row" tabindex="0" data-id="${esc(q.id)}">
      <td class="quest-name-cell">
        <span class="quest-name">${esc(q.quest_name)}</span>
        <span class="quest-area-m">${esc(q.location || "")}</span>
        ${q.quest_lv ? `<span class="quest-chain">Lv.${esc(q.quest_lv)}</span>` : ""}
      </td>
      <td>${typeTag(q.quest_type)}</td>
      <td>${esc(q.location) || "-"}</td>
      <td class="rq-goal">${goalText(q)}</td>
      <td>${rewardBadges(q)}</td>
    </tr>`).join("");
}

function initTable() {
  const tbody = document.querySelector("#quest-table tbody");
  if (!tbody) return;
  const openRow = (row) => {
    if (!row) return;
    const q = allData.find((x) => String(x.id) === row.dataset.id);
    if (q) openQuest(q);
  };
  tbody.addEventListener("click", (e) => openRow(e.target.closest(".quest-row")));
  tbody.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const row = e.target.closest(".quest-row");
    if (row) { e.preventDefault(); openRow(row); }
  });
}

/* ---------- 詳細彈窗 ---------- */
function buildCard(q) {
  const rewards = splitRewards(q.rewards);
  const exp = fmtExp(q.exp);
  const mapLink = q.map_id
    ? `<a class="rq-map-btn" href="/mo_data/map/detailed_map.html?map=${encodeURIComponent(q.map_id)}${q.zone_name ? `&zone=${encodeURIComponent(q.zone_name)}` : ""}">在地圖上查看${q.zone_name ? `：${esc(q.zone_name)}` : ""} →</a>`
    : "";

  return `
    <div class="mission-card">
      <div class="mission-header">
        <div class="mission-tag">${esc(q.quest_type || "隨機任務")}</div>
        <h3 class="mission-title" id="quest-dialog-title">${esc(q.quest_name) || "未命名任務"}</h3>
      </div>
      <div class="mission-body">
        <div class="info-grid">
          <div class="info-item"><span class="label">任務等級</span><span class="value">${q.quest_lv ? `Lv.${esc(q.quest_lv)}` : "-"}</span></div>
          <div class="info-item"><span class="label">任務地點</span><span class="value">${esc(q.location) || "-"}</span></div>
        </div>

        <div class="mission-section">
          <div class="section-title">任務目標</div>
          <div class="rq-goal-box">
            <dl class="rq-goal-list">
              <div><dt>目標怪物</dt><dd>${esc(q.target_monster) || "-"}</dd></div>
              <div><dt>蒐集道具</dt><dd>${esc(q.collect_item) || "-"}</dd></div>
              <div><dt>所需數量</dt><dd>${esc(q.amount) || "-"}</dd></div>
            </dl>
            <div class="rq-icons" id="rq-icons" aria-hidden="true"></div>
          </div>
          ${mapLink}
        </div>

        <div class="mission-section">
          <div class="section-title">任務獎勵</div>
          <div class="reward-content">
            <div class="badge-list">${exp ? `<span class="q-badge q-badge-exp">經驗：${esc(exp)}</span>` : `<span class="rq-none">無經驗獎勵</span>`}</div>
            ${rewards.length ? `<div class="rq-reward-items">${rewards.map((r) => `<span class="rq-reward">${esc(r)}</span>`).join("")}</div>` : ""}
          </div>
        </div>
      </div>
    </div>`;
}

function openQuest(q) {
  const body = document.getElementById("modalContent");
  if (!body || !q) return;
  body.innerHTML = buildCard(q);
  MoModal.open({ name: q.quest_name });
  loadIcons(document.getElementById("rq-icons"), q);
}

// 道具圖：資料表 item_icons 欄寫的檔名（放在 pic/random_quest/，多張用逗號或換行分開）
// （沒讀到 item_icons 欄時的備用做法：試「名稱.png」與「名稱-1.png」～「名稱-5.png」）
const ICON_BASE = "/mo_data/pic/random_quest/";
const listedIcons = (text) => String(text || "").split(/[,，\n]/).map((f) => f.trim()).filter(Boolean)
  .map((f) => ICON_BASE + encodeURIComponent(f));
const iconCache = new Map();
async function findIcons(name) {
  if (iconCache.has(name)) return iconCache.get(name);
  const files = [name, `${name}-1`, `${name}-2`, `${name}-3`, `${name}-4`, `${name}-5`]
    .map((f) => ICON_BASE + encodeURIComponent(`${f}.png`));
  const ok = await Promise.all(files.map((u) =>
    fetch(u, { method: "HEAD" }).then((r) => r.ok).catch(() => false)));
  const found = files.filter((_, i) => ok[i]);
  iconCache.set(name, found);
  return found;
}

async function loadIcons(box, q) {
  if (!box) return;
  let found;
  if ("item_icons" in q) found = listedIcons(q.item_icons);
  else if (q.collect_item) found = await findIcons(q.collect_item);
  else found = [];
  if (!box.isConnected) return;
  box.innerHTML = found.map((u) => `<img src="${u}" alt="" loading="lazy" />`).join("");
  box.hidden = !found.length;
}

// 從全站搜尋點進來（?q=任務名稱）且剛好對到一筆，直接打開
function openFromQuery() {
  const params = new URLSearchParams(location.search);
  const q = params.get("q") || params.get("name"); // ?name= 是分享出來的彈窗網址
  if (!q) return;
  const hit = allData.filter((x) => String(x.quest_name || "").trim() === q.trim());
  if (hit.length === 1) openQuest(hit[0]);
}

function initAccordion() {
  document.querySelectorAll(".accordion").forEach((acc) => {
    const header = acc.querySelector(".accordion-header");
    if (header) header.addEventListener("click", () => acc.classList.toggle("collapsed"));
  });
  // 手機版：篩選按鈕很多，篩選條件預設收起，點標題再展開
  if (window.matchMedia("(max-width: 768px)").matches) document.getElementById("filterContainer")?.classList.add("collapsed");
}
