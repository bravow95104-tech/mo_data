// 角色成長試算：依職業、性別、轉生、等級算出屬性，再換算成空裝能力值
// 公式來源：官方職業介紹頁（初始配點、每級自動配點）＋ 玩家空裝實測 10 個職業驗證的換算公式
(function () {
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

  // 能力值換算（小數無條件捨去）；a = 屬性合計，lv = 等級
  const STATS = [
    { label: "HP", calc: (a) => a.con * 10 + 100 },
    { label: "MP", calc: (a) => a.int * 5 },
    { label: "物理強度", calc: (a) => a.str + Math.floor(a.luk / 3) },
    { label: "法術強度", calc: (a) => a.int + Math.floor(a.luk / 3) },
    { label: "防禦力", calc: (a) => Math.floor(a.con / 5) + 10 },
    { label: "法術防禦", calc: (a, lv) => Math.floor(a.int / 2) + lv },
    { label: "技能命中", calc: (a) => Math.floor(a.dex * 1.2) + a.luk },
    { label: "技能迴避", calc: (a) => a.dex + Math.floor(a.luk * 0.8) },
  ];

  const $ = (id) => document.getElementById(id);
  const jobSel = $("cg-job");
  const rebirthSel = $("cg-rebirth");
  const levelInput = $("cg-level");
  const limitSel = $("cg-limit");
  const attrBody = $("cg-attr-body");
  const statsBox = $("cg-stats");
  if (!jobSel || !attrBody) return;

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
    const total = {};

    attrBody.querySelectorAll("tr").forEach((tr, i) => {
      const key = ATTRS[i].key;
      const auto = base.init[sex][i] + base.grow[i] * ups;
      const free = toInt(freeInputs[key], 0);
      usedFree += free;
      total[key] = auto + free;
      tr.querySelector(".cg-auto").textContent = auto.toLocaleString();
      tr.querySelector(".cg-sum").textContent = total[key].toLocaleString();
    });

    const left = totalFree - usedFree;
    $("cg-total").textContent = totalFree.toLocaleString();
    $("cg-breakdown").textContent = limitFree
      ? `（升級 ${levelFree.toLocaleString()} ＋ 極限 ${limitFree} 點）`
      : "";
    const leftEl = $("cg-left");
    leftEl.textContent = left.toLocaleString();
    leftEl.parentElement.classList.toggle("is-over", left < 0);

    statsBox.innerHTML = STATS.map(
      (s) => `<div class="cg-stat"><span>${s.label}</span><strong>${s.calc(total, level).toLocaleString()}</strong></div>`
    ).join("");
  }

  [jobSel, rebirthSel, levelInput, limitSel, ...Object.values(freeInputs)].forEach((el) => el.addEventListener("input", update));
  document.querySelectorAll('input[name="cg-sex"]').forEach((el) => el.addEventListener("change", update));
  $("cg-reset").addEventListener("click", () => {
    Object.values(freeInputs).forEach((el) => (el.value = 0));
    update();
  });

  update();
})();
