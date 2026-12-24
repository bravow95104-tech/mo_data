// search-page.js － 搜尋結果頁（search.html?q=關鍵字&g=分類）
// 用全站搜尋同一份索引（site-search.js），列出全部符合的結果，依分類分組
import { loadDataIndex, searchAll, groupResults, highlight, snippetHtml } from "./site-search.js";

const PREVIEW = 24; // 「全部」分頁裡每個分類先顯示幾筆

const input = document.getElementById("sp-input");
const form = document.querySelector(".sp-form");
const tabsEl = document.getElementById("sp-tabs");
const resultsEl = document.getElementById("sp-results");

const params = new URLSearchParams(location.search);
let query = (params.get("q") || "").trim();
let activeGroup = params.get("g") || "";
let dataReady = false;
const expanded = new Set(); // 已按「顯示全部」的分類

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// 網址跟著目前的關鍵字與分類，重新整理或分享都會看到同樣的結果
function syncUrl() {
  const p = new URLSearchParams();
  if (query) p.set("q", query);
  if (activeGroup) p.set("g", activeGroup);
  const qs = p.toString();
  history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
  document.title = query ? `「${query}」的搜尋結果｜天外 Online 天外資料網` : "搜尋結果｜天外 Online 天外資料網";
}

function setCount(text) {
  // 頁首標題也跟著目前的關鍵字
  const title = document.querySelector(".list-title");
  if (title) title.textContent = query ? `「${query}」的搜尋結果` : "搜尋結果";
  const el = document.querySelector(".list-count");
  if (!el) return;
  el.textContent = text;
  el.hidden = !text;
}

function itemHtml(e) {
  const tag = e.kind === "page" ? `<span class="sp-tag">${esc(e.group)}</span>`
    : e.sub ? `<span class="sp-tag">${esc(e.sub)}</span>` : "";
  const snip = snippetHtml(e, query);
  const desc = snip ? `<small class="sp-snip">${snip}</small>` : "";
  return `<li><a class="sp-item" href="${e.url}"><span class="sp-name">${highlight(e.title, query)}${desc}</span>${tag}</a></li>`;
}

function render() {
  if (!query) {
    tabsEl.innerHTML = "";
    resultsEl.innerHTML = `<p class="sp-empty">輸入關鍵字，搜尋英雄、裝備、道具、任務、卡片、地圖與頁面。</p>`;
    setCount("");
    return;
  }

  const all = searchAll(query);
  const groups = groupResults(all);
  // 網址上的分類已經沒有結果時，回到「全部」
  if (activeGroup && !groups.some((g) => g.group === activeGroup)) activeGroup = "";

  setCount(all.length ? `共 ${all.length} 筆` : "");

  tabsEl.innerHTML = groups.length
    ? [{ group: "", items: all }, ...groups].map(({ group, items }) => `
        <button type="button" class="sp-tab${group === activeGroup ? " is-active" : ""}" role="tab"
          aria-selected="${group === activeGroup}" data-g="${esc(group)}">
          ${group ? esc(group) : "全部"}<span class="sp-tab-n">${items.length}</span>
        </button>`).join("")
    : "";

  if (!all.length) {
    resultsEl.innerHTML = dataReady
      ? `<p class="sp-empty">找不到「${esc(query)}」相關的結果，換個關鍵字試試看。</p>`
      : `<p class="sp-empty">正在載入資料…</p>`;
    return;
  }

  const shown = activeGroup ? groups.filter((g) => g.group === activeGroup) : groups;
  resultsEl.innerHTML = shown.map(({ group, items }) => {
    const full = activeGroup || expanded.has(group) || items.length <= PREVIEW;
    const list = full ? items : items.slice(0, PREVIEW);
    const more = full ? "" : `
      <button type="button" class="sp-more" data-g="${esc(group)}">顯示全部 ${items.length} 筆「${esc(group)}」</button>`;
    return `
      <section class="sp-group">
        <h2 class="sp-group-title">${esc(group)}<span class="sp-group-n">${items.length} 筆</span></h2>
        <ul class="sp-list">${list.map(itemHtml).join("")}</ul>${more}
      </section>`;
  }).join("") + (dataReady ? "" : `<p class="sp-empty">正在載入更多資料…</p>`);
}

function setQuery(q) {
  query = q.trim();
  activeGroup = "";
  expanded.clear();
  syncUrl();
  render();
}

// 輸入時即時更新（稍微延遲，避免每打一個字就重畫）
let timer = null;
input.addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(() => setQuery(input.value), 200);
});
form.addEventListener("submit", (e) => {
  e.preventDefault();
  clearTimeout(timer);
  setQuery(input.value);
});

tabsEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".sp-tab");
  if (!btn) return;
  activeGroup = btn.dataset.g;
  syncUrl();
  render();
});

resultsEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".sp-more");
  if (!btn) return;
  expanded.add(btn.dataset.g);
  render();
});

input.value = query;
syncUrl();
render();
loadDataIndex().then(() => {
  dataReady = true;
  render();
});
// 頁首是 componentsLoader 在 DOMContentLoaded 時才產生的，產生後補上筆數
document.addEventListener("DOMContentLoaded", () => setTimeout(render, 0));
if (!query) input.focus();
