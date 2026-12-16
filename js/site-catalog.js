// site-catalog.js
// 全站頁面目錄：首頁分類卡片與搜尋共用。
// 新增頁面時，在對應分類的 pages 加一筆即可（keywords 是搜尋用的別名）。

export const CATEGORIES = [
  {
    id: "hero",
    title: "英雄",
    desc: "英雄資料、料理數值與覺醒",
    pages: [
      { title: "英雄清單", url: "/mo_data/hero/heroes.html", keywords: "英雄 光輝 裝備卡 素質 職業" },
      { title: "英雄料理數值", url: "/mo_data/hero/hero-meal.html", keywords: "料理 拜官 1020卡 950卡 870卡" },
      { title: "覺醒技能", url: "/mo_data/hero/awakening.html", keywords: "覺醒 技能" },
      { title: "英雄覺醒等級", url: "/mo_data/other/awakening_exp.html", keywords: "覺醒 等級 經驗" },
    ],
  },
  {
    id: "prod",
    title: "物品資料",
    desc: "武器、防具、飾品、藥水與材料",
    pages: [
      { title: "武器", url: "/mo_data/production/weapons.html", keywords: "武器 裝備 製作" },
      { title: "防具", url: "/mo_data/production/equipment.html", keywords: "防具 裝備 製作" },
      { title: "飾品", url: "/mo_data/production/accessories.html", keywords: "飾品 竹馬 頭飾" },
      { title: "藥水", url: "/mo_data/production/medicine.html", keywords: "藥水 藥品 補品" },
      { title: "道具", url: "/mo_data/production/items.html", keywords: "道具 物品" },
      { title: "製作材料", url: "/mo_data/production/works.html", keywords: "材料 工作 製作 生產" },
    ],
  },
  {
    id: "equip",
    title: "裝備系統",
    desc: "加工、打洞、鑲嵌與文片",
    pages: [
      { title: "裝備資訊", url: "/mo_data/equipment/equip-info.html", keywords: "裝備 說明" },
      { title: "裝備加工", url: "/mo_data/equipment/processing.html", keywords: "加工 強化" },
      { title: "裝備打洞", url: "/mo_data/equipment/equip-slotting.html", keywords: "打洞 洞" },
      { title: "鑲嵌符石", url: "/mo_data/equipment/Inlaid-runestones.html", keywords: "鑲嵌 符石" },
      { title: "符石配方", url: "/mo_data/equipment/specialstones.html", keywords: "符石 配方 特殊石" },
      { title: "文片組合", url: "/mo_data/equipment/equip-combo.html", keywords: "文片 組合" },
      { title: "文片重鑄", url: "/mo_data/equipment/runereset.html", keywords: "文片 重鑄" },
      { title: "銘文組合", url: "/mo_data/equipment/rune-combo.html", keywords: "銘文 組合" },
    ],
  },
  {
    id: "quest",
    title: "任務",
    desc: "一般、隨機、星曜、轉職、轉生",
    pages: [
      { title: "一般任務", url: "/mo_data/quest/quest.html", keywords: "任務 主線 支線" },
      { title: "隨機任務", url: "/mo_data/quest/random_quest.html", keywords: "隨機 任務 京城" },
      { title: "星曜任務", url: "/mo_data/quest/quest-star.html", keywords: "星曜 任務" },
      { title: "轉職任務", url: "/mo_data/quest/quest-job.html", keywords: "轉職 任務 職業" },
      { title: "轉生任務", url: "/mo_data/quest/quest-rebirth.html", keywords: "轉生 任務" },
    ],
  },
  {
    id: "card",
    title: "卡片",
    desc: "裝備卡、技能卡與靈具卡",
    pages: [
      { title: "裝備卡", url: "/mo_data/card/card-equip.html", keywords: "裝備卡 卡片" },
      { title: "主動技能卡", url: "/mo_data/card/card-active.html", keywords: "主動 技能卡 卡片" },
      { title: "被動技能卡", url: "/mo_data/card/card-passive.html", keywords: "被動 技能卡 卡片" },
      { title: "靈具卡", url: "/mo_data/card/card-spirit.html", keywords: "靈具 卡片" },
    ],
  },
  {
    id: "map",
    title: "地圖",
    desc: "地圖、掉寶與洞窟走法",
    pages: [
      { title: "地圖", url: "/mo_data/map/map.html", keywords: "地圖 世界地圖 區域" },
      { title: "地圖清單", url: "/mo_data/map/detailed_map.html", keywords: "地圖 清單 怪物 掉落 NPC 傳點" },
      { title: "世界掉寶", url: "/mo_data/map/world-drops.html", keywords: "世界 掉寶 掉落" },
      { title: "怪物圖鑑", url: "/mo_data/map/monsters.html", keywords: "怪物 圖鑑 怪物等級 屬性 出沒" },
      { title: "洞窟走法", url: "/mo_data/map/mapdescription.html", keywords: "洞窟 走法 迷宮 傳點" },
    ],
  },
  {
    id: "sys",
    title: "遊戲系統",
    desc: "各項系統玩法說明",
    pages: [
      { title: "遊戲系統", url: "/mo_data/sys/systems.html", keywords: "系統 說明 玩法" },
    ],
  },
  {
    id: "other",
    title: "其他",
    desc: "經驗、名聲、家族科技等",
    pages: [
      { title: "極限能力", url: "/mo_data/other/ultimate_ability.html", keywords: "極限 能力" },
      { title: "垃圾名聲", url: "/mo_data/other/garbage.html", keywords: "垃圾 名聲" },
      { title: "經驗需求", url: "/mo_data/other/exp.html", keywords: "經驗 等級 升級" },
      { title: "美容院", url: "/mo_data/other/beautiful.html", keywords: "美容 髮型 外觀" },
      { title: "家族科技", url: "/mo_data/other/family_tech.html", keywords: "家族 科技" },
    ],
  },
];

export const TOOLS = [
  { title: "英雄數值計算", url: "/mo_data/hero/calculation.html", desc: "算出英雄剩下可食用的點數", keywords: "計算 數值 屬性點 食用" },
  { title: "加工精煉計算", url: "/mo_data/equipment/refine.html", desc: "加工精煉的數值試算", keywords: "精煉 加工 計算" },
  { title: "技能模擬器", url: "/mo_data/skills/skills.html", desc: "先規劃技能配點再實際點", keywords: "技能 模擬 配點" },
  { title: "裝備比較", url: "/mo_data/compare.html", desc: "最多 4 件裝備並排比較", keywords: "比較 裝備 武器 防具 飾品" },
  { title: "角色成長試算", url: "/mo_data/other/char_growth.html", desc: "依職業、等級分配點數，算出能力值", keywords: "角色 成長 屬性 加點 配點 能力值 職業 轉生 極限", beta: true },
];

export const EXTRA_PAGES = [
  { title: "更新日誌", url: "/mo_data/changelog.html", keywords: "更新 日誌 公告 特別感謝" },
];

// 給搜尋用：攤平成一份清單，每筆帶分類名稱
export function allPages() {
  const list = [];
  CATEGORIES.forEach((cat) => {
    cat.pages.forEach((p) => list.push({ ...p, group: cat.title }));
  });
  TOOLS.forEach((t) => list.push({ ...t, group: "工具" }));
  EXTRA_PAGES.forEach((p) => list.push({ ...p, group: "網站" }));
  return list;
}
