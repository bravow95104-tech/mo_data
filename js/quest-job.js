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

    // 流程的每個步驟都可以打勾（勾選記在玩家自己的瀏覽器，下次回來還在）
    const processHtml = buildChecklist(task.process, id, task.quest_name);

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

  // 打勾時更新「已完成 X / N」，並記住勾了哪些
  const updateCount = (box) => {
    const all = box.querySelectorAll("input[type=checkbox]");
    const done = box.querySelectorAll("input[type=checkbox]:checked").length;
    box.querySelector(".prep-count").textContent = `已完成 ${done} / ${all.length}`;
    box.classList.toggle("is-done", done === all.length);
  };
  const saved = loadChecks();
  list.querySelectorAll(".prep-list").forEach((box) => {
    const got = new Set(saved[box.dataset.quest] || []);
    box.querySelectorAll("input[type=checkbox]").forEach((cb) => { cb.checked = got.has(cb.dataset.item); });
    updateCount(box);
  });
  const saveBox = (box) => {
    const all = loadChecks();
    const items = [...box.querySelectorAll("input[type=checkbox]:checked")].map((cb) => cb.dataset.item);
    if (items.length) all[box.dataset.quest] = items; else delete all[box.dataset.quest];
    try { localStorage.setItem(CHECK_KEY, JSON.stringify(all)); } catch (e) { /* 存不了就只在畫面上 */ }
  };
  list.addEventListener("change", (e) => {
    const box = e.target.closest(".prep-list");
    if (!box) return;
    updateCount(box);
    saveBox(box);
  });
  list.addEventListener("click", (e) => {
    const btn = e.target.closest(".prep-clear");
    if (!btn) return;
    const box = btn.closest(".prep-list");
    box.querySelectorAll("input[type=checkbox]").forEach((cb) => { cb.checked = false; });
    updateCount(box);
    saveBox(box);
  });

  // 網址帶 #job-step-N 時，資料載入後才有那張卡片，補捲一次
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView({ block: "start" });
}

const CHECK_KEY = "mo_job_checklist";
function loadChecks() {
  try { return JSON.parse(localStorage.getItem(CHECK_KEY) || "{}") || {}; } catch (e) { return {}; }
}

// 有編號的行（1. 2. 3.）才是可打勾的步驟；沒編號的行（※、●、縮排）是上一步的說明，接在該步驟下面、不給方塊
// 整段都沒有編號時，每一行各自是一個步驟
const STEP_RE = /^\s*(\d+)[.、．]\s*(?:\1[.、．]\s*)?/;
function parseSteps(text) {
  const lines = String(text || "").split(/\r?\n/).filter((line) => line.trim());
  const numbered = lines.some((line) => STEP_RE.test(line));
  const steps = [];
  lines.forEach((line) => {
    const m = line.match(STEP_RE);
    if (m || !numbered) {
      steps.push({ no: m ? m[1] : "", text: line.replace(STEP_RE, "").trim(), notes: [] });
      return;
    }
    // 第一步之前就有說明：放在一個沒有方塊的項目裡
    if (!steps.length) steps.push({ text: "", notes: [] });
    steps[steps.length - 1].notes.push({ text: line.trim(), sub: /^\u3000{2}/.test(line) });
  });
  return steps;
}

function buildChecklist(text, id, questName) {
  const steps = parseSteps(text);
  if (!steps.length) return "-";
  const lis = steps.map((step, i) => {
    const label = step.text ? `
        <label>
          <input type="checkbox" id="${id}-item-${i + 1}" data-item="${esc(step.text)}">
          <span>${step.no ? `${step.no}. ` : ""}${rich(step.text)}</span>
        </label>` : "";
    const notes = step.notes.map((n) => `<div class="prep-note${n.sub ? " is-sub" : ""}">${rich(n.text)}</div>`).join("");
    return `<li>${label}${notes}</li>`;
  }).join("");
  return `
    <div class="prep-list" data-quest="${esc(questName || id)}">
      <ul>${lis}</ul>
      <div class="prep-foot">
        <span class="prep-count"></span>
        <button type="button" class="prep-clear">全部清除</button>
      </div>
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
