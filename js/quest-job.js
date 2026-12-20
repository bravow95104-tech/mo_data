// quest-job.js — 轉職任務：從 Supabase 的 quest_job 讀資料
// 轉職任務是一條連續流程：上方放步驟快速跳轉，下面依序列出每個任務
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { renderMarkupEscaped } from '/mo_data/js/markup.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// 特殊標記 ^&…&^：沒寫種類＝亮度提示，也可以寫 ^&茯苓|道具&^ 連到道具頁（見 markup.js）
const rich = (t) => renderMarkupEscaped(t, { defaultKind: "亮" });
const multi = (t, empty = "-") => (t && String(t).trim() ? rich(t).replace(/\r?\n/g, "<br>") : empty);
const isTrue = (v) => v === true || String(v).toLowerCase() === "true";

loadJobTasks();

async function loadJobTasks() {
  const container = document.getElementById("starContainer");
  container.innerHTML = '<p class="mo-state is-loading">資料載入中…</p>';

  const { data, error } = await supabase
    .from("quest_job")
    .select("*")
    .order("sort_id", { ascending: true })
    .order("id", { ascending: true });

  if (error || !data) {
    console.error("❌ 轉職任務載入失敗：", error);
    container.innerHTML = '<p class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</p>';
    return;
  }
  initJobTasks(data);
  openFromQuery();
}

function initJobTasks(data) {
  const container = document.getElementById("starContainer");

  const nav = document.createElement("nav");
  nav.className = "star-tabs step-nav";
  nav.setAttribute("aria-label", "轉職任務步驟");

  const list = document.createElement("div");
  list.className = "tab-contents";

  data.forEach((task, i) => {
    const id = `job-step-${i + 1}`;
    const name = esc(task.quest_name);

    const link = document.createElement("a");
    link.className = "tab-btn";
    link.href = `#${id}`;
    link.innerHTML = `<span class="step-no">${i + 1}</span>${name}`;
    nav.appendChild(link);

    let imageRow = "";
    if (task.image && task.image.trim()) {
      const imgSrc = `/mo_data/pic/quest/${encodeURIComponent(task.image.trim().toLowerCase())}`;
      imageRow = `
        <tr>
          <td>任務參考圖</td>
          <td>
            <div class="mission-image-box">
              <img src="${imgSrc}" class="mission-img" alt="${name} 參考圖" loading="lazy" onerror="this.closest('tr').style.display='none'">
            </div>
          </td>
        </tr>`;
    }

    // checklist 為 true 的任務：流程每一行變成可打勾的方塊（只在畫面上，不存任何紀錄）
    const processHtml = isTrue(task.checklist) ? buildChecklist(task.process, id) : multi(task.process);

    const card = document.createElement("div");
    card.className = "mission-card";
    card.id = id;
    card.dataset.name = task.quest_name || "";
    card.innerHTML = `
      <h3><span class="step-no">${i + 1}</span>${name}</h3>
      <table class="mission-table">
        <tr><td>任務條件</td><td>${multi(task.restriction)}</td></tr>
        <tr><td>任務流程</td><td>${processHtml}</td></tr>
        <tr><td>任務獎勵</td><td>${multi(task.award)}</td></tr>
        ${task.remark && task.remark.trim() ? `<tr><td>備註</td><td>${multi(task.remark)}</td></tr>` : ""}
        ${imageRow}
      </table>`;
    list.appendChild(card);
  });

  container.innerHTML = "";
  container.append(nav, list);

  // 打勾時更新「已準備 X / N」
  list.addEventListener("change", (e) => {
    const box = e.target.closest(".prep-list");
    if (!box) return;
    const all = box.querySelectorAll("input[type=checkbox]");
    const done = box.querySelectorAll("input[type=checkbox]:checked").length;
    box.querySelector(".prep-count").textContent = `已準備 ${done} / ${all.length}`;
    box.classList.toggle("is-done", done === all.length);
  });

  // 網址帶 #job-step-N 時，資料載入後才有那張卡片，補捲一次
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView({ block: "start" });
}

function buildChecklist(text, id) {
  const items = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\d+[.、．]\s*/, "").trim())
    .filter(Boolean);
  if (!items.length) return "-";
  const lis = items.map((item, i) => `
      <li>
        <label>
          <input type="checkbox" id="${id}-item-${i + 1}">
          <span>${rich(item)}</span>
        </label>
      </li>`).join("");
  return `
    <div class="prep-list">
      <ul>${lis}</ul>
      <div class="prep-count">已準備 0 / ${items.length}</div>
    </div>`;
}

// 從全站搜尋點進來（?q=任務名稱）：捲到那張卡片並標示
function openFromQuery() {
  const q = (new URLSearchParams(location.search).get("q") || "").trim();
  if (!q) return;
  const card = [...document.querySelectorAll(".mission-card[data-name]")].find((c) => c.dataset.name === q);
  if (!card) return;
  card.classList.add("is-hit");
  card.scrollIntoView({ block: "start" });
}
