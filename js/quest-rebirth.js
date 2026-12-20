// quest-rebirth.js — 轉生任務：從 Supabase 的 quest_rebirth 讀資料
// 一列一個區塊；section 相同的放在同一張卡片，有 step_label 的排成時間軸。
// content 的簡單格式（後台編輯用）：
//   一般文字：直接打，換行就是換行
//   **文字**：標成重點色
//   (32，71)：座標會自動標示
//   @ 標籤：數值          → 小資訊卡
//   | 欄1 | 欄2 | 欄3 |   → 表格（連續幾行是一張表，第一行是表頭）
//   ^&茯苓|道具&^         → 特殊標記（連結、亮度提示，見 markup.js）
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { renderMarkupEscaped } from '/mo_data/js/markup.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

loadRebirth();

async function loadRebirth() {
  const container = document.getElementById("rebirthContainer");
  container.innerHTML = '<p class="mo-state is-loading">資料載入中…</p>';

  const { data, error } = await supabase
    .from("quest_rebirth")
    .select("*")
    .order("sort_id", { ascending: true })
    .order("id", { ascending: true });

  if (error || !data) {
    console.error("❌ 轉生任務載入失敗：", error);
    container.innerHTML = '<p class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</p>';
    return;
  }
  container.innerHTML = render(data);
}

// 依 section 分卡片（照第一次出現的順序），卡片內連續的步驟列收進同一條時間軸
function render(rows) {
  const sections = new Map();
  rows.forEach((r) => {
    const key = (r.section || "").trim() || "其他";
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(r);
  });

  return [...sections].map(([title, items]) => {
    let html = "";
    let steps = [];
    const flush = () => {
      if (steps.length) html += `<div class="timeline">${steps.join("")}</div>`;
      steps = [];
    };
    items.forEach((r) => {
      if (r.step_label && r.step_label.trim()) {
        steps.push(`
          <div class="step-box">
            <div class="step-dot"></div>
            <div class="step-content">
              <div class="step-header"><span>${esc(r.step_label.trim())}</span> ${esc(r.title || "")}</div>
              ${renderContent(r.content)}
              ${renderImage(r)}
            </div>
          </div>`);
      } else {
        flush();
        if (r.title && r.title.trim()) html += `<h4 class="rb-subtitle">${esc(r.title.trim())}</h4>`;
        html += renderContent(r.content) + renderImage(r);
      }
    });
    flush();
    return `<div class="mission-card"><h3>${esc(title)}</h3>${html}</div>`;
  }).join("");
}

function renderImage(r) {
  if (!r.image || !r.image.trim()) return "";
  const src = `/mo_data/pic/quest/${encodeURIComponent(r.image.trim())}`;
  const alt = esc(r.title || r.section || "任務圖片");
  return `<div class="rb-image"><img src="${src}" class="mission-img" alt="${alt}" loading="lazy" onerror="this.parentNode.remove()"></div>`;
}

// 特殊標記先換成佔位符，表格的「|」、資訊卡的「：」才不會切到標記裡面
let marks = [];
const MARK_SLOT = /\u0000(\d+)\u0000/g;

// 行內格式：先跳脫，再處理 **重點** 與座標，最後放回特殊標記
function inline(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<span class="highlight">$1</span>')
    .replace(/[(（]\s*\d+\s*[,，]\s*\d+\s*[)）]/g, '<span class="coord">$&</span>')
    .replace(MARK_SLOT, (_, i) => renderMarkupEscaped(marks[i], { defaultKind: "亮" }));
}

// 把 content 拆成段落／資訊卡／表格
function renderContent(content) {
  marks = [];
  const masked = String(content || "").replace(/\^&[\s\S]*?&\^/g, (m) => `\u0000${marks.push(m) - 1}\u0000`);
  const lines = masked.split(/\r?\n/);
  const out = [];
  let para = [], reqs = [], table = [];

  const flushPara = () => { if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`); para = []; };
  const flushReqs = () => {
    if (reqs.length) {
      out.push(`<div class="requirement-grid">${reqs.map((line) => {
        const m = line.match(/^(.*?)[：:](.*)$/);
        const label = m ? m[1].trim() : "";
        const value = m ? m[2].trim() : line;
        return `<div class="req-card">${label ? `<span class="req-label">${inline(label)}</span>` : ""}<span class="req-value">${inline(value)}</span></div>`;
      }).join("")}</div>`);
    }
    reqs = [];
  };
  const flushTable = () => {
    if (table.length) {
      const cells = (line) => line.replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
      const [head, ...body] = table.map(cells);
      out.push(`<div class="rb-table-wrap"><table class="mission-table">
        <thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead>
        <tbody>${body.map((row) => `<tr>${row.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody>
      </table></div>`);
    }
    table = [];
  };
  const flushAll = () => { flushPara(); flushReqs(); flushTable(); };

  lines.forEach((raw) => {
    const line = raw.trim();
    if (!line) { flushAll(); return; }
    if (line.startsWith("|")) { flushPara(); flushReqs(); table.push(line); return; }
    if (line.startsWith("@")) { flushPara(); flushTable(); reqs.push(line.replace(/^@\s*/, "")); return; }
    flushReqs(); flushTable();
    para.push(line);
  });
  flushAll();
  return out.join("");
}
