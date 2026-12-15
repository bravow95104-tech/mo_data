// 角色成長試算：依職業、性別、轉生、等級算出屬性，再換算成能力值；可再穿上裝備
// 公式來源：官方職業介紹頁（初始配點、每級自動配點）＋ 玩家實測（空裝 10 個職業、裝備 10 個進階職業）
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";
import { SUPABASE_URL, SUPABASE_KEY } from "./supabase-config.js";

// 屬性順序與遊戲狀態視窗一致：力量、敏捷、智慧、體質、運氣
const ATTRS = [
  { key: "str", label: "力量" },
  { key: "dex", label: "敏捷" },
  { key: "int", label: "智慧" },
  { key: "con", label: "體質" },
  { key: "luk", label: "運氣" },
];

// 基礎職業：初始配點（依性別）與每級自動配點（共 15 點），數字順序同 ATTRS
const BASE_JOBS = {
  劍客: { adv: ["霸王", "武神"], grow: [4, 3, 2, 4, 2], init: { 男: [14, 11, 12, 14, 10], 女: [12, 13, 12, 12, 12] } },
  術士: { adv: ["血魔", "仙術士"], grow: [2, 3, 5, 2, 3], init: { 男: [12, 11, 15, 12, 11], 女: [10, 13, 15, 10, 13] } },
  風水: { adv: ["天師", "尊者"], grow: [3, 2, 3, 3, 4], init: { 男: [13, 10, 13, 13, 12], 女: [11, 12, 13, 11, 14] } },
  藥師: { adv: ["醫仙", "蠱醫"], grow: [2, 3, 4, 3, 3], init: { 男: [12, 11, 14, 13, 11], 女: [10, 13, 14, 11, 13] } },
  巧匠: { adv: ["夜行", "機關匠"], grow: [3, 4, 2, 3, 3], init: { 男: [13, 12, 12, 13, 11], 女: [11, 14, 12, 11, 13] } },
};
const FREE_PER_LEVEL = [3, 5, 7, 9]; // 0～3 轉每升一級的自由點數
// 極限等級 1～10 每升一級可兌換的屬性點（同「極限能力」頁的屬性點表）
const LIMIT_POINTS = [5, 5, 5, 10, 10, 20, 20, 30, 30, 50];
const BASE_MAX_LEVEL = 80; // 基礎職業等級上限，且只能 0 轉

// ===== 裝備規則（玩家實測） =====
// 武器攻擊換算：每個進階職業各有比例（每職業 3 把武器反推，攻擊很高時可能差 1）
// sort＝一般武器種類；kw＝極限／新城寨系列武器用名稱判斷；dex＝拿武器時敏捷也算進物理強度
export const WEAPON_RULES = {
  武神: { sort: "大刀", kw: /刀|刃/, stat: "patk", k: 0.504 },
  霸王: { sort: "長戟", kw: /戟|槍/, stat: "patk", k: 0.488 },
  仙術士: { sort: "軟劍", kw: /劍/, stat: "matk", k: 0.529 },
  血魔: { sort: "長鞭", kw: /鞭/, stat: "matk", k: 0.272 },
  尊者: { sort: "禪杖", kw: /杖/, stat: "matk", k: 0.428 },
  天師: { sort: "長棍", kw: /柱|棍/, stat: "matk", k: 0.406 },
  醫仙: { sort: "竹簡", kw: /詔書|天書|卷/, stat: "matk", k: 0.605 },
  蠱醫: { sort: "葫蘆", kw: /葫/, stat: "matk", k: 0.52 },
  夜行: { sort: "大型十字弩", kw: /弩/, stat: "patk", k: 0.695, dex: true },
  機關匠: { sort: "火箭筒", kw: /砲|炮/, stat: "patk", k: 0.807, dex: true },
};
const AMMO_SORTS = ["符紙", "弩箭", "大型弩箭", "火炮彈藥"];
// 哪些職業用哪種彈藥（玩家確認）；其他職業沒有彈藥
const AMMO_OF_JOB = { 風水: "符紙", 尊者: "符紙", 天師: "符紙", 巧匠: "弩箭", 夜行: "大型弩箭", 機關匠: "火炮彈藥" };
const SERIES_JOBS = ["極限裝備", "新城寨裝備"];

// 字首倍率（同「裝備資訊」頁）：[攻擊或防禦, 命中或閃避]
const PREFIX = {
  weapon: { 精湛: [1.3, 1.3], 輕快: [1.3, 1.3], 鋒利: [1.3, 1], 威力: [1.15, 1], 靈巧: [1.15, 1.15], 耐用: [1, 1.15], 強襲: [1.15, 1], 迅擊: [1, 1.15], 堅固: [1, 1] },
  armor: { 華麗: [1.3, 1.3], 迴避: [1.3, 1.3], 堅硬: [1.3, 1], 保護: [1.15, 1], 流動: [1.15, 1.15], 耐用: [1, 1.15], 屏障: [1.15, 1], 機動: [1, 1.15], 堅固: [1, 1] },
};
// 加工 +1～+9、精煉 1～20 的倍率（巴哈姆特天外板玩家整理）
const PROCESS_A = [0, 0.05, 0.1, 0.15, 0.25, 0.35, 0.45, 0.6, 0.75, 0.9];
const REFINE_B = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.9, 1.05, 1.2, 1.35, 1.5, 1.7, 1.9, 2.1, 2.3, 2.5];
const EPS = 1e-7; // 避免浮點誤差讓整數被捨去成少 1

// 裝備單項數值：字首 → 加工 → 精煉，每一步都捨去小數
export function gearValue(base, prefixRate, n, m) {
  const v = Math.floor(base * prefixRate + EPS);
  if (m > 0) return Math.floor(v * (1 + PROCESS_A[n] + REFINE_B[m]) + n + m + 1 + EPS);
  if (n > 0) return Math.floor(v * (1 + PROCESS_A[n]) + n + EPS);
  return v;
}

// 裝備說明文字裡的加成：能算進能力值的列入 counted，其他列入 others
const BONUS_NAMES = {
  力量: "str", 敏捷: "dex", 敏: "dex", 智慧: "int", 智: "int", 智力: "int", 體質: "con", 運氣: "luk",
  HP: "hp", 最大HP: "hp", HP最大值: "hp", MP: "mp", mp: "mp", 最大MP: "mp", 最大mp: "mp", MP最大值: "mp",
  物理強度: "patk", 物強強度: "patk", 法術強度: "matk", 防禦力: "def", 防禦: "def", 防禦值: "def",
  法術防禦: "mdef", 法術防禦力: "mdef", 技能命中: "hit", 技能迴避: "eva", 閃避值: "eqEva", 閃避: "eqEva",
};
export function parseBonuses(text) {
  const counted = {};
  const others = [];
  const re = /([A-Za-z一-鿿]+)\s*[+＋]\s*(\d+)\s*(%?)/g;
  let m;
  while ((m = re.exec(text || ""))) {
    const key = !m[3] && BONUS_NAMES[m[1]];
    if (key) counted[key] = (counted[key] || 0) + Number(m[2]);
    else others.push(`${m[1]}+${m[2]}${m[3]}`);
  }
  return { counted, others };
}

// 能力值（小數無條件捨去）
// white＝角色本身屬性；bonus＝裝備／其他加成（屬性與能力值）；eqDef＝裝備防禦合計；weapon＝{ atk, hit }
export function calcStats({ job, level, white, bonus = {}, eqDef = 0, weapon = null }) {
  const b = (k) => bonus[k] || 0;
  const t = {};
  ATTRS.forEach(({ key }) => (t[key] = white[key] + b(key)));
  const rule = weapon ? WEAPON_RULES[job] : null;
  const wAtk = rule ? Math.floor(weapon.atk * rule.k + EPS) : 0;
  const wHit = rule ? Math.floor((weapon.hit * 2) / 10) : 0;
  return {
    HP: t.con * 10 + 100 + b("hp"),
    MP: t.int * 5 + b("mp"),
    物理強度: t.str + Math.floor(t.luk / 3) + (rule && rule.stat === "patk" ? wAtk : 0) + (rule && rule.dex ? t.dex : 0) + b("patk"),
    法術強度: t.int + Math.floor(t.luk / 3) + (rule && rule.stat === "matk" ? wAtk : 0) + b("matk"),
    防禦力: Math.floor(t.con / 5) + 10 + eqDef + b("def"),
    法術防禦: Math.floor(t.int / 2) + level + b("mdef"),
    // 敏捷 × 1.2：角色本身與裝備加成各自捨去
    技能命中: Math.floor((white.dex * 12) / 10) + Math.floor((b("dex") * 12) / 10) + t.luk + wHit + b("hit"),
    // 技能迴避不吃裝備的敏捷、運氣
    技能迴避: white.dex + Math.floor((white.luk * 8) / 10) + b("eva"),
  };
}

// ===== 頁面 =====
const $ = (id) => document.getElementById(id);
const jobSel = $("cg-job");

function initPage() {
  const rebirthSel = $("cg-rebirth");
  const levelInput = $("cg-level");
  const limitSel = $("cg-limit");
  const attrBody = $("cg-attr-body");
  const statsBox = $("cg-stats");

  // 職業選單：依基礎職業分組，基礎職業本身也可以選
  Object.entries(BASE_JOBS).forEach(([base, info]) => {
    const group = document.createElement("optgroup");
    group.label = base;
    [base, ...info.adv].forEach((name) => {
      const opt = document.createElement("option");
      opt.value = name;
      opt.dataset.base = base;
      opt.textContent = name === base ? base + "（基礎）" : name;
      group.appendChild(opt);
    });
    jobSel.appendChild(group);
  });
  jobSel.value = "武神";

  // 極限等級選單：顯示累計可得的屬性點
  let limitSum = 0;
  for (let lv = 0; lv <= LIMIT_POINTS.length; lv++) {
    if (lv > 0) limitSum += LIMIT_POINTS[lv - 1];
    const opt = document.createElement("option");
    opt.value = lv;
    opt.textContent = lv === 0 ? "無" : `${lv} 級（+${limitSum} 點）`;
    limitSel.appendChild(opt);
  }

  // 屬性表：每列一個自由點數輸入框
  const freeInputs = {};
  ATTRS.forEach((attr) => {
    const tr = document.createElement("tr");
    tr.innerHTML =
      `<th scope="row">${attr.label}</th>` +
      `<td class="cg-auto" data-label="職業自動配點"></td>` +
      `<td data-label="自由點數"><input type="number" min="0" step="1" value="0" inputmode="numeric" aria-label="${attr.label}自由點數" /></td>` +
      `<td class="cg-sum" data-label="合計"></td>`;
    freeInputs[attr.key] = tr.querySelector("input");
    attrBody.appendChild(tr);
  });

  const toInt = (el, min) => {
    const n = Math.floor(Number(el.value));
    return Number.isFinite(n) && n >= min ? n : min;
  };

  const gear = createGear({
    getJob: () => jobSel.value,
    getBase: () => jobSel.selectedOptions[0].dataset.base,
    onChange: update,
  });

  function update() {
    const opt = jobSel.selectedOptions[0];
    const base = BASE_JOBS[opt.dataset.base];
    const sex = document.querySelector('input[name="cg-sex"]:checked').value;

    // 基礎職業：只能 0 轉、等級最高 80
    const isBase = opt.value === opt.dataset.base;
    [...rebirthSel.options].forEach((o) => (o.disabled = isBase && o.value !== "0"));
    if (isBase) rebirthSel.value = "0";
    levelInput.max = isBase ? BASE_MAX_LEVEL : "";
    if (isBase && Number(levelInput.value) > BASE_MAX_LEVEL) levelInput.value = BASE_MAX_LEVEL;
    $("cg-job-note").hidden = !isBase;

    const level = toInt(levelInput, 1);
    const ups = level - 1; // 1 等沒有點數，2 等起才配點

    const levelFree = ups * FREE_PER_LEVEL[Number(rebirthSel.value)];
    const limitFree = LIMIT_POINTS.slice(0, Number(limitSel.value)).reduce((a, b) => a + b, 0);
    const totalFree = levelFree + limitFree;
    let usedFree = 0;
    const white = {};

    attrBody.querySelectorAll("tr").forEach((tr, i) => {
      const key = ATTRS[i].key;
      const auto = base.init[sex][i] + base.grow[i] * ups;
      const free = toInt(freeInputs[key], 0);
      usedFree += free;
      white[key] = auto + free;
      tr.querySelector(".cg-auto").textContent = auto.toLocaleString();
    });

    const left = totalFree - usedFree;
    $("cg-total").textContent = totalFree.toLocaleString();
    $("cg-breakdown").textContent = limitFree
      ? `（升級 ${levelFree.toLocaleString()} ＋ 極限 ${limitFree} 點）`
      : "";
    const leftEl = $("cg-left");
    leftEl.textContent = left.toLocaleString();
    leftEl.parentElement.classList.toggle("is-over", left < 0);

    // 裝備與其他加成
    const g = gear.summary();
    const bonus = g.bonus;
    const hasGear = g.count > 0;

    // 屬性表的合計：角色本身，有裝備加成時在後面標示
    attrBody.querySelectorAll("tr").forEach((tr, i) => {
      const key = ATTRS[i].key;
      const add = bonus[key] || 0;
      tr.querySelector(".cg-sum").innerHTML =
        white[key].toLocaleString() + (add ? ` <span class="cg-plus">${add > 0 ? "+" : ""}${add}</span>` : "");
    });

    const job = jobSel.value;
    const bare = calcStats({ job, level, white });
    const full = calcStats({ job, level, white, bonus, eqDef: g.def, weapon: g.weapon });

    $("cg-stat-title").textContent = hasGear ? "能力值（含裝備）" : "能力值（空裝）";
    statsBox.innerHTML = Object.keys(full)
      .map((label) => {
        const diff = full[label] - bare[label];
        const sub =
          hasGear && diff !== 0
            ? `<small>空裝 ${bare[label].toLocaleString()}　裝備 ${diff > 0 ? "+" : ""}${diff.toLocaleString()}</small>`
            : "";
        return `<div class="cg-stat"><span>${label}</span><strong>${full[label].toLocaleString()}</strong>${sub}</div>`;
      })
      .join("");
  }

  [jobSel, rebirthSel, levelInput, limitSel, ...Object.values(freeInputs)].forEach((el) =>
    el.addEventListener("input", update)
  );
  jobSel.addEventListener("input", () => {
    gear.onJobChange();
    // 統計：大家最常算哪個職業
    if (window.MoStats) window.MoStats.event("角色成長試算/職業/" + jobSel.value, "角色成長試算選擇職業");
  });
  document.querySelectorAll('input[name="cg-sex"]').forEach((el) => el.addEventListener("change", update));
  $("cg-reset").addEventListener("click", () => {
    Object.values(freeInputs).forEach((el) => (el.value = 0));
    update();
  });

  update();
}

// ===== 裝備欄 =====
const SLOTS = [
  { key: "HEAD", label: "頭" },
  { key: "EYES", label: "眼" },
  { key: "MOUTH", label: "嘴" },
  { key: "BODY", label: "身" },
  { key: "WEAPON", label: "武器" },
  { key: "AMMO", label: "彈藥" },
  { key: "FEET", label: "腳" },
  { key: "RIDE", label: "座騎" },
];
const HAT_SORTS = ["布帽", "皮帽", "頭盔", "合金戰盔", "彩帽", "硬皮帽"];
const BODY_SORTS = ["彩衣", "合金戰甲", "硬皮甲", "盔甲", "布袍", "皮甲"];
const FEET_SORTS = ["甲靴", "布靴", "皮靴", "彩鞋", "合金戰靴", "硬皮靴"];
// 防具分三類，依基礎職業決定能穿哪一類（從極限、新城寨套裝的武器與防具對出來，玩家確認）
const ARMOR_LINE_OF_JOB = { 劍客: "戰", 巧匠: "皮", 術士: "法", 風水: "法", 藥師: "法" };
const ARMOR_SORT_LINE = {
  頭盔: "戰", 盔甲: "戰", 甲靴: "戰", 合金戰盔: "戰", 合金戰甲: "戰", 合金戰靴: "戰",
  布帽: "法", 布袍: "法", 布靴: "法", 彩帽: "法", 彩衣: "法", 彩鞋: "法",
  皮帽: "皮", 皮甲: "皮", 皮靴: "皮", 硬皮帽: "皮", 硬皮甲: "皮", 硬皮靴: "皮",
};
// 極限、新城寨系列：依套裝名稱（不泯錕鋙用套裝名稱最後一個字：戰／法／皮）
const ARMOR_SET_LINE = { 狂龍: "戰", 絕世無雙: "戰", 總戎: "皮", 撼天震地: "皮", 兩儀: "法", 兩儀太極: "法", 光焰萬丈: "法" };
function armorLine(row) {
  if (!SERIES_JOBS.includes(row.job)) return ARMOR_SORT_LINE[row.sort] || null;
  const key = row.setKey;
  if (ARMOR_SET_LINE[key]) return ARMOR_SET_LINE[key];
  const last = key.slice(-1);
  return ["戰", "法", "皮"].includes(last) ? last : null;
}

// 每件裝備可自己填的額外加成（鑲嵌、銘文、卡片等，資料庫沒有）
const EXTRA_FIELDS = [
  ["str", "力量"], ["dex", "敏捷"], ["int", "智慧"], ["con", "體質"], ["luk", "運氣"],
  ["hp", "最大HP"], ["mp", "最大MP"], ["patk", "物理強度"], ["matk", "法術強度"], ["def", "防禦力"],
  ["mdef", "法術防禦"], ["hit", "技能命中"], ["eva", "技能迴避"],
];
const ACC_SLOT = { 頭飾: "HEAD", 眼鏡: "EYES", 嘴巴: "MOUTH", 座騎: "RIDE" };
const BONUS_LABEL = { str: "力量", dex: "敏捷", int: "智慧", con: "體質", luk: "運氣", hp: "最大HP", mp: "最大MP", patk: "物理強度", matk: "法術強度", def: "防禦力", mdef: "法術防禦", hit: "技能命中", eva: "技能迴避", eqEva: "閃避值" };

const lvNum = (lv) => parseInt(lv, 10) || 0;
const num = (v) => parseInt(v, 10) || 0;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// 防具屬於哪一格：一般防具看種類，極限／新城寨系列看名稱
function armorSlot(row) {
  if (row.sort === "坐騎") return "RIDE";
  if (!SERIES_JOBS.includes(row.job)) {
    if (HAT_SORTS.includes(row.sort)) return "HEAD";
    if (BODY_SORTS.includes(row.sort)) return "BODY";
    if (FEET_SORTS.includes(row.sort)) return "FEET";
    return null;
  }
  if (/靴|鞋/.test(row.item)) return "FEET";
  if (/帽|盔|冠/.test(row.item)) return "HEAD";
  if (/甲|袍|衣/.test(row.item)) return "BODY";
  return null;
}

function createGear({ getJob, getBase, onChange }) {
  const grid = $("cg-gear-grid");
  const editor = $("cg-gear-editor");
  const statusEl = $("cg-gear-status");
  const searchEl = $("cg-gear-search");
  const itemSel = $("cg-gear-item");
  const prefixSel = $("cg-gear-prefix");
  const processSel = $("cg-gear-process");
  const refineSel = $("cg-gear-refine");
  const infoEl = $("cg-gear-info");
  const extraDetails = $("cg-gear-extra");

  // 額外加成欄位
  const extraInputs = {};
  EXTRA_FIELDS.forEach(([key, label]) => {
    const wrap = document.createElement("label");
    wrap.className = "cg-field";
    wrap.innerHTML = `<span>${label}</span><input type="number" step="1" value="0" inputmode="numeric" />`;
    const input = wrap.querySelector("input");
    input.addEventListener("input", () => {
      const w = worn[active];
      if (!w) return;
      const n = Math.floor(Number(input.value));
      w.extra[key] = Number.isFinite(n) ? n : 0;
      renderSlots();
      renderInfo();
      onChange();
    });
    extraInputs[key] = input;
    $("cg-extra-fields").appendChild(wrap);
  });
  const hasExtra = (w) => Object.values(w.extra).some((v) => v !== 0);

  const worn = {}; // slot → { row, prefix, n, m }
  const missingPics = new Set(); // 沒有圖片的裝備，重畫時不再嘗試載入
  let rows = [];
  let active = "WEAPON";
  let loaded = false;

  for (let i = 0; i <= 9; i++) processSel.add(new Option(i ? `+${i}` : "無", i));
  for (let i = 0; i <= 20; i++) refineSel.add(new Option(i ? `精煉 ${i}` : "無", i));

  SLOTS.forEach((s) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cg-slot";
    btn.dataset.slot = s.key;
    btn.style.gridArea = s.key.toLowerCase();
    btn.addEventListener("click", () => {
      select(s.key);
      // 手機上選單在格子下方，點格子後捲過去
      if (loaded && window.matchMedia("(max-width: 768px)").matches) {
        itemSel.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
    grid.appendChild(btn);
  });

  const slotLabel = (slot) => SLOTS.find((s) => s.key === slot).label;

  function listFor(slot) {
    const job = getJob();
    const base = getBase();
    const isBase = job === base;
    const rule = WEAPON_RULES[job];
    const line = ARMOR_LINE_OF_JOB[base];
    return rows.filter((r) => {
      if (r.slot !== slot) return false;
      if (slot === "WEAPON") {
        if (rule) return r.sort === rule.sort || (SERIES_JOBS.includes(r.job) && rule.kw.test(r.item));
        return r.job === "基礎職業"; // 基礎職業：列出所有基礎武器
      }
      if (slot === "AMMO") {
        if (r.sort !== AMMO_OF_JOB[job]) return false;
        return !isBase || r.job === "基礎職業";
      }
      // 帽子、衣服、鞋子：只列這個職業能穿的那一類；飾品、座騎通用
      if (r.src === "equipment" && r.line) {
        if (r.line !== line) return false;
        if (isBase) return r.job === "基礎職業";
      }
      return true;
    });
  }

  // 單件裝備最後的 [攻擊或防禦, 命中或閃避]
  function itemStats(w) {
    const r = w.row;
    const rate = w.prefix && r.prefixType ? PREFIX[r.prefixType][w.prefix] : [1, 1];
    return [gearValue(r.p1, rate[0], w.n, w.m), gearValue(r.p2, rate[1], w.n, w.m)];
  }

  function summary() {
    const out = { bonus: {}, def: 0, eva: 0, atk: 0, hit: 0, weapon: null, count: 0 };
    SLOTS.forEach(({ key: slot }) => {
      const w = worn[slot];
      if (!w) return;
      out.count++;
      if (slot === "AMMO") return; // 彈藥尚未實測，不計入
      const [v1, v2] = itemStats(w);
      if (slot === "WEAPON") {
        out.atk = v1;
        out.hit = v2;
        out.weapon = { atk: v1, hit: v2 };
      } else {
        out.def += v1;
        out.eva += v2;
      }
      Object.entries(w.row.bonus.counted).forEach(([k, v]) => {
        if (k === "eqEva") out.eva += v;
        else out.bonus[k] = (out.bonus[k] || 0) + v;
      });
      Object.entries(w.extra).forEach(([k, v]) => (out.bonus[k] = (out.bonus[k] || 0) + v));
    });
    return out;
  }

  function renderSlots() {
    grid.querySelectorAll(".cg-slot").forEach((btn) => {
      const slot = btn.dataset.slot;
      const w = worn[slot];
      btn.classList.toggle("is-active", slot === active);
      btn.classList.toggle("is-empty", !w);
      btn.setAttribute("aria-pressed", slot === active ? "true" : "false");
      let html = `<span class="cg-slot-label">${slotLabel(slot)}<em>${slot}</em></span>`;
      if (w) {
        const r = w.row;
        const tags = [w.n ? `+${w.n}` : "", w.m ? `精${w.m}` : "", hasExtra(w) ? "★加成" : ""].filter(Boolean).join(" ");
        const pic = `/mo_data/pic/${r.src}/${encodeURIComponent(r.item)}.png`;
        html +=
          (missingPics.has(pic) ? "" : `<img src="${pic}" alt="">`) +
          `<span class="cg-slot-name">${esc((w.prefix || "") + r.item)}</span>` +
          (tags ? `<span class="cg-slot-tag">${tags}</span>` : "");
      } else {
        html += `<span class="cg-slot-name">空</span>`;
      }
      btn.innerHTML = html;
      const img = btn.querySelector("img");
      if (img) {
        img.addEventListener("error", () => {
          missingPics.add(img.getAttribute("src"));
          img.remove();
        });
      }
    });
    const s = summary();
    $("cg-gear-atk").textContent = s.atk.toLocaleString();
    $("cg-gear-hit").textContent = s.hit.toLocaleString();
    $("cg-gear-def").textContent = s.def.toLocaleString();
    $("cg-gear-eva").textContent = s.eva.toLocaleString();
  }

  function fillItems() {
    const q = searchEl.value.trim();
    const list = listFor(active).filter((r) => !q || r.item.includes(q));
    const current = worn[active];
    itemSel.innerHTML = "";
    itemSel.add(new Option("— 不裝備 —", ""));
    if (current && !list.includes(current.row)) itemSel.add(new Option(`${current.row.item}（目前）`, current.row.key));
    const groups = new Map();
    list.forEach((r) => {
      if (!groups.has(r.group)) groups.set(r.group, []);
      groups.get(r.group).push(r);
    });
    groups.forEach((items, name) => {
      const og = document.createElement("optgroup");
      og.label = name;
      items
        .sort((a, b) => a.lvNum - b.lvNum || a.item.localeCompare(b.item, "zh-Hant"))
        .forEach((r) => og.appendChild(new Option(`${r.lv ? "Lv" + r.lv + " " : ""}${r.item}`, r.key)));
      itemSel.appendChild(og);
    });
    itemSel.value = current ? current.row.key : "";
  }

  function renderEditor() {
    $("cg-gear-slot-name").textContent = `${slotLabel(active)}（${active}）`;
    const w = worn[active];
    const r = w && w.row;
    const prefixType = r && r.prefixType;
    prefixSel.innerHTML = "";
    prefixSel.add(new Option(prefixType ? "無" : "沒有字首", ""));
    if (prefixType) {
      const [l1, l2] = prefixType === "weapon" ? ["攻", "命"] : ["防", "閃"];
      Object.entries(PREFIX[prefixType]).forEach(([name, [a, b]]) => {
        const parts = [a > 1 ? `${l1}×${a}` : "", b > 1 ? `${l2}×${b}` : ""].filter(Boolean).join(" ");
        prefixSel.add(new Option(parts ? `${name}（${parts}）` : `${name}（只加耐用）`, name));
      });
    }
    prefixSel.value = (w && w.prefix) || "";
    prefixSel.disabled = !prefixType;
    const canRefine = !!r && r.slot !== "AMMO";
    refineSel.disabled = !canRefine;
    processSel.disabled = !canRefine || (w && w.m > 0); // 精煉要先加工到 +9
    processSel.value = w ? w.n : 0;
    refineSel.value = w ? w.m : 0;

    // 額外加成：換格子或換裝備時才重填，避免打字時被蓋掉
    const canExtra = !!r && r.slot !== "AMMO";
    Object.entries(extraInputs).forEach(([k, el]) => {
      el.value = (w && w.extra[k]) || 0;
      el.disabled = !canExtra;
    });
    extraDetails.hidden = !canExtra;
    extraDetails.open = !!w && hasExtra(w);
    renderInfo();
  }

  function renderInfo() {
    const w = worn[active];
    const r = w && w.row;
    if (!r) {
      infoEl.innerHTML =
        active === "AMMO" && !AMMO_OF_JOB[getJob()]
          ? `<p class="cg-gear-hint">${esc(getJob())}不使用彈藥（只有風水、尊者、天師用符紙，巧匠用弩箭，夜行用大型弩箭，機關匠用火炮彈藥）。</p>`
          : `<p class="cg-gear-hint">從上方選單挑一件裝備，穿在「${slotLabel(active)}」這一格。</p>`;
      return;
    }
    const lines = [];
    if (r.slot === "AMMO") {
      lines.push(`<p class="cg-gear-warn">彈藥的效果還沒實測，<strong>目前不計入</strong>能力值。</p>`);
    } else {
      const [l1, l2] = r.src === "weapons" ? ["攻擊", "命中"] : ["防禦", "閃避"];
      const [v1, v2] = itemStats(w);
      const changed = v1 !== r.p1 || v2 !== r.p2;
      lines.push(
        `<p>${l1} <b>${v1}</b>　${l2} <b>${v2}</b>` +
          (changed ? `<span class="cg-gear-base">（原本 ${l1} ${r.p1}、${l2} ${r.p2}）</span>` : "") +
          `</p>`
      );
    }
    if (r.slot === "WEAPON") {
      const job = getJob();
      const rule = WEAPON_RULES[job];
      if (rule) {
        const target = rule.stat === "patk" ? "物理強度" : "法術強度";
        lines.push(
          `<p class="cg-gear-rule">${job}：攻擊 × 約 ${rule.k} 加到${target}` +
            (rule.dex ? "，再加上全部敏捷" : "") +
            `；命中 × 0.2 加到技能命中。</p>`
        );
      } else {
        lines.push(`<p class="cg-gear-warn">基礎職業拿武器的效果還沒實測，武器的攻擊、命中<strong>目前不計入</strong>能力值。</p>`);
      }
    }
    const counted = Object.entries(r.bonus.counted);
    if (counted.length && r.slot !== "AMMO") {
      lines.push(`<p>計入：${counted.map(([k, v]) => `<span class="cg-chip">${BONUS_LABEL[k]}+${v}</span>`).join("")}</p>`);
    }
    const extra = Object.entries(w.extra).filter(([, v]) => v !== 0);
    if (extra.length && r.slot !== "AMMO") {
      const label = Object.fromEntries(EXTRA_FIELDS);
      lines.push(`<p>額外：${extra.map(([k, v]) => `<span class="cg-chip">${label[k]}${v > 0 ? "+" : ""}${v}</span>`).join("")}</p>`);
    }
    if (r.bonus.others.length) {
      lines.push(`<p class="cg-gear-muted">未計入：${r.bonus.others.map(esc).join("、")}</p>`);
    }
    infoEl.innerHTML = lines.join("");
  }

  function select(slot) {
    active = slot;
    searchEl.value = "";
    renderSlots();
    if (!loaded) return;
    fillItems();
    renderEditor();
  }

  function changed() {
    renderSlots();
    renderEditor();
    onChange();
  }

  searchEl.addEventListener("input", fillItems);
  itemSel.addEventListener("change", () => {
    const row = rows.find((r) => r.key === itemSel.value);
    const prev = worn[active];
    if (!row) worn[active] = null;
    else {
      const keep = prev && prev.row.prefixType === row.prefixType;
      const ammo = row.slot === "AMMO";
      const same = prev && prev.row === row;
      worn[active] = {
        row,
        prefix: keep ? prev.prefix : "",
        n: prev && !ammo ? prev.n : 0,
        m: prev && !ammo ? prev.m : 0,
        extra: same ? prev.extra : {}, // 換了別件裝備，額外加成重新填
      };
    }
    changed();
  });
  prefixSel.addEventListener("change", () => {
    if (worn[active]) worn[active].prefix = prefixSel.value;
    changed();
  });
  processSel.addEventListener("change", () => {
    if (worn[active]) worn[active].n = Number(processSel.value);
    changed();
  });
  refineSel.addEventListener("change", () => {
    const w = worn[active];
    if (w) {
      w.m = Number(refineSel.value);
      if (w.m > 0) w.n = 9; // 精煉要先加工到 +9
    }
    changed();
  });
  $("cg-gear-remove").addEventListener("click", () => {
    worn[active] = null;
    fillItems();
    changed();
  });
  $("cg-gear-clear").addEventListener("click", () => {
    SLOTS.forEach((s) => (worn[s.key] = null));
    fillItems();
    changed();
  });

  // 換職業：穿不了的武器、防具自動卸下
  function onJobChange() {
    if (!loaded) return;
    SLOTS.forEach(({ key }) => {
      const w = worn[key];
      if (w && !listFor(key).includes(w.row)) worn[key] = null;
    });
    fillItems();
    renderSlots();
    renderEditor();
    onChange();
  }

  async function load() {
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
    const cols = "id,item,sort,job,lv,property1,property2,illustrate";
    const [w, e, a] = await Promise.all([
      supabase.from("weapons").select(cols).limit(2000),
      supabase.from("equipment").select(cols + ",set_key").limit(2000),
      supabase.from("accessories").select("id,item,sort,lv,property1,property2,illustrate").limit(2000),
    ]);
    const err = w.error || e.error || a.error;
    if (err) throw err;

    const tidy = (r, src) => ({
      ...r,
      src,
      item: String(r.item || "").trim(),
      sort: String(r.sort || "").trim(),
      job: String(r.job || "").trim(),
      key: `${src}:${r.id}`,
      lv: String(r.lv || "").trim(),
      lvNum: lvNum(r.lv),
      p1: num(r.property1),
      p2: num(r.property2),
      bonus: parseBonuses(r.illustrate),
    });
    const out = [];
    w.data.forEach((r) => {
      const x = tidy(r, "weapons");
      if (!x.item) return;
      const ammo = AMMO_SORTS.includes(x.sort);
      out.push(Object.assign(x, { slot: ammo ? "AMMO" : "WEAPON", group: x.sort, prefixType: ammo ? null : "weapon" }));
    });
    e.data.forEach((r) => {
      const x = tidy(r, "equipment");
      const slot = armorSlot(x);
      if (!x.item || !slot) return;
      x.setKey = String(r.set_key || "").trim();
      out.push(Object.assign(x, { slot, group: x.sort, prefixType: slot === "RIDE" ? null : "armor", line: slot === "RIDE" ? null : armorLine(x) }));
    });
    a.data.forEach((r) => {
      const x = tidy(r, "accessories");
      const slot = ACC_SLOT[x.sort];
      if (!x.item || !slot) return;
      out.push(Object.assign(x, { slot, group: x.sort, prefixType: null }));
    });
    rows = out;
  }

  renderSlots();
  load()
    .then(() => {
      loaded = true;
      statusEl.hidden = true;
      editor.hidden = false;
      select(active);
    })
    .catch((err) => {
      console.error(err);
      statusEl.textContent = "裝備資料載入失敗，請重新整理頁面再試一次。";
      statusEl.classList.add("is-error");
    });

  return { summary, onJobChange };
}

// 所有常數都宣告完才啟動頁面
if (jobSel) initPage();
