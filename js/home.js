// home.js — 首頁：搜尋、收錄數量、最新消息、分類卡片
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm";
import { SUPABASE_URL, SUPABASE_KEY } from "/mo_data/js/supabase-config.js";
import { CATEGORIES, TOOLS, allPages } from "/mo_data/js/site-catalog.js";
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
        <h3 class="home-card-title">${escapeHtml(t.title)}</h3>
        <p class="home-card-desc">${escapeHtml(t.desc)}</p>
      </a>`).join("");
  }
}

/* ---------------- 搜尋（目前搜尋頁面，之後擴充到資料） ---------------- */
function initSearch() {
  const form = document.getElementById("home-search");
  const input = document.getElementById("home-search-input");
  const box = document.getElementById("home-search-results");
  if (!form || !input || !box) return;

  const pages = allPages();
  let results = [];
  let active = -1;

  const score = (page, q) => {
    const title = page.title.toLowerCase();
    if (title === q) return 100;
    if (title.startsWith(q)) return 80;
    if (title.includes(q)) return 60;
    if (page.group.toLowerCase().includes(q)) return 40;
    if ((page.keywords || "").toLowerCase().includes(q)) return 30;
    return 0;
  };

  const render = () => {
    if (!results.length) {
      box.innerHTML = input.value.trim()
        ? `<div class="home-search-empty">找不到「${escapeHtml(input.value.trim())}」相關的頁面</div>`
        : "";
      box.hidden = !input.value.trim();
      return;
    }
    box.innerHTML = results.map((r, i) => `
      <a class="home-search-item${i === active ? " is-active" : ""}" href="${r.url}" role="option" aria-selected="${i === active}">
        <span class="home-search-name">${escapeHtml(r.title)}</span>
        <span class="home-search-group">${escapeHtml(r.group)}</span>
      </a>`).join("");
    box.hidden = false;
  };

  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    active = -1;
    results = q
      ? pages.map((p) => ({ ...p, s: score(p, q) })).filter((p) => p.s > 0).sort((a, b) => b.s - a.s).slice(0, 8)
      : [];
    render();
  });

  input.addEventListener("keydown", (e) => {
    if (!results.length) return;
    if (e.key === "ArrowDown") { active = (active + 1) % results.length; render(); e.preventDefault(); }
    if (e.key === "ArrowUp") { active = (active - 1 + results.length) % results.length; render(); e.preventDefault(); }
    if (e.key === "Escape") { box.hidden = true; }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const target = results[active >= 0 ? active : 0];
    if (target) window.location.href = target.url;
  });

  document.addEventListener("click", (e) => {
    if (!form.contains(e.target)) box.hidden = true;
  });
  input.addEventListener("focus", () => { if (input.value.trim()) render(); });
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

function eventBadge(item, now) {
  const start = item.start_date ? new Date(`${item.start_date}T16:00:00+08:00`) : new Date(0);
  if (now < start) {
    const days = Math.ceil((start - now) / 86400000);
    return `<span class="badge-upcoming">${days} 天後開始</span>`;
  }
  const todayStr = now.toISOString().split("T")[0];
  if (item.end_date === todayStr) return `<span class="badge-urgent">今日結束</span>`;
  if (item.end_date) {
    const days = Math.ceil((new Date(`${item.end_date}T23:59:59+08:00`) - now) / 86400000);
    if (days > 0 && days <= 3) return `<span class="badge-warning">剩 ${days} 天</span>`;
  }
  return `<span class="news-badge-live">進行中</span>`;
}

async function loadNews() {
  const listEl = document.getElementById("news-list");
  const noticeEl = document.getElementById("news-notice");
  const tabs = document.querySelectorAll(".news-tab");
  if (!listEl) return;

  const now = new Date();
  const fmt = (d) => (d ? d.slice(5).replace("-", "/") : "");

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
        if (row.is_tips === "是") { tips.push(lines.join("　")); return; }
        items.push({
          type: "update",
          sortKey: `${row.date || ""}#${String(row.sort_id || 0).padStart(6, "0")}`,
          date: fmt(row.date),
          titleHtml: parseCustomSyntax(lines[0] || ""),
          moreHtml: lines.slice(1).map(parseCustomSyntax).join("<br>"),
          url: "/mo_data/changelog.html",
          external: false,
        });
      });
  }

  if (eventsRes.status === "fulfilled" && !eventsRes.value.error) {
    eventsRes.value.data
      .filter((ev) => !ev.end_date || now < new Date(`${ev.end_date}T14:00:00+08:00`))
      .forEach((ev) => {
        items.push({
          type: "event",
          // 進行中、即將開始的活動視為最新消息
          sortKey: `${now.toISOString().slice(0, 10)}#${ev.start_date || ""}`,
          date: `${fmt(ev.start_date)}~${fmt(ev.end_date)}`,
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
    noticeEl.innerHTML = tips.slice(0, 2).map((t) =>
      `<p class="news-notice-item"><span class="news-tag news-tag-notice">公告</span>${parseCustomSyntax(t)}</p>`).join("");
    noticeEl.hidden = false;
  }

  const renderItem = (it) => {
    const tag = `<span class="news-tag news-tag-${it.type}">${TYPE_LABEL[it.type]}</span>`;
    const date = `<span class="news-date">${escapeHtml(it.date)}</span>`;
    const title = it.url
      ? `<a class="news-title" href="${it.url}"${it.external ? ' target="_blank" rel="noopener noreferrer"' : ""}${it.titleText ? ` title="${escapeHtml(it.titleText)}"` : ""}>${it.titleHtml}</a>`
      : `<span class="news-title">${it.titleHtml}</span>`;
    const more = it.moreHtml ? `<div class="news-more">${it.moreHtml}</div>` : "";
    return `<li class="news-item news-item-${it.type}">${date}${tag}<div class="news-body">${title}${it.badge || ""}${more}</div></li>`;
  };

  const render = (type) => {
    const filtered = type === "all" ? items : items.filter((it) => it.type === type);
    listEl.innerHTML = filtered.length
      ? filtered.slice(0, NEWS_LIMIT).map(renderItem).join("")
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

  if (!items.length) {
    listEl.innerHTML = `<li class="news-empty">消息載入失敗，請稍後再試</li>`;
    return;
  }
  render("all");
}

renderCategories();
initSearch();
loadStats();
loadNews();
