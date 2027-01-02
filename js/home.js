// home.js — 首頁：搜尋、收錄數量、最新消息、分類卡片
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";
import { SUPABASE_URL, SUPABASE_KEY } from "/mo_data/js/supabase-config.js";
import { CATEGORIES, TOOLS } from "/mo_data/js/site-catalog.js";
import { attachSearch } from "/mo_data/js/site-search.js";
import { parseCustomSyntax, stripCustomSyntax, escapeHtml, safeUrl } from "/mo_data/js/home-utils.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const NEWS_LIMIT = 5;

/* ---------------- 分類卡片 ---------------- */
function renderCategories() {
  const grid = document.getElementById("home-categories");
  if (grid) {
    grid.innerHTML = CATEGORIES.map((cat) => `
      <article class="home-card">
        <h3 class="home-card-title">${escapeHtml(cat.title)}</h3>
        <p class="home-card-desc">${escapeHtml(cat.desc)}</p>
        <ul class="home-card-links">
          ${cat.pages.map((p) => `<li><a href="${p.url}">${escapeHtml(p.title)}</a></li>`).join("")}
        </ul>
      </article>`).join("");
  }

  const tools = document.getElementById("home-tools");
  if (tools) {
    tools.innerHTML = TOOLS.map((t) => `
      <a class="home-card home-card-link" href="${t.url}">
        <h3 class="home-card-title">${escapeHtml(t.title)}${t.beta ? ' <span class="home-card-badge">測試版</span>' : ""}</h3>
        <p class="home-card-desc">${escapeHtml(t.desc)}</p>
      </a>`).join("");
  }
}

/* ---------------- 搜尋（頁面＋資料，與導覽列共用） ---------------- */
function initSearch() {
  const form = document.getElementById("home-search");
  const input = document.getElementById("home-search-input");
  const box = document.getElementById("home-search-results");
  if (!form || !input || !box) return;
  attachSearch({ input, box, form });
  document.addEventListener("click", (e) => {
    if (!form.contains(e.target)) box.hidden = true;
  });
}

/* ---------------- 收錄數量 ---------------- */
async function loadStats() {
  const el = document.getElementById("home-stats");
  if (!el) return;

  const count = async (table) => {
    const { count: n, error } = await supabase.from(table).select("*", { count: "exact", head: true });
    if (error) throw error;
    return n || 0;
  };

  try {
    const groups = [
      { label: "英雄", tables: ["heroes"] },
      { label: "裝備", tables: ["weapons", "equipment", "accessories"] },
      { label: "物品", tables: ["items", "medicine", "works"] },
      { label: "任務", tables: ["quests", "random_quest"] },
      { label: "卡片", tables: ["card_equip", "card_active", "card_passive", "card_spirit"] },
    ];
    const totals = await Promise.all(groups.map(async (g) => {
      const nums = await Promise.all(g.tables.map((t) => count(t).catch(() => 0)));
      return nums.reduce((a, b) => a + b, 0);
    }));
    const parts = groups
      .map((g, i) => (totals[i] ? `${totals[i].toLocaleString()} ${g.label}` : ""))
      .filter(Boolean);
    if (parts.length) el.textContent = `收錄 ${parts.join(" · ")}`;
  } catch (err) {
    console.error("載入收錄數量失敗:", err);
  }
}

/* ---------------- 最新消息 ---------------- */
const TYPE_LABEL = { update: "網站更新", event: "官方活動", release: "改版資訊" };

// 天外每週三 14:00~16:00 維修：活動結束日算到當天 14:00，開始日從當天 16:00 開始
const EVENT_END_TIME = "14:00";
const EVENT_START_TIME = "16:00";
const twTime = (date, hm) => new Date(`${date}T${hm}:00+08:00`);
// 只有一天的活動（開始日＝結束日）不照維修時間算，整天都算活動期間，不然還沒開始就會先結束
const isOneDay = (item) => !!item.start_date && item.start_date === item.end_date;
const eventStart = (item) => (!item.start_date ? null : twTime(item.start_date, isOneDay(item) ? "00:00" : EVENT_START_TIME));
const eventEnd = (item) => (!item.end_date ? null
  : isOneDay(item) ? new Date(twTime(item.end_date, "00:00").getTime() + 86400000)
  : twTime(item.end_date, EVENT_END_TIME));
const twDay = (d) => new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 10);

function leftText(ms) {
  const min = Math.floor(ms / 60000);
  if (min < 60) return `${Math.max(min, 1)} 分鐘`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小時`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh ? `${d} 天 ${rh} 小時` : `${d} 天`;
}

function eventBadgeHtml(item, now) {
  const oneDay = isOneDay(item);
  const start = eventStart(item);
  const end = eventEnd(item);
  const today = twDay(now);
  const tomorrow = twDay(new Date(now.getTime() + 86400000));
  if (start && now < start) {
    const tip = oneDay ? `只有 ${item.start_date} 一天` : `${item.start_date} 維修後 ${EVENT_START_TIME} 開始`;
    const when = item.start_date === today ? `今天 ${EVENT_START_TIME} 開始`
      : item.start_date === tomorrow ? (oneDay ? "明天開始" : `明天 ${EVENT_START_TIME} 開始`)
      : `${Math.ceil((start - now) / 86400000)} 天後開始`;
    return `<span class="badge-upcoming" title="${tip}">${when}</span>`;
  }
  if (end) {
    const left = end - now;
    const tip = oneDay ? `只有 ${item.end_date} 一天` : `${item.end_date} ${EVENT_END_TIME} 維修時結束`;
    if (left <= 0) return `<span class="badge-urgent" title="${tip}">已結束</span>`;
    if (oneDay) return `<span class="badge-urgent" title="${tip}">只限今天</span>`;
    if (item.end_date === today) return `<span class="badge-urgent" title="${tip}">今天 ${EVENT_END_TIME} 結束</span>`;
    if (left < 24 * 3600000) return `<span class="badge-urgent" title="${tip}">剩 ${leftText(left)}</span>`;
    if (left <= 3 * 86400000) return `<span class="badge-warning" title="${tip}">剩 ${leftText(left)}</span>`;
  }
  return `<span class="news-badge-live">進行中</span>`;
}

// 外面包一層，之後每分鐘重算（不用重新整理頁面）
function eventBadge(item, now) {
  const data = `data-start="${item.start_date || ""}" data-end="${item.end_date || ""}"`;
  return `<span class="event-countdown" ${data}>${eventBadgeHtml(item, now)}</span>`;
}

function refreshEventBadges() {
  const now = new Date();
  document.querySelectorAll(".event-countdown").forEach((el) => {
    const html = eventBadgeHtml({ start_date: el.dataset.start, end_date: el.dataset.end }, now);
    if (el.innerHTML !== html) el.innerHTML = html;
  });
}
setInterval(refreshEventBadges, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshEventBadges(); });

async function loadNews() {
  const listEl = document.getElementById("news-list");
  const noticeEl = document.getElementById("news-notice");
  const tabs = document.querySelectorAll(".home-news:not(.home-recent) .news-tab");
  if (!listEl) return;

  const now = new Date();
  const thisYear = String(now.getFullYear());
  // 今年的日期只顯示 MM/DD，其他年份顯示完整 YYYY/MM/DD
  const fmt = (d) => (!d ? "" : d.startsWith(thisYear) ? d.slice(5).replace("-", "/") : d.replace(/-/g, "/"));
  // 活動期間：一年內的跨年活動不顯示年份（12/23~01/06），日期才不會太長蓋到標籤
  const fmtRange = (start, end) => {
    const short = start && end && new Date(end) - new Date(start) < 300 * 86400000;
    const f = short ? (d) => d.slice(5).replace("-", "/") : fmt;
    return `${f(start)}~${f(end)}`;
  };
  const NOTICE_LIMIT = 5;

  const [changelogRes, eventsRes, releasesRes] = await Promise.allSettled([
    supabase.from("changelog").select("*"),
    supabase.from("events").select("*").order("start_date", { ascending: false }),
    supabase.from("releases").select("*").order("sort_id", { ascending: false }).limit(10),
  ]);

  const items = [];
  const tips = [];

  if (changelogRes.status === "fulfilled" && !changelogRes.value.error) {
    changelogRes.value.data
      .sort((a, b) => (b.sort_id || 0) - (a.sort_id || 0))
      .forEach((row) => {
        const lines = String(row.content || "").split("\n").map((s) => s.trim()).filter(Boolean);
        if (row.is_tips === "是") { if (lines.length) tips.push(lines); return; }
        items.push({
          type: "update",
          sortKey: `${row.date || ""}#${String(row.sort_id || 0).padStart(6, "0")}`,
          date: fmt(row.date),
          titleHtml: parseCustomSyntax(lines[0] || ""),
          moreHtml: lines.slice(1).map(parseCustomSyntax).join("<br>"),
          // 帶上這一筆的編號，更新日誌頁會捲到並標示它
          url: `/mo_data/changelog.html#log-${row.sort_id}`,
          external: false,
        });
      });
  }

  if (eventsRes.status === "fulfilled" && !eventsRes.value.error) {
    eventsRes.value.data
      .filter((ev) => !ev.end_date || now < eventEnd(ev))
      .forEach((ev) => {
        items.push({
          type: "event",
          // 進行中、即將開始的活動視為最新消息
          sortKey: `${now.toISOString().slice(0, 10)}#${ev.start_date || ""}`,
          date: fmtRange(ev.start_date, ev.end_date),
          titleHtml: parseCustomSyntax(ev.title),
          titleText: stripCustomSyntax(ev.title),
          badge: eventBadge(ev, now),
          url: safeUrl(ev.url),
          external: true,
        });
      });
  }

  if (releasesRes.status === "fulfilled" && !releasesRes.value.error) {
    releasesRes.value.data.forEach((rel) => {
      items.push({
        type: "release",
        sortKey: `${rel.date || ""}#${String(rel.sort_id || 0).padStart(6, "0")}`,
        date: fmt(rel.date),
        year: rel.date ? rel.date.slice(0, 4) : "",
        titleHtml: parseCustomSyntax(rel.title),
        titleText: stripCustomSyntax(rel.title),
        url: safeUrl(rel.url),
        external: true,
      });
    });
  }

  items.sort((a, b) => (a.sortKey < b.sortKey ? 1 : -1));

  if (noticeEl && tips.length) {
    // 第一行是標題，第二行之後是內容
    noticeEl.innerHTML = tips.slice(0, NOTICE_LIMIT).map(([title, ...body]) => `
      <div class="news-notice-item">
        <span class="news-tag news-tag-notice">公告</span>
        <div class="news-notice-body">
          <div class="news-notice-title">${parseCustomSyntax(title)}</div>
          ${body.length ? `<div class="news-notice-text">${body.map(parseCustomSyntax).join("<br>")}</div>` : ""}
        </div>
      </div>`).join("");
    noticeEl.hidden = false;
  }

  const renderItem = (it) => {
    const tag = `<span class="news-tag news-tag-${it.type}">${TYPE_LABEL[it.type]}</span>`;
    const date = `<span class="news-date">${escapeHtml(it.date).replace("~", "~<wbr>")}</span>`;
    const title = it.url
      ? `<a class="news-title" href="${it.url}"${it.external ? ' target="_blank" rel="noopener noreferrer"' : ""}${it.titleText ? ` title="${escapeHtml(it.titleText)}"` : ""}>${it.titleHtml}</a>`
      : `<span class="news-title">${it.titleHtml}</span>`;
    const more = it.moreHtml ? `<div class="news-more">${it.moreHtml}</div>` : "";
    return `<li class="news-item news-item-${it.type}">${date}${tag}<div class="news-body">${title}${it.badge || ""}${more}</div></li>`;
  };

  const render = (type) => {
    const filtered = type === "all" ? items : items.filter((it) => it.type === type);
    // 官方活動都是進行中或快開始的，分頁裡全部列出；其他分頁只列最新幾則
    const shown = type === "event" ? filtered : filtered.slice(0, NEWS_LIMIT);
    // 「全部」分頁放不下所有活動時，最後加一顆按鈕切到「官方活動」
    const eventTotal = items.filter((it) => it.type === "event").length;
    const hasHiddenEvent = shown.filter((it) => it.type === "event").length < eventTotal;
    const moreEvents = type === "all" && hasHiddenEvent
      ? `<li class="news-all-events"><button type="button" class="home-more">看全部 ${eventTotal} 則官方活動</button></li>`
      : "";
    listEl.innerHTML = filtered.length
      ? shown.map(renderItem).join("") + moreEvents
      : `<li class="news-empty">目前沒有${type === "event" ? "進行中的活動" : "消息"}</li>`;
  };

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.classList.toggle("is-active", on);
        t.setAttribute("aria-selected", on ? "true" : "false");
      });
      render(tab.dataset.type);
    });
  });
  listEl.addEventListener("click", (e) => {
    if (!e.target.closest(".news-all-events button")) return;
    const eventTab = [...tabs].find((t) => t.dataset.type === "event");
    eventTab?.click();
    eventTab?.focus({ preventScroll: true });
  });

  if (!items.length) {
    listEl.innerHTML = `<li class="news-empty">消息載入失敗，請稍後再試</li>`;
    return;
  }
  render("all");
}

/* ---------------- 最近更新的資料 ---------------- */
// 依 updated_at（Supabase 觸發器自動維護，只改排序不算）列出最近新增或修改的資料
// 每筆連到該頁並帶 ?name=名稱，點進去直接打開那一筆的彈窗（星曜、轉職任務沒有彈窗，用 ?q= 捲到那張卡片）
// 要再加類別：放一行 { group, label, table, col, url }，group 要對到首頁的分頁按鈕 data-group
const RECENT_LIMIT = 6;
const byName = (page) => (n) => `/mo_data/${page}?name=${encodeURIComponent(n)}`;
const RECENT_SOURCES = [
  { group: "hero", label: "英雄", table: "heroes", col: "name", url: byName("hero/heroes.html") },
  { group: "card", label: "裝備卡", table: "card_equip", col: "card_id", url: byName("card/card-equip.html") },
  { group: "card", label: "主動卡", table: "card_active", col: "card_id", url: byName("card/card-active.html") },
  { group: "card", label: "被動卡", table: "card_passive", col: "card_id", url: byName("card/card-passive.html") },
  { group: "card", label: "靈具卡", table: "card_spirit", col: "card_id", url: byName("card/card-spirit.html") },
  { group: "item", label: "武器", table: "weapons", col: "item", url: byName("production/weapons.html") },
  { group: "item", label: "防具", table: "equipment", col: "item", url: byName("production/equipment.html") },
  { group: "item", label: "飾品", table: "accessories", col: "item", url: byName("production/accessories.html") },
  { group: "item", label: "藥水", table: "medicine", col: "item", url: byName("production/medicine.html") },
  { group: "item", label: "道具", table: "items", col: "items", url: byName("production/items.html") },
  { group: "item", label: "製作材料", table: "works", col: "name", url: byName("production/works.html") },
  { group: "item", label: "垃圾", table: "garbage", col: "name", url: byName("other/garbage.html") },
  { group: "item", label: "美容", table: "beautiful", col: "beauty_id", url: byName("other/beautiful.html") },
  { group: "quest", label: "任務", table: "quests", col: "quest_id", url: byName("quest/quest.html") },
  { group: "quest", label: "隨機任務", table: "random_quest", col: "quest_name", url: byName("quest/random_quest.html") },
  { group: "quest", label: "星曜任務", table: "quest_star", col: "quest_name", url: (n) => `/mo_data/quest/quest-star.html?q=${encodeURIComponent(n)}` },
  { group: "quest", label: "轉職任務", table: "quest_job", col: "quest_name", url: (n) => `/mo_data/quest/quest-job.html?q=${encodeURIComponent(n)}` },
  { group: "map", label: "怪物", table: "monsters", col: "name", url: byName("map/monsters.html") },
  { group: "map", label: "地圖", table: "detailed_map", col: "mapid", url: (n) => `/mo_data/map/detailed_map.html?map=${encodeURIComponent(n)}` },
  { group: "map", label: "地圖掉落", table: "map_zone_drops", col: "map_id", url: (n) => `/mo_data/map/detailed_map.html?map=${encodeURIComponent(n)}` },
];

async function loadRecent() {
  const listEl = document.getElementById("recent-list");
  const tabs = document.querySelectorAll(".home-recent .news-tab");
  if (!listEl) return;

  const results = await Promise.allSettled(RECENT_SOURCES.map((src) =>
    supabase.from(src.table)
      .select(`${src.col}, updated_at`)
      .not("updated_at", "is", null)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false }) // 同一時間批次匯入的，新加的排前面
      .limit(RECENT_LIMIT)
      .then(({ data, error }) => {
        if (error) throw error;
        return (data || [])
          .map((r) => ({ ...src, name: stripCustomSyntax(String(r[src.col] || "")).trim(), at: r.updated_at }))
          .filter((r) => r.name);
      })));

  const seen = new Set();
  const items = results
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .filter((it) => { const k = it.url(it.name); if (seen.has(k)) return false; seen.add(k); return true; });

  if (!items.length) {
    listEl.innerHTML = `<li class="news-empty">${results.some((r) => r.status === "rejected") ? "載入失敗，請稍後再試" : "還沒有更新紀錄"}</li>`;
    return;
  }

  const thisYear = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric" }).format(new Date());
  const fmt = (iso) => {
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
    // 今年或 300 天內只顯示 MM/DD；更早的才加年份並分兩行，不會蓋到右邊的標籤
    const md = d.slice(5).replace("-", "/");
    const isRecent = d.startsWith(thisYear) || Date.now() - new Date(iso) < 300 * 86400000;
    return isRecent ? md : `${d.slice(0, 4)}/<wbr>${md}`;
  };

  const render = (group) => {
    // 「全部」每類最多 2 筆，避免一次批次匯入的道具把其他類擠掉
    const perGroup = {};
    const list = group === "all"
      ? items.filter((it) => (perGroup[it.group] = (perGroup[it.group] || 0) + 1) <= 2)
      : items.filter((it) => it.group === group);
    listEl.innerHTML = list.length
      ? list.slice(0, group === "all" ? RECENT_LIMIT + 2 : RECENT_LIMIT).map((it) => `
        <li class="news-item recent-item">
          <span class="news-date">${fmt(it.at)}</span>
          <span class="news-tag recent-tag-${it.group}">${escapeHtml(it.label)}</span>
          <div class="news-body"><a class="news-title" href="${it.url(it.name)}">${escapeHtml(it.name)}</a></div>
        </li>`).join("")
      : `<li class="news-empty">還沒有更新紀錄</li>`;
  };

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.classList.toggle("is-active", on);
        t.setAttribute("aria-selected", on ? "true" : "false");
      });
      render(tab.dataset.group);
    });
  });
  render("all");
}

renderCategories();
initSearch();
loadStats();
loadNews();
loadRecent();
