// star_quest.js — 星曜任務：從 Supabase 的 quest_star 讀資料，依「star」分組成分頁
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { renderMarkupEscaped } from '/mo_data/js/markup.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// 特殊標記 ^&…&^：沒寫種類＝亮度提示，也可以寫 ^&茯苓|道具&^ 連到道具頁（見 markup.js）
const rich = (t) => renderMarkupEscaped(t, { defaultKind: "亮" });
const multi = (t, empty = "-") => (t && String(t).trim() ? rich(t).replace(/\r?\n/g, "<br>") : empty);

loadStarTasks();

async function loadStarTasks() {
  const container = document.getElementById("starContainer");
  container.innerHTML = '<p class="mo-state is-loading">資料載入中…</p>';

  const { data, error } = await supabase
    .from("quest_star")
    .select("*")
    .order("sort_id", { ascending: true })
    .order("id", { ascending: true });

  if (error || !data) {
    console.error("❌ 星曜任務載入失敗：", error);
    container.innerHTML = '<p class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</p>';
    return;
  }
  initStarTasks(data);
  openFromQuery();
}

// 分組任務 → 上方分頁按鈕、下方每組的任務卡片
function initStarTasks(data) {
  const container = document.getElementById("starContainer");

  const grouped = new Map();
  data.forEach((task) => {
    const key = task.star || "其他";
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(task);
  });

  const tabBar = document.createElement("div");
  tabBar.className = "star-tabs";
  tabBar.setAttribute("role", "tablist");

  const contents = document.createElement("div");
  contents.className = "tab-contents";

  [...grouped.keys()].forEach((starName, index) => {
    const tabId = `tab-${index}`;
    const isFirst = index === 0;

    const tabBtn = document.createElement("button");
    tabBtn.type = "button";
    tabBtn.className = "tab-btn" + (isFirst ? " active" : "");
    tabBtn.textContent = starName;
    tabBtn.dataset.target = tabId;
    tabBar.appendChild(tabBtn);

    const tabContent = document.createElement("div");
    tabContent.className = "tab-content" + (isFirst ? " active" : "");
    tabContent.id = tabId;

    tabContent.innerHTML = grouped.get(starName).map((task) => `
      <div class="mission-card" id="star-${task.id}" data-name="${esc(task.quest_name)}">
        <h3>${esc(task.quest_name)}</h3>
        <table class="mission-table">
          <tr><td>任務地區</td><td>${multi(task.start)}</td></tr>
          <tr><td>準備道具</td><td>${multi(task.material)}</td></tr>
          <tr><td>任務條件</td><td>${multi(task.restriction)}</td></tr>
          <tr><td>任務流程</td><td>${multi(task.process)}</td></tr>
          <tr><td>任務獎勵</td><td>${multi(task.award)}</td></tr>
          ${task.remark && task.remark.trim() ? `<tr><td>備註</td><td>${multi(task.remark)}</td></tr>` : ""}
        </table>
      </div>`).join("");

    contents.appendChild(tabContent);
  });

  container.innerHTML = "";
  container.append(tabBar, contents);

  tabBar.addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (btn) showTab(btn.dataset.target);
  });
}

function showTab(tabId) {
  document.querySelectorAll(".star-tabs .tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.target === tabId));
  document.querySelectorAll(".tab-content").forEach((c) => c.classList.toggle("active", c.id === tabId));
}

// 從全站搜尋點進來（?q=任務名稱）：切到那一組、捲到那張卡片並標示
function openFromQuery() {
  const q = (new URLSearchParams(location.search).get("q") || "").trim();
  if (!q) return;
  const card = [...document.querySelectorAll(".mission-card[data-name]")].find((c) => c.dataset.name === q);
  if (!card) return;
  showTab(card.closest(".tab-content").id);
  card.classList.add("is-hit");
  card.scrollIntoView({ block: "start" });
}
