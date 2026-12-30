// site-search.js — 全站搜尋（頁面＋資料）
// 首頁搜尋框與導覽列搜尋視窗共用。
// 資料來源：Supabase 各表只抓名稱欄位，第一次搜尋時載入，同一個分頁期間快取在 sessionStorage。
// 點選資料結果會開到該頁並帶 ?q=名稱，由 componentsLoader.js 自動填進頁面的快速搜尋。

import { SUPABASE_URL, SUPABASE_KEY } from "/mo_data/js/supabase-config.js";
import { allPages } from "/mo_data/js/site-catalog.js";

// 新增可搜尋的資料表：加一筆即可（col 是名稱欄位）
const SOURCES = [
  { table: "heroes", col: "name", group: "英雄", url: "/mo_data/hero/heroes.html" },
  { table: "weapons", col: "item", extra: "illustrate", group: "武器", url: "/mo_data/production/weapons.html", desc: (r) => r.illustrate },
  { table: "equipment", col: "item", extra: "illustrate", group: "防具", url: "/mo_data/production/equipment.html", desc: (r) => r.illustrate },
  { table: "accessories", col: "item", extra: "illustrate", group: "飾品", url: "/mo_data/production/accessories.html", desc: (r) => r.illustrate },
  { table: "items", col: "items", group: "道具", url: "/mo_data/production/items.html" },
  { table: "medicine", col: "item", group: "藥水", url: "/mo_data/production/medicine.html" },
  { table: "works", col: "name", group: "製作材料", url: "/mo_data/production/works.html" },
  { table: "quests", col: "quest_id", group: "一般任務", url: "/mo_data/quest/quest.html" },
  { table: "random_quest", col: "quest_name", group: "隨機任務", url: "/mo_data/quest/random_quest.html" },
  { table: "quest_star", col: "quest_name", group: "星曜任務", url: "/mo_data/quest/quest-star.html" },
  { table: "quest_job", col: "quest_name", group: "轉職任務", url: "/mo_data/quest/quest-job.html" },
  // 同名的裝備卡（例如金蛟剪卡）各列一筆，用「卡名_屬性」分開，小標籤顯示屬性
  { table: "card_equip", col: "card_id", extra: "card_property", group: "裝備卡", url: "/mo_data/card/card-equip.html", dupBy: "card_property" },
  { table: "card_active", col: "card_id", group: "主動技能卡", url: "/mo_data/card/card-active.html" },
  { table: "card_passive", col: "card_id", group: "被動技能卡", url: "/mo_data/card/card-passive.html" },
  { table: "card_spirit", col: "card_id", group: "靈具卡", url: "/mo_data/card/card-spirit.html" },
  { table: "detailed_map", col: "mapid", group: "地圖", url: "/mo_data/map/detailed_map.html" },
  { table: "monsters", col: "name", group: "怪物", url: "/mo_data/map/monsters.html", link: (r) => `/mo_data/map/monsters.html?name=${encodeURIComponent(r.name)}` },
  // 地圖 NPC：同名 NPC 在不同地圖各列一筆，小標籤顯示所在地圖，點了開地圖並標出位置
  {
    table: "map_npcs",
    col: "npc_name",
    extra: "map_name,kind",
    filter: `visible=neq.${encodeURIComponent("隱藏")}`,
    group: "NPC",
    key: (r) => `${r.npc_name}@${r.map_name}`,
    sub: (r) => r.map_name || "",
    keywords: (r) => r.kind || "",
    link: (r) => `/mo_data/map/detailed_map.html?map=${encodeURIComponent(r.map_name || "")}&npc=${encodeURIComponent(r.npc_name || "")}`,
  },
  { table: "awakening", col: "skill_name", group: "覺醒技能", url: "/mo_data/hero/awakening.html" },
  { table: "garbage", col: "name", extra: "class", group: "垃圾名聲", url: "/mo_data/other/garbage.html", sub: (r) => r.class || "" },
  // 文片組合：同名技能裝在不同部位各列一筆，小標籤顯示部位；用文片名稱也搜得到，會顯示對上的那一段
  {
    table: "equip_combo",
    col: "skillname",
    extra: "equipmenttype1,combinationmethod",
    group: "文片組合",
    url: "/mo_data/equipment/equip-combo.html",
    key: (r) => `${r.skillname}|${r.equipmenttype1 || ""}`,
    sub: (r) => r.equipmenttype1 || "",
    desc: (r) => r.combinationmethod,
  },
  { table: "runereset", col: "item", group: "文片重鑄", url: "/mo_data/equipment/runereset.html" },
  { table: "beautiful", col: "beauty_id", extra: "type", group: "美容院", url: "/mo_data/other/beautiful.html", sub: (r) => r.type || "" },
  // 遊戲系統：只收已啟用的，點了直接開那一篇（?sys=檔名），別名也能搜到
  {
    table: "game_systems",
    col: "title",
    extra: "file_name,aliases",
    filter: "is_active=eq.true",
    group: "遊戲系統",
    link: (r) => `/mo_data/sys/systems.html?sys=${encodeURIComponent(r.file_name || "")}`,
    keywords: (r) => r.aliases || "",
  },
  // 固定頁面表格（符石配方、鑲嵌符石…）：第一欄當名稱，點了開那一頁並標亮那一格；經驗表全是數字不收
  {
    table: "page_tables",
    col: "col1",
    extra: "page",
    // 只收這兩頁；其他頁（加工、家族科技…）的表格已經在 static-search.json 裡
    filter: `page=in.(${encodeURIComponent("符石配方")},${encodeURIComponent("鑲嵌符石")})`,
    group: "符石",
    key: (r) => `${r.page}|${r.col1}`,
    sub: (r) => r.page || "",
    link: (r) => `${PAGE_TABLE_URL[r.page] || "/mo_data/index.html"}?hl=${encodeURIComponent(r.col1 || "")}`,
  },
  // 世界掉寶：每個等級區間各分類的掉落物，一個一個拆出來（同名只收一次）
  {
    table: "world_drop_tiers",
    col: "drop_transform,drop_card_equip,drop_card_active,drop_card_passive,drop_card_hero,drop_recipes,drop_texts,drop_materials,drop_other",
    group: "世界掉寶",
    url: "/mo_data/map/world-drops.html",
    names: (r) => "drop_transform,drop_card_equip,drop_card_active,drop_card_passive,drop_card_hero,drop_recipes,drop_texts,drop_materials,drop_other".split(",").flatMap((k) => splitList(r[k])),
  },
];

// 固定頁面表格：頁名 → 網址
const PAGE_TABLE_URL = { "符石配方": "/mo_data/equipment/specialstones.html", "鑲嵌符石": "/mo_data/equipment/Inlaid-runestones.html" };

// 「、」分隔的清單拆成一個個名稱；括號裡的「、」不拆，例如「神通修為丹(下品、綁定)」
function splitList(text) {
  const out = [];
  let buf = "";
  let depth = 0;
  for (const ch of String(text ?? "")) {
    if (ch === "(" || ch === "（") depth++;
    if (ch === ")" || ch === "）") depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === "、" || ch === "," || ch === "，" || ch === "\n")) {
      if (buf.trim()) out.push(buf.trim());
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

// 寫死在頁面裡的表格內容（由 tools/build_search_index.py 產生），點了會開到該頁並標出那一格
const STATIC_INDEX_URL = "/mo_data/js/static-search.json";

const CACHE_KEY = "mo_search_index_v12";
const MAX_RESULTS = 12;

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, "");

/* ---------- 索引 ---------- */
const PAGES = allPages().map((p) => ({
  title: p.title,
  group: p.group,
  url: p.url,
  kind: "page",
  n: norm(p.title),
  k: norm(`${p.group} ${p.keywords || ""}`),
}));

let dataIndex = null;
let dataPromise = null;

// 每筆存成 { t: 名稱, u: 連結, k: 額外關鍵字, d: 說明（搜得到，結果下方顯示對上的那一段）}，可直接放進 sessionStorage
async function fetchSource(src) {
  const cols = src.extra ? `${src.col},${src.extra}` : src.col;
  let url = `${SUPABASE_URL}/rest/v1/${src.table}?select=${cols}`;
  if (src.filter) url += `&${src.filter}`;
  // 資料庫一次最多回 1000 筆（例如 NPC 就超過），分批抓到沒有為止
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${url}&limit=1000&offset=${offset}`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } });
    if (!res.ok) throw new Error(`${src.table}: ${res.status}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  const seen = new Set();
  const items = [];
  const times = {};
  if (src.dupBy) rows.forEach((r) => { times[r[src.col]] = (times[r[src.col]] || 0) + 1; });
  rows.forEach((r) => {
    const dup = src.dupBy && times[r[src.col]] > 1 ? String(r[src.dupBy] ?? "") : "";
    const names = src.names ? src.names(r) : [String(r[src.col] ?? "").trim()];
    names.forEach((name) => {
      const key = src.key ? src.key(r, name) : dup ? `${name}_${dup}` : name;
      if (!name || seen.has(key)) return;
      seen.add(key);
      items.push({
        t: name,
        s: src.sub ? String(src.sub(r)) : dup,
        u: src.link ? src.link(r) : dup ? `${src.url}?name=${encodeURIComponent(key)}` : `${src.url}?q=${encodeURIComponent(name)}`,
        k: src.keywords ? String(src.keywords(r)) : "",
        d: src.desc ? String(src.desc(r) ?? "").replace(/\s+/g, " ").trim() : "",
      });
    });
  });
  return items;
}

function buildIndex(lists) {
  const out = [];
  lists.forEach((items, i) => {
    const src = SOURCES[i];
    items.forEach((it) => out.push({
      title: it.t,
      group: src.group,
      sub: it.s || "",
      url: it.u,
      kind: "data",
      n: norm(it.t),
      k: it.k || it.d ? norm(`${it.k || ""} ${it.d || ""}`) : "",
      desc: it.d || "",
    }));
  });
  return out;
}

// 頁面內容：分類用頁面標題，小標籤顯示所在區塊
function loadStaticIndex() {
  return fetch(STATIC_INDEX_URL)
    .then((res) => (res.ok ? res.json() : []))
    .catch((err) => { console.warn("頁面內容索引載入失敗：", err); return []; })
    .then((rows) => rows.map((r) => ({
      title: r.t,
      group: r.p,
      sub: r.s || "",
      url: r.u,
      kind: "content",
      n: norm(r.t),
      k: norm(`${r.s || ""} ${r.k || ""}`),
    })));
}

function loadSupabaseIndex() {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
    if (cached && cached.length === SOURCES.length) return Promise.resolve(buildIndex(cached));
  } catch (e) { /* 快取壞掉就重抓 */ }

  return Promise.all(SOURCES.map((s) => fetchSource(s).catch((err) => {
    console.warn("搜尋索引載入失敗：", err);
    return null;
  }))).then((lists) => {
    const ok = lists.map((l) => l || []);
    if (lists.every(Boolean)) {
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(ok)); } catch (e) { /* 空間不足就算了 */ }
    }
    return buildIndex(ok);
  });
}

export function loadDataIndex() {
  if (dataIndex) return Promise.resolve(dataIndex);
  if (dataPromise) return dataPromise;
  dataPromise = Promise.all([loadSupabaseIndex(), loadStaticIndex()]).then(([db, pages]) => {
    dataIndex = db.concat(pages);
    return dataIndex;
  });
  return dataPromise;
}

/* ---------- 比對 ---------- */
function scoreOf(entry, q) {
  let s = 0;
  if (entry.n === q) s = 100;
  else if (entry.n.startsWith(q)) s = 80;
  else if (entry.n.includes(q)) s = 60;
  else if (entry.k && entry.k.includes(q)) s = 30;
  if (!s) return 0;
  // 同分時頁面排前面、資料庫資料次之、名稱短的排前面
  return s + (entry.kind === "page" ? 5 : entry.kind === "data" ? 1 : 0) - Math.min(entry.n.length, 20) / 100;
}

// 分類名稱：頁面統一歸到「頁面」，資料用各自的分類（英雄、武器…），頁面內容用頁面標題
export const groupOf = (e) => (e.kind === "page" ? "頁面" : e.group);

// 全部符合的結果（分數高的在前）
export function searchAll(query) {
  const q = norm(query);
  if (!q) return [];
  const pool = dataIndex ? PAGES.concat(dataIndex) : PAGES;
  const hits = [];
  for (const e of pool) {
    const s = scoreOf(e, q);
    if (s) hits.push({ e, s });
  }
  hits.sort((a, b) => b.s - a.s);
  return hits.map((h) => h.e);
}

// 依分類分組；分類的順序看該分類裡最符合的那一筆
export function groupResults(list) {
  const map = new Map();
  list.forEach((e) => {
    const g = groupOf(e);
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(e);
  });
  return [...map.entries()].map(([group, items]) => ({ group, items }));
}

// 下拉清單用：每個分類最多幾筆、總共最多幾筆
const PER_GROUP = 3;
export function search(query) {
  const all = searchAll(query);
  const picked = [];
  for (const { items } of groupResults(all)) {
    for (const e of items.slice(0, PER_GROUP)) {
      if (picked.length >= MAX_RESULTS) break;
      picked.push(e);
    }
    if (picked.length >= MAX_RESULTS) break;
  }
  // 同分類排在一起，分類順序維持原本
  const order = new Map();
  picked.forEach((e) => { if (!order.has(groupOf(e))) order.set(groupOf(e), order.size); });
  picked.sort((a, b) => order.get(groupOf(a)) - order.get(groupOf(b)));
  return { items: picked, total: all.length };
}

// 名稱沒對上、是說明對上的：取出說明裡對上的那一小段（前後各留幾個字），標亮關鍵字
export function snippetHtml(e, query) {
  const q = String(query).trim();
  if (!q || !e.desc || e.title.toLowerCase().includes(q.toLowerCase())) return "";
  const i = e.desc.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return "";
  const from = Math.max(0, i - 10);
  const to = Math.min(e.desc.length, i + q.length + 14);
  const part = `${from > 0 ? "…" : ""}${e.desc.slice(from, to)}${to < e.desc.length ? "…" : ""}`;
  return highlight(part, q);
}

export const searchPageUrl = (q) => `/mo_data/search.html?q=${encodeURIComponent(q)}`;

export function highlight(text, query) {
  const q = String(query).trim();
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return esc(text);
  return `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`;
}

/* ---------- 把輸入框接上搜尋 ---------- */
// input：輸入框；box：結果容器；form：可選，送出時前往選中的結果
const snip = (e, q) => { const h = snippetHtml(e, q); return h ? `<small class="ss-snip">${h}</small>` : ""; };
export function attachSearch({ input, box, form, alwaysShow = false }) {
  let results = [];   // 可用方向鍵選的項目（最後一個是「查看全部」）
  let total = 0;
  let active = -1;
  let waiting = false;

  const render = () => {
    const q = input.value.trim();
    if (!q) {
      box.innerHTML = alwaysShow ? `<div class="ss-hint">可以搜尋英雄、裝備、道具、任務、卡片、地圖、NPC、頁面名稱與頁面裡的表格內容</div>` : "";
      box.hidden = !alwaysShow;
      return;
    }
    const loading = !dataIndex ? `<div class="ss-hint">正在載入資料…</div>` : "";
    if (!results.length) {
      box.innerHTML = loading || `<div class="ss-hint">找不到「${esc(q)}」</div>`;
      box.hidden = false;
      return;
    }
    let lastGroup = null;
    box.innerHTML = results.map((r, i) => {
      const sel = `${i === active ? " is-active" : ""}" role="option" aria-selected="${i === active}" data-i="${i}`;
      if (r.kind === "all") {
        return `<a class="ss-item ss-all${sel}" href="${r.url}">
            <span>查看「${esc(q)}」全部 ${total} 筆結果</span><span aria-hidden="true">→</span>
          </a>`;
      }
      const g = groupOf(r);
      const head = g !== lastGroup ? `<div class="ss-head">${esc(g)}</div>` : "";
      lastGroup = g;
      // 頁面標出所屬分類、頁面內容標出所在區塊；資料的分類已經寫在小標題上
      const tag = r.kind === "page" ? `<span class="ss-group ss-group-page">${esc(r.group)}</span>`
        : r.sub ? `<span class="ss-group">${esc(r.sub)}</span>` : "";
      return `${head}<a class="ss-item${sel}" href="${r.url}">
          <span class="ss-name">${highlight(r.title, q)}${snip(r, q)}</span>${tag}
        </a>`;
    }).join("") + loading;
    box.hidden = false;
    const el = box.querySelector(".ss-item.is-active");
    if (el) el.scrollIntoView({ block: "nearest" });
  };

  const update = () => {
    const q = input.value.trim();
    const res = search(q);
    total = res.total;
    results = res.items.slice();
    if (results.length) results.push({ kind: "all", url: searchPageUrl(q) });
    active = results.length ? 0 : -1;
    render();
  };

  // 資料還沒載入時先顯示頁面結果，載完再重算一次
  const ensureData = () => {
    if (dataIndex || waiting) return;
    waiting = true;
    loadDataIndex().then(update);
  };

  input.addEventListener("focus", () => { ensureData(); if (input.value.trim() || alwaysShow) render(); });
  input.addEventListener("input", () => { ensureData(); update(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && results.length) { active = (active + 1) % results.length; render(); e.preventDefault(); }
    else if (e.key === "ArrowUp" && results.length) { active = (active - 1 + results.length) % results.length; render(); e.preventDefault(); }
    else if (e.key === "Escape" && !alwaysShow) { box.hidden = true; }
  });
  box.addEventListener("mousemove", (e) => {
    const item = e.target.closest(".ss-item");
    if (item && Number(item.dataset.i) !== active) {
      active = Number(item.dataset.i);
      box.querySelectorAll(".ss-item").forEach((el, i) => el.classList.toggle("is-active", i === active));
    }
  });

  const go = () => {
    const target = results[active >= 0 ? active : 0];
    if (target) window.location.href = target.url;
  };
  if (form) form.addEventListener("submit", (e) => { e.preventDefault(); go(); });
  else input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } });

  render();
  return { refresh: update };
}

/* ---------- 導覽列的搜尋視窗 ---------- */
let overlay = null;
let lastFocus = null;

function closeOverlay() {
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  document.documentElement.classList.remove("ss-open");
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

export function openSearchOverlay() {
  lastFocus = document.activeElement;
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.className = "ss-overlay";
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="ss-panel" role="dialog" aria-modal="true" aria-label="全站搜尋">
        <form class="ss-form" role="search" autocomplete="off">
          <span class="ss-icon" aria-hidden="true">🔍</span>
          <input class="ss-input" type="search" placeholder="搜尋英雄、裝備、道具、任務、卡片…" aria-label="搜尋全站" />
          <button type="button" class="ss-close" aria-label="關閉">Esc</button>
        </form>
        <div class="ss-results" role="listbox"></div>
        <div class="ss-foot"><kbd>↑</kbd><kbd>↓</kbd> 選擇　<kbd>Enter</kbd> 前往　<kbd>Esc</kbd> 關閉</div>
      </div>`;
    document.body.appendChild(overlay);

    const input = overlay.querySelector(".ss-input");
    attachSearch({
      input,
      box: overlay.querySelector(".ss-results"),
      form: overlay.querySelector(".ss-form"),
      alwaysShow: true,
    });
    overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) closeOverlay(); });
    overlay.querySelector(".ss-close").addEventListener("click", closeOverlay);
    overlay.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); closeOverlay(); } });
  }
  overlay.hidden = false;
  document.documentElement.classList.add("ss-open");
  const input = overlay.querySelector(".ss-input");
  input.focus();
  input.select();
}
