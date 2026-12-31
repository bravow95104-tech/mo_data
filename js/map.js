import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { renderMarkup } from '/mo_data/js/markup.js'


// 小圖示（內嵌 SVG，不需要另外載入圖示字型）
// 採集點預設標記（資源沒有圖時使用）：內建紅點，不需要另外放圖檔
const MARKER_SRC = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="#ff4d4f" stroke="#fff" stroke-width="3"/></svg>');

const MAP_ICONS = {
  tool: '<svg class="mo-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  layers: '<svg class="mo-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>',
  eraser: '<svg class="mo-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>',
};

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// === 1. 全域變數與全域函數公開 ===
let mapData = [];
let resourceData = [];
let heroGloryMap = {}; 
let worldDropTiersData = [];
let rubbishNames = new Set(); // 所有地圖「垃圾」欄填過的名稱（怪物掉落分類用）
let heroNames = new Set();    // 英雄名稱（怪物掉落分類用）

// 定義所有可能的欄位(詳細地圖使用的欄位顯示)
const ALL_COLUMNS = [
  { id: 'mapid', label: '地圖名稱', default: true },
  { id: 'drop_equidcard', label: '裝備卡', default: true },
  { id: 'drop_skillcard', label: '技能卡', default: true },
  { id: 'drop_rubbish', label: '垃圾', default: true },
  { id: 'drop_heroes', label: '英雄卡', default: true },
  { id: 'drop_glory_high', label: '光輝(多)', default: true },
  { id: 'drop_glory_low', label: '光輝(少)', default: true },
  { id: 'maplv', label: '怪物等級', default: false },
  { id: 'def', label: '建議防禦', default: false },
  { id: 'dodge', label: '建議閃避', default: false },
  { id: 'drop_combo_old', label: '舊文片', default: false },
  { id: 'drop_combo_new', label: '新文片', default: false },
  { id: 'drop_other', label: '其他掉落', default: false },

  // 🚀 新增：將世界掉落各細分欄位加入可選欄位中 (預設設為 false 避免表格太寬)
  { id: 'world_drop_transform', label: '【世界】變身劑', default: false },
  { id: 'world_drop_card_active', label: '【世界】主動技能卡', default: false },
  { id: 'world_drop_card_passive', label: '【世界】被動技能卡', default: false },
  { id: 'world_drop_card_hero', label: '【世界】英雄卡', default: false },
  { id: 'world_drop_recipes', label: '【世界】配方書', default: false },
  { id: 'world_drop_texts', label: '【世界】文片', default: false },
  { id: 'world_drop_materials', label: '【世界】材料類', default: false },
  { id: 'world_drop_other', label: '【世界】其他類', default: false }
];

let activeColumns = [];

// 🚀 掛在 window 最頂端，HTML 的 onclick 絕對找得到，且不受冒泡阻斷影響！
window.executeZoneClick = function(btnElement) {
    try {
        // 保留目前選取的區域，讓使用者能清楚知道資料與範圍是屬於哪一區。
        document.querySelectorAll('.zone-btn').forEach(button => {
            button.classList.remove('active');
            button.setAttribute('aria-pressed', 'false');
        });
        btnElement.classList.add('active');
        btnElement.setAttribute('aria-pressed', 'true');

        const points = JSON.parse(btnElement.getAttribute('data-points'));
        const maxX = parseFloat(btnElement.getAttribute('data-maxx'));
        const maxY = parseFloat(btnElement.getAttribute('data-maxy'));
        
        // 🚀 完整擴充所有的掉落物屬性
        const rubbish = btnElement.getAttribute('data-rubbish') || "";
        const product = btnElement.getAttribute('data-product') || "";
        const equip   = btnElement.getAttribute('data-equip') || "";
        const skill   = btnElement.getAttribute('data-skill') || "";
        const hero    = btnElement.getAttribute('data-hero') || "";
        const comboOld = btnElement.getAttribute('data-comboold') || "";
        const comboNew = btnElement.getAttribute('data-combonew') || "";
        const other   = btnElement.getAttribute('data-other') || "";
        
        const zoneDef = btnElement.getAttribute('data-def') || "";
        const zoneDodge = btnElement.getAttribute('data-dodge') || "";
        const zoneElement = btnElement.getAttribute('data-element') || "";
        const zoneMonsterLevel = btnElement.getAttribute('data-monster-level') || "";

        if (typeof window.switchZoneDisplay === "function") {
            window.switchZoneDisplay(
                points, maxX, maxY, 
                rubbish, product, equip, skill, hero, comboOld, comboNew, other, 
                zoneDef, zoneDodge, zoneElement, zoneMonsterLevel
            );
        }
        // 出沒怪物分頁跟著切到這個分區
        if (typeof window.showZoneMonsters === "function") {
            window.showZoneMonsters(btnElement.getAttribute('data-zone-name') || "");
        }
    } catch (err) {
        console.error("【分區點擊解析失敗】:", err.message);
    }
};

// === 卡片名稱清單：掉落裡的卡片連結要連到正確的卡片頁 ===
// 技能卡可能是主動或被動、裝備卡可能是裝備卡或靈具卡，先比對名稱再決定連到哪一頁
let cardNameSets = null;
async function loadCardNameSets() {
  if (cardNameSets) return cardNameSets;
  const getNames = async (table) => {
    const names = new Set();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select('card_id').range(from, from + 999);
      if (error || !data) break;
      data.forEach(r => { if (r.card_id) names.add(String(r.card_id).trim()); });
      if (data.length < 1000) break;
    }
    return names;
  };
  try {
    const [active, passive, equip, spirit] = await Promise.all(['card_active', 'card_passive', 'card_equip', 'card_spirit'].map(getNames));
    cardNameSets = { active, passive, equip, spirit };
  } catch (e) {
    console.warn('卡片名稱清單載入失敗', e);
  }
  return cardNameSets;
}

// === 垃圾、產物、文片、其他：查得到資料才連結，查不到維持純文字 ===
// 打開地圖視窗時才載入（只抓名稱），之後共用同一份
const DROP_ITEM_PAGES = {
  garbage: { col: 'name', page: '../other/garbage.html' },
  works: { col: 'name', page: '../production/works.html' },
  items: { col: 'items', page: '../production/items.html' },
  weapons: { col: 'item', page: '../production/weapons.html' },
  equipment: { col: 'item', page: '../production/equipment.html' },
  accessories: { col: 'item', page: '../production/accessories.html' },
  medicine: { col: 'item', page: '../production/medicine.html' },
};
// 每一類先查哪張表（同名時以前面的為準）
const DROP_ITEM_ORDER = {
  rubbish: ['garbage'],
  product: ['works'],
  other: ['items', 'weapons', 'equipment', 'accessories', 'medicine', 'works', 'garbage'],
};
let dropItemSets = null;
let dropItemSetsPromise = null;
function loadDropItemSets() {
  if (dropItemSetsPromise) return dropItemSetsPromise;
  const getValues = async (table, col) => {
    const values = new Set();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(table).select(col).range(from, from + 999);
      if (error) throw error;
      data.forEach(r => { if (r[col]) values.add(String(r[col]).trim()); });
      if (data.length < 1000) return values;
    }
  };
  // 某一張表載入失敗時，只有那一類不連結，不影響掉落顯示
  const safe = (table, col) => getValues(table, col).catch(e => {
    console.warn(`掉落連結名稱載入失敗：${table}`, e);
    dropItemSetsPromise = null; // 下次打開地圖再試
    return new Set();
  });
  const tables = Object.keys(DROP_ITEM_PAGES);
  dropItemSetsPromise = Promise.all([
    safe('equip_combo', 'combinationmethod'),
    safe('runereset', 'item'),
    ...tables.map(t => safe(t, DROP_ITEM_PAGES[t].col)),
  ]).then(([combos, runes, ...sets]) => {
    // 組合寫法是「左輔星、右弼星、…」，拆成一個個文片名稱（要完全相同，「天馬」不能算成「天馬星」）
    const comboRunes = new Set([...combos].flatMap(c => c.split(/[,，、\s]+/)).filter(Boolean));
    dropItemSets = { comboRunes, runes };
    tables.forEach((t, i) => { dropItemSets[t] = sets[i]; });
  });
  return dropItemSetsPromise;
}

// 回傳某個名稱該連到哪一頁（卡片找不到就照原本的類型連；其他類找不到回傳空字串＝不連結）
function dropLinkHref(name, linkType) {
  const n = String(name || '').trim();
  const sets = cardNameSets;
  const q = encodeURIComponent(n);
  if (linkType === 'hero') return `../hero/heroes.html?hero=${q}`;
  if (linkType === 'equip' || linkType === 'skill') {
    if (sets) {
      if (sets.equip.has(n)) return `../card/card-equip.html?card=${q}`;
      if (sets.spirit.has(n)) return `../card/card-spirit.html?card=${q}`;
      if (sets.passive.has(n)) return `../card/card-passive.html?card=${q}`;
      if (sets.active.has(n)) return `../card/card-active.html?card=${q}`;
    }
    return linkType === 'equip' ? `../card/card-equip.html?card=${q}` : `../card/card-active.html?card=${q}`;
  }
  if (!n || !dropItemSets) return '';
  // 文片沒有自己的頁面：有組合用到的連文片組合頁，其他（新文片）連文片重鑄頁
  if (linkType === 'combo') {
    if (dropItemSets.comboRunes.has(n)) return `../equipment/equip-combo.html?q=${q}`;
    return dropItemSets.runes.has(n) ? `../equipment/runereset.html?q=${q}` : '';
  }
  const table = (DROP_ITEM_ORDER[linkType] || []).find(t => dropItemSets[t].has(n));
  return table ? `${DROP_ITEM_PAGES[table].page}?q=${q}` : '';
}

// === 智慧格式化解析器 (支援全域共用) ===
const formatTieredContent = (text, isCompact = false, linkType = null) => {
  if (!text) return isCompact ? "" : "-";
  const str = String(text);
  
  // 智慧超連結處理函數 (hero、equip、skill、rubbish、product、combo、other)
  const wrapLinks = (namesStr) => {
    if (!linkType) return namesStr;
    return namesStr.split('、').map(name => {
      const trimmedName = name.trim();
      if (!trimmedName) return "";
      
      const className = "hero-link"; // 複用英雄連結的虛線樣式
      // 先比對卡片清單，主動/被動、裝備/靈具會連到正確的頁面
      const href = dropLinkHref(trimmedName, linkType);
      return href ? `<a href="${href}" class="${className}">${trimmedName}</a>` : trimmedName;
    }).join('、');
  };

  // 🚀 關卡標籤同時支援「第X層：」、「第X關：」、「X區：」與副本格式「1-1：」
  // 例如：寒冰洞可用「第1層：」，琉璃塔可用「1-1：」到「7-3：」。
  const tierRegex = /(第\d+[層關]|\d+-\d+|[A-Za-z0-9\u4e00-\u9fa5]+區)[：:]/;

  if (tierRegex.test(str)) {
    const lines = str.split(/\n|<br>/i);
    return lines.map(line => {
      // 每一行都建立一個乾淨的局部正則進行精準比對
      const match = line.match(/(第\d+[層關]|\d+-\d+|[A-Za-z0-9\u4e00-\u9fa5]+區)[：:](.*)/);
      if (match) {
        const tier = match[1]; // 這裡會拿到「1區」、「2區」等
        const names = wrapLinks(match[2].trim());
        
        if (isCompact) {
          let shortTier = tier.replace("第", "T").replace("層", "");
          return `<div class="table-tier-item"><span class="table-tier-badge">${shortTier}</span> ${names}</div>`;
        }
        
        // 🎨 這樣 1區、2區、3區... 每一行就都能完美拿到這個精美區塊排版了！
        return `<div class="tier-group"><div class="tier-header"><span class="tier-badge">${tier}</span></div><div class="tier-names">${names}</div></div>`;
      }
      
      const normalNames = wrapLinks(line.trim());
      return normalNames ? `<div>${normalNames}</div>` : "";
    }).join('');
  }
  
  const finalNames = wrapLinks(str);
  return isCompact ? finalNames : finalNames.replace(/\n/g, '<br>');
};

// 副本的層數現在由上方的區域按鈕負責切換；顯示「全區」內容時，
// 不再把舊資料中的「第 X 層：」當成內容標題。
const stripTierLabels = (text) => {
  if (!text) return "";
  return String(text)
    .replace(/([、,])\s*(第\d+[層關]|\d+-\d+|[A-Za-z0-9\u4e00-\u9fa5]+區)\s*[：:、]\s*/g, '$1')
    .split(/\n|<br>/i)
    .map(line => line.replace(/^\s*(第\d+[層關]|\d+-\d+|[A-Za-z0-9\u4e00-\u9fa5]+區)\s*[：:、]?\s*/, '').trim())
    .filter(Boolean)
    .join('、');
};

const formatGloryWithTooltip = (text) => {
  if (!text || text === "-") return "-";
  return text.split('、').map(glory => {
    const trimmed = glory.trim();
    if (!trimmed) return "";
    const heroes = heroGloryMap[trimmed] ? heroGloryMap[trimmed].join('、') : "目前無英雄對照";
    return `<span class="glory-tooltip" title="對應英雄：${heroes}">${trimmed}</span>`;
  }).join('、');
};

// === 特殊標記 (^&文字&^ -> 變色；也可以寫連結，見 markup.js) ===
const parseCustomSyntax = (text) => {
  if (!text) return "";
  return renderMarkup(String(text), { defaultKind: '色' });
};

const formatDescription = (text) => {
  if (!text) return "-";
  
  let parsedText = parseCustomSyntax(text);

  // 🚀 做法 A：僅針對真正具有走法介紹（洞窟、要）的地圖轉為超連結
  if (Array.isArray(mapData) && mapData.length > 0) {
    mapData.forEach(m => {
      // 🌟 核心過濾：檢查 approach_a 欄位，排除「京城」等普通城鎮
      const approachA = m.approach_a || "";
      const isCave = approachA.includes("洞窟") || approachA.includes("要");

      if (isCave && m.mapid && parsedText.includes(m.mapid)) {
        const mapRegex = new RegExp(m.mapid, 'g');
        
        // 判斷當前頁面是否為 mapdescription.html
        const isMapPage = window.location.pathname.includes('mapdescription.html');
        
        const linkHTML = isMapPage 
          ? `<a href="javascript:void(0)" class="hero-link" onclick="window.openMapDetail('${m.mapid}')">${m.mapid}</a>`
          : `<a href="mapdescription.html?search=${encodeURIComponent(m.mapid)}" class="hero-link">${m.mapid}</a>`;

        parsedText = parsedText.replace(mapRegex, linkHTML);
      }
    });
  }

  return parsedText.replace(/\n/g, '<br>');
};

window.zoomWorldMap = function (src) {
  const modalBox = document.getElementById("modalBox");
  if (!modalBox) return;
  modalBox.classList.add("modal-large-mode");
  document.getElementById("modalContent").innerHTML = `
        <h2 class="hero-name">世界地圖全圖</h2>
        <div class="world-map-zoom-container"><img src="${src}" class="world-map-large-img"></div>
    `;
  showModal();
};

// 🚀 核心功能：顯示資源標記
window.showResourceMarker = function(x, y, name, maxX, maxY, buttonElement = null) {
  const ping = document.getElementById('resource-ping');
  const img = document.querySelector('.map-image-relative-wrapper .hero-image');
  if (!ping || !img) return;

  // 採集資源點同樣只保留一個目前選取項目。
  document.querySelectorAll('.resource-list .resource-btn').forEach(button => {
    button.classList.remove('active');
    button.setAttribute('aria-pressed', 'false');
  });
  if (buttonElement) {
    buttonElement.classList.add('active');
    buttonElement.setAttribute('aria-pressed', 'true');
  }

  // 💡 自動比例偵測邏輯
  const finalMaxX = (maxX && maxX > 1) ? maxX : img.naturalWidth;
  const finalMaxY = (maxY && maxY > 1) ? maxY : img.naturalHeight;

  // 計算百分比 (取小數點後兩位)
  const left = ((x / finalMaxX) * 100).toFixed(2);
  const top = ((y / finalMaxY) * 100).toFixed(2);

  // 🚀 自動切換格式：先試 PNG，失敗試 JPG，再失敗顯示預設紅點
  const pngPath = `/mo_data/pic/works/${name}.png`;
  const jpgPath = `/mo_data/pic/works/${name}.jpg`;
  const defaultPath = MARKER_SRC;

  ping.innerHTML = `
    <img src="${pngPath}" 
         style="width:100%; height:100%; object-fit:contain; filter: drop-shadow(0 0 5px #fff);" 
         onerror="if(this.src.includes('.png')){this.src='${jpgPath}';}else{this.src='${defaultPath}';this.onerror=null;}">
  `;

  ping.style.left = `${left}%`;
  ping.style.top = `${top}%`;
  ping.style.display = 'block';
  if (window.MapLayers) window.MapLayers.revealPing(ping);

  // 自動捲動到圖片位置
  const wrapper = document.querySelector('.map-image-relative-wrapper');
  if (wrapper) {
      wrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  const rubbishElement = document.getElementById('dynamic-drop-rubbish');
    if (rubbishElement && rubbishElement.getAttribute('data-default')) {
        rubbishElement.innerHTML = formatTieredContent(rubbishElement.getAttribute('data-default'), false, 'rubbish');
        rubbishElement.style.color = ""; // 還原原本的文字顏色
        rubbishElement.style.fontWeight = "";
    }
};

// 🚀 新增：在畫布上繪製不規則範圍的函數
window.showResourcePolyRange = function(points, maxX, maxY) {
    // 1. 先清除舊的範圍線
    if (typeof clearResourcePolyRange === "function") clearResourcePolyRange();

    // 沒有座標的分區（例如琉璃塔，副本一層一層的）不用畫範圍
    points = (points || []).filter(p => !Array.isArray(p) || p.length);
    if (!points.length) return;

    // 2. 尋找地圖的實際圖片
    const mapImg = document.querySelector('.map-image-relative-wrapper .hero-image');
    const wrapper = document.querySelector('.map-image-relative-wrapper');
    
    if (!mapImg || !wrapper) {
        console.error("找不到地圖圖片或容器");
        return;
    }

    const currentWidth = mapImg.clientWidth;
    const currentHeight = mapImg.clientHeight;

    // 3. 建立滿版 SVG 畫布
    const svgNamespace = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNamespace, "svg");
    svg.setAttribute("id", "resource-polygon-svg");
    svg.style.position = "absolute";
    svg.style.left = mapImg.offsetLeft + "px"; 
    svg.style.top = mapImg.offsetTop + "px";
    svg.style.width = currentWidth + "px";     
    svg.style.height = currentHeight + "px";
    svg.style.pointerEvents = "none";

    // 🚀 核心升級：自動判定丟進來的是「單一區域點位」還是「多個區域點位的集合」
    // 如果 points[0][0] 還是個陣列，代表它是被分組過後的 [ [[x,y],[x,y]], [[x,y],[x,y]] ] 複合陣列
    const isMultiPolygon = Array.isArray(points[0]) && Array.isArray(points[0][0]);
    const polygonList = isMultiPolygon ? points : [points];

    // 🚀 4. 使用迴圈把清單內所有的多邊形碎塊通通畫在同一個畫布上
    polygonList.forEach(polyPoints => {
        if (!polyPoints || polyPoints.length === 0) return;

        // 將遊戲坐標換算成真實的像素坐標
        const convertedPoints = polyPoints.map(pt => {
            const pixelX = (pt[0] / maxX) * currentWidth;
            const pixelY = (pt[1] / maxY) * currentHeight;
            return `${pixelX},${pixelY}`; 
        }).join(" ");

        // 5. 建立 SVG 的 polygon 標籤
        const polygon = document.createElementNS(svgNamespace, "polygon");
        polygon.setAttribute("points", convertedPoints);
        
        // 使用深色外框＋淡白內框，適應不同底色的地圖，且不增加彩色干擾。
        polygon.setAttribute("fill", "#dbeafe");
        polygon.setAttribute("fill-opacity", "0.08");
        polygon.setAttribute("stroke", "#08111f");
        polygon.setAttribute("stroke-opacity", "0.92");
        polygon.setAttribute("stroke-width", "5");
        polygon.setAttribute("vector-effect", "non-scaling-stroke");
        svg.appendChild(polygon);

        const innerPolygon = polygon.cloneNode(false);
        innerPolygon.setAttribute("fill", "none");
        innerPolygon.setAttribute("stroke", "#e2e8f0");
        innerPolygon.setAttribute("stroke-opacity", "0.95");
        innerPolygon.setAttribute("stroke-width", "1.6");
        svg.appendChild(innerPolygon);
    });

    // 6. 塞進畫面
    wrapper.appendChild(svg);
};

// 🚀 新增：清除紅線範圍的函數 (關閉 Modalbox 或點擊其他資源時呼叫)
window.clearResourcePolyRange = function() {
    const oldSvg = document.getElementById("resource-polygon-svg");
    if (oldSvg) oldSvg.remove();
};

// --- 💡 核心關鍵：當 Modalbox 顯示完成後，呼叫這個函數去 Supabase 撈資料 ---
// 🚀 請確保這裡的接收參數順序，跟你在 openMapDetail 傳進去的一模一樣！
async function loadModalZoneButtons(mapName, maxX, maxY, mainRubbish, mainProduct, mainHero, mainOther, isInstance = false) {
  const zoneContainer = document.getElementById('modal-zone-list');
  const zoneSection = document.getElementById('zone-section');
  if (!zoneContainer || !zoneSection || !mapName) return;
  const hasSelectedZone = new URLSearchParams(window.location.search).has('zone');

  try {
    const [zonesRes, dropsRes] = await Promise.all([
      supabase.from('map_polygon_zones')
        .select('zone_name, points, sort_id')
        .eq('map_name', mapName)
        .order('sort_id', { ascending: true }),
      supabase.from('map_zone_drops')
        // 🚀 核心修正：把新舊所有的掉落物與數值欄位全部撈出來！
        .select('zone_name, sort_id, monster_level, drop_rubbish, drop_product, drop_heroes, drop_other, def, dodge, element, drop_equidcard, drop_skillcard, drop_combo_old, drop_combo_new')
        .eq('map_id', mapName)
        .order('sort_id', { ascending: true }),
      loadDropItemSets() // 掉落連結用的名稱清單
    ]);

    if (zonesRes.error) throw zonesRes.error;
    const zones = zonesRes.data || [];
    const drops = dropsRes.data || [];

    const realZonesHasButtons = zones.filter(z => z.zone_name !== '全區');
    const realDropsHasButtons = drops.filter(d => d.zone_name !== '全區');

    if (realZonesHasButtons.length > 0 || realDropsHasButtons.length > 0) {
      zoneSection.style.display = 'block';
    } else {
      zoneSection.style.display = 'none';
    }

    // 2. 萬用工具：合併主表 + 分區表所有掉落（包含「全區」填寫的也會一起被合併進去去重！）
    function setupDynamicRow(elementId, rowId, mainValue, zoneValuesArray, isCardType, cardTypeParam) {
        const el = document.getElementById(elementId);
        const row = document.getElementById(rowId);
        if (!el || !row) return;

        const hasTierFormat = /(第\d+[層關]|\d+-\d+|[A-Za-z0-9\u4e00-\u9fa5]+區)[：:]/.test(mainValue || "") ||
                              zoneValuesArray.some(val => /(第\d+[層關]|\d+-\d+|[A-Za-z0-9\u4e00-\u9fa5]+區)[：:]/.test(val || ""));

        let finalRenderStr = "";

        if (hasTierFormat) {
            let combinedLines = [];
            if (mainValue) combinedLines.push(mainValue.trim());
            zoneValuesArray.forEach(val => {
                if (val) combinedLines.push(val.trim());
            });
            finalRenderStr = combinedLines.join('\n');
        } else {
            let allItems = [];
            if (mainValue) allItems = allItems.concat(mainValue.split(/[,，、\s]+/));
            zoneValuesArray.forEach(val => {
                if (val) allItems = allItems.concat(val.split(/[,，、\s]+/));
            });
            const uniqueItems = Array.from(new Set(allItems)).filter(x => x);
            finalRenderStr = uniqueItems.join('、');
        }

        if (finalRenderStr) {
            el.innerHTML = formatTieredContent(finalRenderStr, false, isCardType ? cardTypeParam : null);
            row.style.display = ''; 
            el.setAttribute('data-default', finalRenderStr); 
        } else {
            row.style.display = 'none'; 
            el.setAttribute('data-default', '');
        }
    }

    // 副本保留各階段分組；一般地圖則直接合併所有區域內容並去重。
    const getZoneDropValues = (field) => drops
      .filter(d => d[field])
      .map(d => {
        const rawValue = String(d[field]).trim();
        const value = isInstance ? stripTierLabels(rawValue) : rawValue;
        if (!value) return '';
        const hasLabel = /(第\d+[層關]|\d+-\d+|[A-Za-z0-9\u4e00-\u9fa5]+區)[：:]/.test(value);
        return isInstance && hasSelectedZone && d.zone_name && d.zone_name !== '全區' && !hasLabel
          ? `${d.zone_name}：${value}`
          : value;
      });

    // 🚀 核心優化：所有掉落物欄位全面對接新表（主表參數留空，全部用 drops.map 撈取）
    setupDynamicRow('dynamic-drop-rubbish',   'dynamic-drop-rubbish-row',   "", getZoneDropValues('drop_rubbish'), true, 'rubbish');
    setupDynamicRow('dynamic-drop-product',   'dynamic-drop-product-row',   "", getZoneDropValues('drop_product'), true, 'product');
    setupDynamicRow('dynamic-drop-equidcard', 'dynamic-drop-equidcard-row', "", getZoneDropValues('drop_equidcard'), true, 'equip');
    setupDynamicRow('dynamic-drop-skillcard', 'dynamic-drop-skillcard-row', "", getZoneDropValues('drop_skillcard'), true, 'skill');
    setupDynamicRow('dynamic-drop-hero',      'dynamic-drop-hero-row',      "", getZoneDropValues('drop_heroes'), true, 'hero');
    setupDynamicRow('dynamic-drop-combo_old', 'dynamic-drop-combo_old-row', "", getZoneDropValues('drop_combo_old'), true, 'combo');
    setupDynamicRow('dynamic-drop-combo_new', 'dynamic-drop-combo_new-row', "", getZoneDropValues('drop_combo_new'), true, 'combo');
    setupDynamicRow('dynamic-drop-other',     'dynamic-drop-other-row',     "", getZoneDropValues('drop_other'), true, 'other');

// =======================================================================
    // 🚀 免 item 修正版（對接 map_zone_drops 升級版）
    // =======================================================================
    function getSmartStatusRange(mainValue, zoneValuesArray) {
        let allValues = [];
        if (mainValue) allValues.push(mainValue.toString().trim());
        zoneValuesArray.forEach(val => { if (val) allValues.push(val.toString().trim()); });

        let uniqueValues = Array.from(new Set(allValues)).filter(x => x && x !== '-' && x !== 'null');
        if (uniqueValues.length === 0) return "-";
        if (uniqueValues.length === 1) return uniqueValues[0];

        let allNumbers = [];
        uniqueValues.forEach(str => {
            let nums = str.match(/\d+/g);
            if (nums) { nums.forEach(n => allNumbers.push(parseInt(n))); }
        });

        if (allNumbers.length > 0) {
            const min = Math.min(...allNumbers);
            const max = Math.max(...allNumbers);
            return min === max ? `${min}` : `${min} ~ ${max}`;
        }
        return uniqueValues.join('、');
    }

    const globalDropData = drops.find(d => d.zone_name === '全區') || {};
    const mainDef     = globalDropData.def || "-";
    const mainDodge   = globalDropData.dodge || "-";
    const mainElement = globalDropData.element || "-";

    const defaultDefStr   = getSmartStatusRange(mainDef, drops.map(d => d.def));
    const defaultDodgeStr = getSmartStatusRange(mainDodge, drops.map(d => d.dodge));

    let allElementsArray = [];
    if (mainElement && mainElement !== '-') allElementsArray = allElementsArray.concat(mainElement.split(/[,，、\s]+/));
    drops.forEach(d => {
        if (d.element && d.element !== '-') allElementsArray = allElementsArray.concat(d.element.split(/[,，、\s]+/));
    });
    const defaultElementStr = Array.from(new Set(allElementsArray)).map(x => x.trim()).filter(x => x && x !== '-' && x !== 'null').join('、') || "-";

    const defEl = document.getElementById('dynamic-def');
    const dodgeEl = document.getElementById('dynamic-dodge');
    const elementEl = document.getElementById('dynamic-element');

    if (defEl) { defEl.innerText = defaultDefStr; defEl.setAttribute('data-default', defaultDefStr); }
    if (dodgeEl) { dodgeEl.innerText = defaultDodgeStr; dodgeEl.setAttribute('data-default', defaultDodgeStr); }
    if (elementEl) { elementEl.innerText = defaultElementStr; elementEl.setAttribute('data-default', defaultElementStr); }

    // =======================================================================
    // 4. 動態生成區域按鈕
    // 4. 動態生成區域／副本關卡按鈕
    //    有多邊形時照舊顯示範圍；沒有多邊形時，直接用掉落表的 zone_name
    //    產生純資料型關卡按鈕，適用於琉璃塔這類「1-1～7-3」副本。
    const groupedZones = {};
    zones.forEach(zone => {
      if (zone.zone_name === '全區') return;
      if (!groupedZones[zone.zone_name]) {
        groupedZones[zone.zone_name] = { points: [], sortId: zone.sort_id };
      }
      if (zone.points) groupedZones[zone.zone_name].points.push(zone.points);
      if (groupedZones[zone.zone_name].sortId == null) groupedZones[zone.zone_name].sortId = zone.sort_id;
    });
    drops.forEach(drop => {
      if (drop.zone_name === '全區' || !drop.zone_name) return;
      if (!groupedZones[drop.zone_name]) {
        groupedZones[drop.zone_name] = { points: [], sortId: drop.sort_id };
      }
      if (groupedZones[drop.zone_name].sortId == null) groupedZones[drop.zone_name].sortId = drop.sort_id;
    });

const zoneEntries = Object.entries(groupedZones).sort(([nameA, zoneA], [nameB, zoneB]) => {
      const sortA = Number(zoneA.sortId);
      const sortB = Number(zoneB.sortId);
      if (Number.isFinite(sortA) && Number.isFinite(sortB) && sortA !== sortB) return sortA - sortB;
      return nameA.localeCompare(nameB, 'zh-Hant', { numeric: true });
    });

    if (zoneEntries.length > 0) {

        const globalDrop = drops.find(d => d.zone_name === '全區') || {};

        zoneContainer.innerHTML = zoneEntries.map(([zoneName, zoneInfo], index) => {
          const multiPointsStr = JSON.stringify(zoneInfo.points);
          const d = drops.find(d => d.zone_name === zoneName) || {};

          // === 🚀 修改後：點選分區時，只保留該分區自己的掉落物 (移除全區合併) ===
const cleanZoneValue = value => {
  const normalized = [value].filter(x => x).join(',').replace(/[\r\n]+/g, '、');
  return isInstance ? stripTierLabels(normalized) : normalized;
};
const finalRubbish   = cleanZoneValue(d.drop_rubbish);
const finalProduct   = cleanZoneValue(d.drop_product);
const finalEquip     = cleanZoneValue(d.drop_equidcard);
const finalSkill     = cleanZoneValue(d.drop_skillcard);
const finalHero      = cleanZoneValue(d.drop_heroes);
const finalComboOld  = cleanZoneValue(d.drop_combo_old);
const finalComboNew  = cleanZoneValue(d.drop_combo_new);
const finalOther     = cleanZoneValue(d.drop_other);

          const zoneDef     = d.def || "";
          const zoneDodge   = d.dodge || "";
          const zoneElement = d.element || "";
          const zoneMonsterLevel = d.monster_level || "";

          const safePoints = multiPointsStr.replace(/"/g, '&quot;');

          return `
            <button class="resource-btn zone-btn zone-click-btn"
                    id="zone-btn-${index}"
                    aria-pressed="false"
                    data-points="${safePoints}"
                    data-maxx="${maxX}"
                    data-maxy="${maxY}"
                    data-rubbish="${finalRubbish}"
                    data-product="${finalProduct}"
                    data-equip="${finalEquip}"
                    data-skill="${finalSkill}"
                    data-hero="${finalHero}"
                    data-comboold="${finalComboOld}"
                    data-combonew="${finalComboNew}"
                    data-other="${finalOther}"
                    data-def="${zoneDef}"
                    data-dodge="${zoneDodge}"
                    data-element="${zoneElement}"
                    data-monster-level="${zoneMonsterLevel}"
                    data-zone-name="${String(zoneName).replace(/"/g, '&quot;')}"
                    onclick="window.executeZoneClick(this)">
              ${zoneName}
            </button>
          `;
        }).join('');
    } else {
        zoneContainer.innerHTML = '';
    }

    // 🚀 1. 先行宣告網址參數變數，供後續所有邏輯安全使用
    const urlParams = new URLSearchParams(window.location.search);
    const targetZone = urlParams.get('zone'); 

    // ===================================================================
    // 🎯 2. 智慧全區解鎖（加強除錯與相容版）
    // ===================================================================
    if (!targetZone) {
        // 💡 修正點：使用 .trim() 防止資料庫裡有「全區 」帶空白字元的情況
        const globalDrop = drops.find(d => d.zone_name && d.zone_name.trim() === '全區');
        

        if (globalDrop) {
            const verifyAndShowRow = (elementId, rowId, value) => {
                const row = document.getElementById(rowId);
                const el = document.getElementById(elementId);
                
                // 💡 修正點：放寬顯示條件。只要 data-default 有綜合去重過後的文字，就必須強制亮起來！
                const hasDefaultValue = el && el.getAttribute('data-default') && el.getAttribute('data-default') !== '-';
                
                if (row && (hasDefaultValue || (value && value.toString().trim() !== '-' && value.toString().trim() !== 'null'))) {
                    row.style.display = ''; // 強制拔掉 display: none 讓它顯示
                }
            };

            // 檢查新表的八大欄位，只要全區有填或原本有綜合資料，初始就現形
            verifyAndShowRow('dynamic-drop-rubbish',   'dynamic-drop-rubbish-row',   globalDrop.drop_rubbish);
            verifyAndShowRow('dynamic-drop-product',   'dynamic-drop-product-row',   globalDrop.drop_product);
            verifyAndShowRow('dynamic-drop-equidcard', 'dynamic-drop-equidcard-row', globalDrop.drop_equidcard);
            verifyAndShowRow('dynamic-drop-skillcard', 'dynamic-drop-skillcard-row', globalDrop.drop_skillcard);
            verifyAndShowRow('dynamic-drop-hero',      'dynamic-drop-hero-row',      globalDrop.drop_heroes);
            verifyAndShowRow('dynamic-drop-combo_old', 'dynamic-drop-combo_old-row', globalDrop.drop_combo_old);
            verifyAndShowRow('dynamic-drop-combo_new', 'dynamic-drop-combo_new-row', globalDrop.drop_combo_new);
            verifyAndShowRow('dynamic-drop-other',     'dynamic-drop-other-row',     globalDrop.drop_other);
        } else {
            // 💡 萬一這張地圖在 map_zone_drops 連一筆「全區」都沒有，那就強制把所有有初始資料的列通通亮起來
            console.warn("【全區智慧警告】這張地圖在新表完全找不到「全區」資料！啟動後備強制顯示機制。");
            drops.forEach(d => {
                const showRowIfHasData = (elId, rowId) => {
                    const el = document.getElementById(elId);
                    const row = document.getElementById(rowId);
                    if (el && row && el.getAttribute('data-default') && el.getAttribute('data-default') !== '-') {
                        row.style.display = '';
                    }
                };
                showRowIfHasData('dynamic-drop-rubbish',   'dynamic-drop-rubbish-row');
                showRowIfHasData('dynamic-drop-product',   'dynamic-drop-product-row');
                showRowIfHasData('dynamic-drop-equidcard', 'dynamic-drop-equidcard-row');
                showRowIfHasData('dynamic-drop-skillcard', 'dynamic-drop-skillcard-row');
                showRowIfHasData('dynamic-drop-hero',      'dynamic-drop-hero-row');
                showRowIfHasData('dynamic-drop-combo_old', 'dynamic-drop-combo_old-row');
                showRowIfHasData('dynamic-drop-combo_new', 'dynamic-drop-combo_new-row');
                showRowIfHasData('dynamic-drop-other',     'dynamic-drop-other-row');
            });
        }
    }

    // ===================================================================
    // 🚀 3. 【終極加強防搶拍版】核心進階：偵測網址參數並模擬點擊
    // ===================================================================
    if (targetZone) {
        // 💡 修正點 1：將時間拉長到 800ms，確保地圖所有常規初始化（與清除動作）都已經徹底做完
        setTimeout(() => {
            const allButtons = Array.from(document.querySelectorAll('.zone-btn'));
            const matchedBtn = allButtons.find(btn => btn.innerText.includes(`${targetZone}`));


            if (matchedBtn) {
                
                // 🚀 執行模擬點擊（套用該區域顏色、劃出範圍並切換資料）
                matchedBtn.click(); 
            } else {
                console.warn(`【自動導航警告】網址要求點亮「${targetZone}」，但畫面上找不到對應的按鈕！`);
            }
        }, 800); 
    }

  } catch (err) {
    console.error("載入區域失敗:", err.message);
  }
} // 🚀 這是整個 async function loadModalZoneButtons 的完美句點


window.switchDropTab = function(type) {//切換容器
  const localContainer = document.getElementById('local-drop-container');
  const worldContainer = document.getElementById('world-drop-container');
  const btnLocal = document.getElementById('btn-drop-local');
  const btnWorld = document.getElementById('btn-drop-world');

  if (type === 'local') {
    localContainer.style.display = 'block';
    worldContainer.style.display = 'none';
    btnLocal.classList.add('active');
    btnWorld.classList.remove('active');
  } else {
    localContainer.style.display = 'none';
    worldContainer.style.display = 'block';
    btnWorld.classList.add('active');
    btnLocal.classList.remove('active');
  }
};

// 地圖詳細視窗主頁籤：區域範圍不在這裡切換，維持地圖下方獨立操作區。
window.switchMapTab = function(type) {
  const tabButtons = document.querySelectorAll('.map-detail-tab');
  const panels = document.querySelectorAll('.map-detail-panel');

  tabButtons.forEach(button => {
    const isActive = button.dataset.mapTab === type;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-selected', String(isActive));
  });

  panels.forEach(panel => {
    const isActive = panel.id === `${type}-panel`;
    panel.classList.toggle('active', isActive);
    panel.hidden = !isActive;
  });
};


// 🚀 升級版：分區資料可同步切換防禦、閃避、五行與怪物等級
window.switchZoneDisplay = function(points, maxX, maxY, zoneRubbish, zoneProduct, zoneEquip, zoneSkill, zoneHero, zoneComboOld, zoneComboNew, zoneOther, zoneDef = "", zoneDodge = "", zoneElement = "", zoneMonsterLevel = "") {
    if (typeof showResourcePolyRange === "function") {
        showResourcePolyRange(points, maxX, maxY);
    }

    function toggleRowValue(elementId, rowId, zoneValue, isCardType, cardTypeParam) {
        const el = document.getElementById(elementId);
        const row = document.getElementById(rowId);
        if (!el || !row) return;

        if (zoneValue) {
            const uniqueItems = Array.from(new Set(zoneValue.split(/[,，、\s]+/))).filter(x => x);
            const cleanZoneValue = uniqueItems.join('、');

            if (uniqueItems.length > 0) {
                if (isCardType) {
                    el.innerHTML = formatTieredContent(cleanZoneValue, false, cardTypeParam);
                } else {
                    el.innerHTML = formatTieredContent(cleanZoneValue, false, null); // 支援分區後的關卡層級排版
                }
                row.style.display = '';
            } else {
                row.style.display = 'none';
            }
        } else {
            row.style.display = 'none';
        }
    }

    // 🚀 1. 八大掉落欄位切換連動完全體
    toggleRowValue('dynamic-drop-rubbish',   'dynamic-drop-rubbish-row',   zoneRubbish,   true, 'rubbish');
    toggleRowValue('dynamic-drop-product',   'dynamic-drop-product-row',   zoneProduct,   true, 'product');
    toggleRowValue('dynamic-drop-equidcard', 'dynamic-drop-equidcard-row', zoneEquip,     true, 'equip');
    toggleRowValue('dynamic-drop-skillcard', 'dynamic-drop-skillcard-row', zoneSkill,     true, 'skill');
    toggleRowValue('dynamic-drop-hero',      'dynamic-drop-hero-row',      zoneHero,      true, 'hero');
    toggleRowValue('dynamic-drop-combo_old', 'dynamic-drop-combo_old-row', zoneComboOld,  true, 'combo');
    toggleRowValue('dynamic-drop-combo_new', 'dynamic-drop-combo_new-row', zoneComboNew,  true, 'combo');
    toggleRowValue('dynamic-drop-other',     'dynamic-drop-other-row',     zoneOther,     true, 'other');

    // 🚀 2. 戰鬥數據切換連動
    const defEl = document.getElementById('dynamic-def');
    const dodgeEl = document.getElementById('dynamic-dodge');
    const elementEl = document.getElementById('dynamic-element');

    if (defEl) { defEl.innerText = zoneDef.trim() !== "" ? zoneDef : defEl.getAttribute('data-default'); }
    if (dodgeEl) { dodgeEl.innerText = zoneDodge.trim() !== "" ? zoneDodge : dodgeEl.getAttribute('data-default'); }
    if (elementEl) { elementEl.innerText = zoneElement.trim() !== "" ? zoneElement : elementEl.getAttribute('data-default'); }

    const levelEl = document.getElementById('dynamic-maplv');
    const activeLevel = zoneMonsterLevel.trim() !== ""
        ? zoneMonsterLevel
        : (levelEl ? levelEl.getAttribute('data-default') : "-");
    if (levelEl) levelEl.innerText = activeLevel || "-";
    if (typeof renderWorldDropContent === "function") {
        renderWorldDropContent(activeLevel || "-");
    }
};

// 網站有沒有這張地圖（傳點跳圖用）
window.hasMapDetail = (id) => mapData.some(m => m.mapid === id);

window.openMapDetail = function (mapId) {
  const item = mapData.find(m => m.mapid === mapId);
  if (!item) return;

  const modalContent = document.getElementById("modalContent");
  const autoImagePath = `/mo_data/pic/map/${item.mapid}.jpg`;

  // 獲取該地圖的資源點位
  const resources = resourceData.filter(r => r.map_id === item.mapid);

  // 判斷邏輯
  const approachA = item.approach_a || "";
  const isTown = approachA.includes("城鎮");
  const isCave = approachA.includes("洞窟");
  // 寒冰洞的舊資料目前標記為「說明」，但它實際上是可分層切換的副本。
  const isInstance = approachA.includes("副本") || item.mapid === "寒冰洞";
  const showApproach = approachA.includes("洞窟") || approachA.includes("要"); // 控制是否顯示走法
  const showExplain = approachA.includes("說明");
  
let resourcePanelHTML = "";

if (resources.length > 0) {
  resourcePanelHTML = `
    <div class="resource-group">
      <div class="resource-group-title">${MAP_ICONS.tool} 採集資源點 (點擊查看位置)</div>
      <div class="resource-list">
        ${resources.map(r => `
          <button class="resource-btn" aria-pressed="false" onclick="showResourceMarker(${r.x}, ${r.y}, '${r.resource_name}', ${item.game_max_x}, ${item.game_max_y}, this)">
            ${r.resource_name} ${r.game_coords ? `(${r.game_coords})` : ''}
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

// 區域範圍是地圖操作工具，獨立放在頁籤之外。
const zoneSectionHTML = `
  <div id="zone-section" class="resource-group map-zone-section" style="display: none;">
    <div class="zone-header">
      <div class="zone-group-title">
        ${MAP_ICONS.layers} ${isInstance ? '選擇關卡 (點擊查看掉落)' : '區域範圍顯示 (點擊查看範圍)'}
      </div>
      <button class="resource-btn zone-clear-btn" onclick="resetZoneSelection()">
        ${MAP_ICONS.eraser} ${isInstance ? '看全部' : '清除範圍'}
      </button>
    </div>
    <div class="zone-list" id="modal-zone-list"></div>
  </div>
`;

  // 🚀 2. 將 approach 欄位的文字 (例如 "鬼煞洞") 轉成跳轉至 mapdescription.html 的連結
  const approachText = item.approach ? item.approach.trim() : "";
  let approachDisplay = "-";

  if (approachText) {
    const formattedText = approachText.replace(/\r?\n/g, '<br>');

    if (isCave) {
      // 有「洞窟」：顯示超連結
      approachDisplay = `<a href="mapdescription.html?search=${encodeURIComponent(approachText)}" target="_blank" class="hero-link">${formattedText}</a>`;
    } else {
      // 一般「要」或其他情況：僅顯示純文字
      approachDisplay = approachText;
    }
  }

  // 🚀 3. 組合 HTML
  const detailsHTML = `
    ${showApproach && approachText ? `<p style="margin-bottom: 8px; white-space: pre-line;"><strong>走法：</strong>${approachDisplay}</p>` : ""}
    ${showExplain ? `<p style="margin-bottom: 0;"><strong>說明：</strong>${formatDescription(item.illustrate)}</p>` : ""}
  `.trim();

  let mapInfoPanelHTML = '';
  let dropPanelHTML = '';
  let gloryPanelHTML = '';
  if (!isTown) {
    // 🚀 修正點：將舊的 drop_othrt 修正為新表的欄位名稱對照（雖然由新表接管後，這裡通常恆為 true 或直接渲染框架）
    const hasDrop = !!(item.drop_rubbish || item.drop_equidcard || item.drop_skillcard || item.drop_combo_old || item.drop_combo_new || item.drop_other);
    mapInfoPanelHTML = `
      <div class="hero-defdodge section-gap">
        <p><strong>怪物等級：</strong><span id="dynamic-maplv" data-default="${item.maplv || "-"}">${item.maplv || "-"}</span></p>
        <p>
          <span class="stat-pair"><strong>建議防禦：</strong><span id="dynamic-def" data-default="-">-</span></span> 
          <span class="stat-pair"><strong>建議閃避：</strong><span id="dynamic-dodge" data-default="-">-</span></span>
        </p>
        <p>
          <strong>戰場五行：</strong><span id="dynamic-element" data-default="-">-</span>
        </p>
      </div>

    `;

    dropPanelHTML = `
      <div class="hero-column-details">
        <div class="drop-switch-tabs">
          <button class="resource-btn drop-tab-btn active" onclick="switchDropTab('local')" id="btn-drop-local">區域掉落</button>
          <button class="resource-btn drop-tab-btn" onclick="switchDropTab('world')" id="btn-drop-world">世界掉落</button>
        </div>

        <!-- 🚀 容器 A：區域掉落（預設顯示） -->
        <div id="local-drop-container" style="display: block;">
        <p><strong>掉落物品(玩家提供)：</strong></p>
        
        <p class="align-row" id="dynamic-drop-rubbish-row" style="display: none;">
          <strong>◢ 垃圾：</strong> <span id="dynamic-drop-rubbish"></span>
        </p>
        
        <p class="align-row" id="dynamic-drop-product-row" style="display: none;">
          <strong>◢ 產物：</strong> <span id="dynamic-drop-product"></span>
        </p>
        
        <p class="align-row" id="dynamic-drop-equidcard-row" style="display: none;">
          <strong>◢ 裝備卡：</strong> <span id="dynamic-drop-equidcard"></span>
        </p>
        
        <p class="align-row" id="dynamic-drop-skillcard-row" style="display: none;">
          <strong>◢ 技能卡：</strong> <span id="dynamic-drop-skillcard"></span>
        </p>
        
        <p class="align-row" id="dynamic-drop-hero-row" style="display: none;">
          <strong>◢ 英雄卡：</strong> <span id="dynamic-drop-hero"></span>
        </p>
        
        <p class="align-row" id="dynamic-drop-combo_old-row" style="display: none;">
          <strong>◢ 舊文片：</strong> <span id="dynamic-drop-combo_old"></span>
        </p>
        
        <p class="align-row" id="dynamic-drop-combo_new-row" style="display: none;">
          <strong>◢ 新文片：</strong> <span id="dynamic-drop-combo_new"></span>
        </p>
        
        <p class="align-row" id="dynamic-drop-other-row" style="display: none;">
          <strong>◢ 其他：</strong> <span id="dynamic-drop-other"></span>
        </p>

        <!-- 怪物掉落：來自怪物圖鑑的「掉落」欄，跟著分區切換（renderMonsterDrops） -->
        <div id="monster-drop-box" class="monster-drop-box" hidden></div>
      </div>

      <!-- 🚀 容器 B：世界掉落（預設隱藏，切換過去時顯示） -->
        <div id="world-drop-container" style="display: none;">
          <p><strong>世界掉落 (依等級區間)：</strong></p>
          <div id="world-drop-content-area">
            <!-- 這裡會透過 JS 動態填入該等級區間對應的變身劑、各類卡片、配方書、材料等細分內容 -->
          </div>
        </div>
      </div>
      `;

    gloryPanelHTML = `
      <div class="hero-column-details">
        <p><strong>光輝資訊：</strong></p>
        <p class="align-row"><strong>◢ 掉落較高：</strong><span>${formatGloryWithTooltip(item.drop_glory_high)}</span></p>
        <p class="align-row"><strong>◢ 掉落較低：</strong><span>${formatGloryWithTooltip(item.drop_glory_low)}</span></p>
        ${item.drop_glory_player ? `<p class="align-row"><strong>◢ 玩家提供：</strong><span>${formatGloryWithTooltip(item.drop_glory_player)}</span></p>` : ""}
      </div>
    `;
  }

  // 城鎮只留有資料的分頁：平常只有 NPC；有走法／說明才留「地圖資訊」，有採集點才留「採集資源點」
  const showInfoTab = !isTown || !!detailsHTML;
  const showResourceTab = !isInstance && (!isTown || resources.length > 0);
  const firstTab = showInfoTab ? 'map-info' : (showResourceTab ? 'resources' : 'npcs');
  const tabBtnHTML = (id, label, hidden = false) => `<button class="map-detail-tab${firstTab === id ? ' active' : ''}" role="tab" aria-selected="${firstTab === id}" data-map-tab="${id}" onclick="switchMapTab('${id}')"${hidden ? ' hidden' : ''}>${label}</button>`;
  const panelAttrs = (id) => `class="map-detail-panel${firstTab === id ? ' active' : ''}" id="${id}-panel" role="tabpanel"${firstTab === id ? '' : ' hidden'}`;

  modalContent.innerHTML = `
        <h2 class="hero-name">${item.mapid}</h2>
        <div class="map-image-wrapper">
          <div class="map-image-relative-wrapper">
            <img src="${autoImagePath}" class="hero-image" onerror="this.style.display='none'" />
            <div id="resource-ping" class="resource-ping">
              <img src="${MARKER_SRC}" style="width:100%;height:100%;object-fit:contain;" alt="">
            </div>
          </div>
        </div>
        ${zoneSectionHTML}
        <div class="map-detail-shell">
          <div class="map-detail-tabs" role="tablist" aria-label="地圖詳細資訊">
            ${showInfoTab ? tabBtnHTML('map-info', '地圖資訊') : ''}
            ${showResourceTab ? tabBtnHTML('resources', '採集資源點') : ''}
            ${!isTown ? tabBtnHTML('drops', '掉落') + tabBtnHTML('glory', '光輝') + tabBtnHTML('monsters', '出沒怪物') : ''}
            ${tabBtnHTML('npcs', 'NPC', firstTab !== 'npcs')}
          </div>
          <div class="map-detail-panels">
            ${showInfoTab ? `<section ${panelAttrs('map-info')}>
              ${(showApproach || showExplain) ? `<div class="hero-column-details section-gap">${detailsHTML}</div>` : ""}
              ${mapInfoPanelHTML}
            </section>` : ''}
            ${showResourceTab ? `<section ${panelAttrs('resources')}>
              ${resourcePanelHTML || '<p class="map-empty-state">此地圖沒有採集資源點。</p>'}
            </section>` : ''}
            ${!isTown ? `<section class="map-detail-panel" id="drops-panel" role="tabpanel" hidden>
              ${dropPanelHTML}
            </section>
            <section class="map-detail-panel" id="glory-panel" role="tabpanel" hidden>
              ${gloryPanelHTML}
            </section>
            <section class="map-detail-panel" id="monsters-panel" role="tabpanel" hidden>
              <div class="hero-column-details" id="map-monsters-box"><p class="mo-state is-loading">正在載入怪物…</p></div>
            </section>` : ''}
            <section ${panelAttrs('npcs')}>
              <div class="hero-column-details" id="map-npcs-box"><p class="mo-state is-loading">正在載入 NPC…</p></div>
            </section>
          </div>
        </div>
    `;

  showModal();
  if (window.MapLayers) window.MapLayers.init({
    mapName: item.mapid, maxX: item.game_max_x, maxY: item.game_max_y,
    resources: resources.map(r => ({ x: r.x, y: r.y, name: r.resource_name })),
  });
  renderWorldDropContent(item.maplv);
  if (!isTown) loadMapMonsters(item.mapid);
  loadMapNpcs(item.mapid, item.game_max_x, item.game_max_y);

  setTimeout(() => {
    if (typeof loadModalZoneButtons === "function") {
        loadModalZoneButtons(
            item.mapid, 
            item.game_max_x, 
            item.game_max_y, 
            "",                       // 🚀 把 item.drop_rubbish || "" 改成空字串(改新表)
            item.drop_product || "",   // 第 5 個參數 (🚀 新增)
            "",       // 參數 6 (刪除英雄)(改新表)
            item.drop_other || "",       // 參數 9 (🚀 新增)
            isInstance
        );
    }
}, 150);
};

// === 出沒怪物（monster_spawns 全圖、monster_zone_spawns 分區）===
let mapMonsterState = { all: [], zones: {} };
let monsterDrops = null; // 怪物掉落（monsters.drops），和特殊標籤一起載入
let monsterBehaviors = null; // 怪物特性（monsters.behavior），和特殊標籤一起載入
let monsterTags = null; // 怪物特殊標籤（monsters.boss_tag，例如「世界王」），第一次開地圖時載入

// 一隻一列：名稱、等級、小隊長標籤，後面是特性（怪物圖鑑的「行為」）
function renderMonsterRows(list) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return '<ul class="monster-trait-list">' + list.map((m) => {
    const lv = m.level_min === m.level_max ? m.level_min : `${m.level_min}-${m.level_max}`;
    const tag = monsterTags && monsterTags[m.monster_name];
    const badge = tag ? `<span class="monster-boss monster-world-boss">${esc(tag)}</span>` : (m.is_leader ? '<span class="monster-boss">小隊長</span>' : '');
    const trait = monsterBehaviors && monsterBehaviors[m.monster_name];
    return `<li><span class="monster-trait-name"><a href="/mo_data/map/monsters.html?name=${encodeURIComponent(m.monster_name)}">${esc(m.monster_name)}</a> <span class="lv">Lv${lv}</span>${badge}</span><span class="monster-trait-text">${esc(trait || '-')}</span></li>`;
  }).join('') + '</ul>';
}

function levelRangeOf(list) {
  const levels = list.flatMap((m) => [m.level_min, m.level_max]).filter((v) => v != null);
  if (!levels.length) return '';
  const lo = Math.min(...levels), hi = Math.max(...levels);
  return lo === hi ? `${lo}` : `${lo}-${hi}`;
}

// === 怪物掉落：把出沒怪物在圖鑑填的「掉落」合併、去重並分類 ===
// 分類靠名稱比對網站資料；認不出來的歸「其他」。裝備、道具、藥水也放「其他」，和區域掉落的填法一致
const MONSTER_DROP_ROWS = [
  ['rubbish', '垃圾', 'rubbish'],
  ['product', '產物', 'product'],
  ['equip', '裝備卡', 'equip'],
  ['skill', '技能卡', 'skill'],
  ['hero', '英雄卡', 'hero'],
  ['comboOld', '舊文片', 'combo'],
  ['comboNew', '新文片', 'combo'],
  ['other', '其他', 'other'],
];
// 確定是垃圾，但垃圾名聲和地圖的垃圾欄都還沒有的名稱
const EXTRA_RUBBISH = new Set(['龍糧化石', '扭曲螺絲釘', '愛心針筒', '斷劍', '穿山甲毛', '汙精石', '虎牌假牙', '龍綠鱗', '魔化零件', '跳跳虎皮', '精靈破布', '破碎機關仗', '木屑子彈', '狂殺者頭顱', '機關秘笈斷片', '箭神的箭頭']);

// 圖鑑寫「文片-太陽」，區域掉落寫「太陽星」：統一成區域掉落的寫法（「文片-火」「文片-火星」都是火星）
function monsterDropName(raw) {
  const m = raw.match(/^文片[-－](.+)$/);
  if (!m) return raw;
  const known = (n) => dropItemSets.comboRunes.has(n) || dropItemSets.runes.has(n);
  return [m[1] + '星', m[1]].find(known) || raw;
}

function monsterDropType(name) {
  const items = dropItemSets, cards = cardNameSets;
  if (items.comboRunes.has(name)) return 'comboOld';
  if (items.runes.has(name)) return 'comboNew';
  if (/^文片[-－]/.test(name)) return 'comboOld';
  if (cards && (cards.equip.has(name) || cards.spirit.has(name))) return 'equip';
  if (cards && (cards.active.has(name) || cards.passive.has(name))) return 'skill';
  if (heroNames.has(name)) return 'hero';
  if (['items', 'weapons', 'equipment', 'accessories', 'medicine'].some((t) => items[t].has(name))) return 'other';
  if (items.garbage.has(name) || rubbishNames.has(name) || EXTRA_RUBBISH.has(name)) return 'rubbish';
  if (items.works.has(name)) return 'product';
  return 'other';
}

let monsterDropToken = 0; // 名稱清單載入期間切換分區或地圖時，舊的結果就不顯示
async function renderMonsterDrops(list, scopeName) {
  const box = document.getElementById('monster-drop-box');
  if (!box) return;
  const token = ++monsterDropToken;
  const raw = list.flatMap((m) => String((monsterDrops && monsterDrops[m.monster_name]) || '').split(/[、,，\n]/)).map((x) => x.trim()).filter(Boolean);
  if (!raw.length) { box.hidden = true; box.innerHTML = ''; return; }
  await loadDropItemSets();
  if (token !== monsterDropToken) return;

  const groups = {};
  new Set(raw.map(monsterDropName)).forEach((name) => { (groups[monsterDropType(name)] ||= []).push(name); });
  box.innerHTML = '<p><strong class="monster-drop-title"></strong></p>' + MONSTER_DROP_ROWS
    .filter(([key]) => groups[key])
    .map(([key, label, linkType]) => `<p class="align-row"><strong>◢ ${label}：</strong> <span>${formatTieredContent(groups[key].join('、'), false, linkType)}</span></p>`)
    .join('');
  box.querySelector('.monster-drop-title').textContent = `怪物掉落（${scopeName}）：`;
  box.hidden = false;
}

// zoneName 為 null 時顯示全圖；有分區資料時顯示該分區的怪物，並把怪物等級換成該區的範圍
window.showZoneMonsters = function (zoneName) {
  const box = document.getElementById('map-monsters-box');
  if (!box || !mapMonsterState.all.length) return;
  const zoneList = zoneName ? (mapMonsterState.zones[zoneName] || []) : [];
  // 分區沒有自己的怪物資料時，和怪物清單一樣顯示全圖
  renderMonsterDrops(zoneList.length ? zoneList : mapMonsterState.all, zoneList.length ? zoneName : '全圖');
  if (zoneName && zoneList.length) {
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    box.innerHTML = `<p><strong>${esc(zoneName)} 的怪物（${zoneList.length} 種）：</strong></p>${renderMonsterRows(zoneList)}`;
    const range = levelRangeOf(zoneList);
    const levelEl = document.getElementById('dynamic-maplv');
    if (range && levelEl) {
      levelEl.innerText = range;
      if (typeof renderWorldDropContent === 'function') renderWorldDropContent(range);
    }
  } else {
    const all = mapMonsterState.all;
    box.innerHTML = `<p><strong>出沒怪物（${all.length} 種）：</strong></p>${renderMonsterRows(all)}`;
  }
};

// 地圖 NPC：任務相關 NPC 與風水勘查師，點擊在地圖上標出位置
async function loadMapNpcs(mapName, maxX, maxY) {
  const box = document.getElementById('map-npcs-box');
  const tabBtn = document.querySelector('.map-detail-tab[data-map-tab="npcs"]');
  if (!box) return;
  try {
    // room＝NPC 在屋子裡（座標標在房子門口）；還沒跑 53_ SQL、沒有 room 欄位時退回舊欄位
    const query = (cols) => supabase.from('map_npcs')
      .select(cols)
      .eq('map_name', mapName)
      .neq('visible', '隱藏')
      .order('sort_id', { ascending: true });
    let { data, error } = await query('npc_name, x, y, kind, note, sort_id, room');
    if (error) ({ data, error } = await query('npc_name, x, y, kind, note, sort_id'));
    if (error) throw error;
    const list = data || [];
    if (!list.length) {
      box.innerHTML = '<p class="map-empty-state">此地圖沒有 NPC 資料。</p>';
      // 城鎮只有 NPC 這一個分頁時留著，讓玩家知道是沒有資料，不是沒載入
      if (tabBtn && !tabBtn.classList.contains('active')) tabBtn.hidden = true;
      return;
    }
    if (tabBtn) tabBtn.hidden = false;
    if (window.MapLayers) window.MapLayers.setLayer('npc', list.map((n) => ({ x: n.x, y: n.y, name: n.npc_name, room: n.room || '' })));
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const groups = {};
    list.forEach((n) => { const k = n.kind || 'NPC'; (groups[k] = groups[k] || []).push(n); });
    const order = ['復活點', '風水勘查師', '任務'];
    const rank = (k) => { const i = order.indexOf(k); return i < 0 ? 99 : i; };
    const keys = Object.keys(groups).sort((a, b) => rank(a) - rank(b));
    const roomIco = '<svg class="npc-room-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" fill="currentColor"/></svg>';
    const hasRoom = list.some((n) => n.room);
    box.innerHTML = '<div class="map-npc-hint"><span>點 NPC 名稱可在地圖上標出位置，再點一次取消。</span><button type="button" class="resource-btn map-ping-clear" onclick="clearMapPing()">清除標記</button></div>'
      + (hasRoom ? `<p class="map-npc-room-hint">${roomIco}＝在屋子裡面，地圖上標的是那間房子的門口，走進去就找得到。</p>` : '')
      + keys.map((k) => `
      <h4 class="monster-sub">${esc(k === '任務' ? '任務 NPC' : k)}（${groups[k].length}）</h4>
      <div class="map-npc-list">
        ${groups[k].map((n) => `<button type="button" class="resource-btn map-npc-btn${n.room ? ' is-room' : ''}" aria-pressed="false"
            data-x="${Number(n.x)}" data-y="${Number(n.y)}" data-name="${esc(n.npc_name)}" data-room="${esc(n.room || '')}"
            title="${esc(n.room ? `在${n.room}裡面，從標記的門口進去` : (n.note || ''))}">${n.room ? roomIco : ''}${esc(n.npc_name)}</button>`).join('')}
      </div>`).join('');
    box.querySelectorAll('.map-npc-btn').forEach((btn) => {
      const label = btn.dataset.room ? `${btn.dataset.name}（在${btn.dataset.room}裡，從這扇門進去）` : btn.dataset.name;
      btn.addEventListener('click', () => window.showNpcMarker(Number(btn.dataset.x), Number(btn.dataset.y), label, maxX, maxY, btn));
    });
  } catch (err) {
    console.error('載入 NPC 失敗', err);
    box.innerHTML = '<p class="mo-state is-error">暫時無法取得 NPC 資料</p>';
    if (tabBtn && !tabBtn.classList.contains('active')) tabBtn.hidden = true;
  }
}

// 網址帶 ?npc= 時：等 NPC 清單載好，切到 NPC 分頁並點那個 NPC（最多等 8 秒）
// 名稱比對：完全相同優先；其次「一方包含另一方」（任務寫「地理師 徐銘」、NPC 清單寫「徐銘」也對得上）
function findNpcButton(name) {
  const btns = [...document.querySelectorAll('#map-npcs-box .map-npc-btn')];
  const clean = (t) => String(t || '').replace(/[\s　]/g, '');
  const want = clean(name);
  if (!want) return null;
  return btns.find((b) => b.dataset.name === name)
    || btns.find((b) => clean(b.dataset.name) === want)
    || btns.find((b) => { const n = clean(b.dataset.name); return n.length >= 2 && want.includes(n); })
    || btns.find((b) => want.length >= 2 && clean(b.dataset.name).includes(want))
    || null;
}

// NPC 清單已載好（有按鈕，或此地圖沒有 NPC 資料）就不用再等
function npcListSettled() {
  const box = document.getElementById('map-npcs-box');
  return !!box && (box.querySelector('.map-npc-btn') || box.querySelector('.map-empty-state'));
}

// 找不到時：不亂標點（任務寫的座標常是屋內小房間的座標，標在城鎮圖上會錯位），改成提示一句
async function openNpcAnywhere(name) {
  const { data, error } = await supabase.from('map_npcs').select('map_name, visible').eq('npc_name', name);
  const rows = (!error && data) || [];
  const row = rows.find((r) => r.visible !== '隱藏') || rows[0];
  if (!row || !row.map_name) {
    if (window.MoToast) window.MoToast.show(`找不到 NPC「${name}」在哪張地圖。`, 'warn');
    return;
  }
  const params = new URLSearchParams(location.search);
  params.set('map', row.map_name);
  history.replaceState(history.state, '', `${location.pathname}?${params}${location.hash}`);
  setTimeout(() => {
    window.openMapDetail(row.map_name);
    focusNpcFromUrl(name);
  }, 500);
}

function focusNpcFromUrl(name) {
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    const btn = findNpcButton(name);
    if (btn) {
      clearInterval(timer);
      if (typeof window.switchMapTab === 'function') window.switchMapTab('npcs');
      if (!btn.classList.contains('active')) btn.click();
      btn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else if (tries > 40 || (tries > 3 && npcListSettled())) {
      clearInterval(timer);
      const msg = `「${name}」還沒有標在這張地圖上，可能在屋內或小房間裡。`;
      if (window.MoToast) window.MoToast.show(msg, 'warn');
    }
  }, 200);
}

// 清除地圖上的單點標記（NPC／採集點），清單按鈕一起取消選取
window.clearMapPing = function() {
  const ping = document.getElementById('resource-ping');
  if (ping) ping.style.display = 'none';
  document.querySelectorAll('.map-npc-btn, .resource-list .resource-btn').forEach((b) => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
  document.querySelectorAll('.map-mk.is-pinned').forEach((m) => m.classList.remove('is-pinned'));
};

window.showNpcMarker = function(x, y, name, maxX, maxY, buttonElement = null) {
  // 再點一次已選取的 NPC 就取消標記
  if (buttonElement && buttonElement.classList.contains('active')) { window.clearMapPing(); return; }
  const ping = document.getElementById('resource-ping');
  const img = document.querySelector('.map-image-relative-wrapper .hero-image');
  if (!ping || !img) return;
  document.querySelectorAll('.map-npc-btn, .resource-list .resource-btn').forEach((b) => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
  if (buttonElement) { buttonElement.classList.add('active'); buttonElement.setAttribute('aria-pressed', 'true'); }
  const fx = (maxX && maxX > 1) ? maxX : img.naturalWidth;
  const fy = (maxY && maxY > 1) ? maxY : img.naturalHeight;
  ping.innerHTML = `<img src="${MARKER_SRC}" style="width:100%;height:100%;object-fit:contain;" alt=""><span class="map-npc-label"></span>`;
  ping.querySelector('.map-npc-label').textContent = name;
  ping.style.left = `${((x / fx) * 100).toFixed(2)}%`;
  ping.style.top = `${((y / fy) * 100).toFixed(2)}%`;
  ping.style.display = 'block';
  if (window.MapLayers) window.MapLayers.revealPing(ping);
  const wrapper = document.querySelector('.map-image-relative-wrapper');
  if (wrapper) wrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

async function loadMapMonsters(mapName) {
  const box = document.getElementById('map-monsters-box');
  if (!box) return;
  mapMonsterState = { all: [], zones: {} };
  try {
    if (!monsterTags) {
      const t = await fetchAllPages((a, b) => supabase.from('monsters').select('name, boss_tag, drops, behavior')
        .or('boss_tag.not.is.null,drops.not.is.null,behavior.not.is.null').order('id').range(a, b));
      monsterTags = {};
      monsterDrops = {};
      monsterBehaviors = {};
      (t.data || []).forEach((r) => {
        if (r.boss_tag) monsterTags[r.name] = r.boss_tag;
        if (r.drops) monsterDrops[r.name] = r.drops;
        if (r.behavior) monsterBehaviors[r.name] = r.behavior;
      });
    }
    const [allRes, zoneRes] = await Promise.all([
      supabase.from('monster_spawns')
        .select('monster_name, level_min, level_max, is_leader')
        .eq('map_name', mapName)
        .order('level_min', { ascending: true }),
      supabase.from('monster_zone_spawns')
        .select('zone_name, monster_name, level_min, level_max, is_leader')
        .eq('map_name', mapName)
        .order('level_min', { ascending: true }),
    ]);
    if (allRes.error) throw allRes.error;
    const data = allRes.data || [];
    if (!data.length) {
      box.innerHTML = '<p class="map-empty-state">此地圖目前沒有怪物資料。</p>';
      return;
    }
    mapMonsterState.all = data;
    (zoneRes.error ? [] : (zoneRes.data || [])).forEach((z) => {
      (mapMonsterState.zones[z.zone_name] ||= []).push(z);
    });

    const active = document.querySelector('.zone-btn.active');
    window.showZoneMonsters(active ? active.getAttribute('data-zone-name') : null);

    // 地圖資訊的「怪物等級」以出沒怪物資料為準（最低～最高）；沒有怪物資料的地圖才用地圖表填的值
    const range = levelRangeOf(data);
    const levelEl = document.getElementById('dynamic-maplv');
    if (range && levelEl) {
      levelEl.setAttribute('data-default', range);
      if (!active) {
        levelEl.innerText = range;
        if (typeof renderWorldDropContent === 'function') renderWorldDropContent(range);
      }
    }
  } catch (err) {
    console.error('載入出沒怪物失敗:', err);
    box.innerHTML = '<p class="mo-state is-error">暫時無法取得怪物資料</p>';
  }
}

// === 2. 核心初始化 ===
document.addEventListener("DOMContentLoaded", () => {
  loadColumnSettings();
  loadData();
  initMapTabs();
  initImageMapResizer();
  bindModalEvents();
});

// === 🚀 升級完美版：清除範圍按鈕點擊事件 ===
window.resetZoneSelection = function() {
    // 1. 先清除地圖上的 SVG 紅線不規則範圍
    if (typeof clearResourcePolyRange === "function") {
        clearResourcePolyRange();
    }

    // 出沒怪物分頁回到全區
    if (typeof window.showZoneMonsters === "function") window.showZoneMonsters(null);

    // 2. 拔掉所有區域按鈕的亮起狀態 (zone-btn)
    document.querySelectorAll('.zone-btn').forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-pressed', 'false');
    });

    // 3. 🎯 核心重設：直接抓取一開始在初始狀態存進格子的 `data-default`（也就是你 loadData 時大融合的全區基礎資料）
    function restoreRow(elementId, rowId, isCardType, cardTypeParam) {
        const el = document.getElementById(elementId);
        const row = document.getElementById(rowId);
        if (!el || !row) return;

        const defRaw = el.getAttribute('data-default');
        if (defRaw) {
            if (isCardType) {
                el.innerHTML = formatTieredContent(defRaw, false, cardTypeParam);
            } else {
                el.innerHTML = formatTieredContent(defRaw, false, null);
            }
            row.style.display = '';
        } else {
            row.style.display = 'none';
        }
    }

    // 還原八大掉落物區塊到最初狀態
    restoreRow('dynamic-drop-rubbish',   'dynamic-drop-rubbish-row',   true, 'rubbish');
    restoreRow('dynamic-drop-product',   'dynamic-drop-product-row',   true, 'product');
    restoreRow('dynamic-drop-equidcard', 'dynamic-drop-equidcard-row', true, 'equip');
    restoreRow('dynamic-drop-skillcard', 'dynamic-drop-skillcard-row', true, 'skill');
    restoreRow('dynamic-drop-hero',      'dynamic-drop-hero-row',      true, 'hero');
    restoreRow('dynamic-drop-combo_old', 'dynamic-drop-combo_old-row', true, 'combo');
    restoreRow('dynamic-drop-combo_new', 'dynamic-drop-combo_new-row', true, 'combo');
    restoreRow('dynamic-drop-other',     'dynamic-drop-other-row',     true, 'other');

    // 還原戰鬥數值（防禦、閃避、戰場五行）
    const defEl = document.getElementById('dynamic-def');
    const dodgeEl = document.getElementById('dynamic-dodge');
    const elementEl = document.getElementById('dynamic-element');

    if (defEl && defEl.getAttribute('data-default')) { defEl.innerText = defEl.getAttribute('data-default'); }
    if (dodgeEl && dodgeEl.getAttribute('data-default')) { dodgeEl.innerText = dodgeEl.getAttribute('data-default'); }
    if (elementEl && elementEl.getAttribute('data-default')) { elementEl.innerText = elementEl.getAttribute('data-default'); }

    const levelEl = document.getElementById('dynamic-maplv');
    if (levelEl) {
        const defaultLevel = levelEl.getAttribute('data-default') || "-";
        levelEl.innerText = defaultLevel;
        if (typeof renderWorldDropContent === "function") renderWorldDropContent(defaultLevel);
    }
};

// === 3. 資料載入與對接 ===
// 資料庫一次最多回 1000 筆：make(from, to) 回傳查詢，分批抓完再合併成 { data, error }
async function fetchAllPages(make) {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make(from, from + 999);
    if (error) return { data: all.length ? all : null, error };
    all.push(...(data || []));
    if (!data || data.length < 1000) return { data: all, error: null };
  }
}

async function loadData() {
  const tbody = document.querySelector('#heroes-table tbody');
  
  const cardSetsPromise = loadCardNameSets(); // 卡片名稱清單（掉落連結用），和下面一起載入
  // 🚀 核心修改：在初始化撈資料時，把新表 'map_zone_drops' 一起撈回來！
  const [mapRes, gloryRes, playerRes, heroRes, resourceRes, zoneDropsRes, worldDropRes, spawnRes] = await Promise.all([
    supabase.from('detailed_map').select('*').order('sort_id', { ascending: true }),
    supabase.from('glory_drop').select('*'),
    supabase.from('glory_drop_player').select('*'),
    supabase.from('heroes').select('name, glory'),
    fetchAllPages((a, b) => supabase.from('map_resources').select('*').order('sort_id', { ascending: true }).range(a, b)),
    fetchAllPages((a, b) => supabase.from('map_zone_drops').select('*').range(a, b)), // 🚀 新增：撈取所有分區與全區掉落
    supabase.from('world_drop_tiers').select('*'), // 🚀 新增：撈取世界掉寶區間表10/16
    fetchAllPages((a, b) => supabase.from('monster_spawns').select('map_name, monster_name, level_min, level_max').order('map_name').order('monster_name').range(a, b)) // 出沒怪物：用來算地圖怪物等級
  ]);
  await cardSetsPromise;

  // 每張地圖的怪物等級範圍（以出沒怪物資料為準）
  const spawnLevelByMap = {};
  (spawnRes && spawnRes.data ? spawnRes.data : []).forEach(s => {
    const r = spawnLevelByMap[s.map_name] || (spawnLevelByMap[s.map_name] = [Infinity, -Infinity]);
    if (s.level_min != null) r[0] = Math.min(r[0], s.level_min);
    if (s.level_max != null) r[1] = Math.max(r[1], s.level_max);
  });

  worldDropTiersData = worldDropRes.data || [];

  if (mapRes.error) {
    console.error('載入地圖資料錯誤:', mapRes.error);
    if (tbody) tbody.innerHTML = '<tr><td colspan="15" class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</td></tr>';
    return;
  }

  const rawMapData = mapRes.data;
  resourceData = resourceRes.data || [];
  const gloryDropData = gloryRes.data || [];
  const playerDropData = playerRes.data || [];
  const heroesData = heroRes.data || [];
  const allZoneDrops = zoneDropsRes.data || []; // 🚀 新增

  rubbishNames = new Set(allZoneDrops.flatMap(d => stripTierLabels(d.drop_rubbish).split(/[,，、\s]+/)).filter(Boolean));
  heroNames = new Set(heroesData.map(h => String(h.name || '').trim()).filter(Boolean));

  heroGloryMap = {};
  heroesData.forEach(h => {
    if (h.glory) {
      if (!heroGloryMap[h.glory]) heroGloryMap[h.glory] = [];
      heroGloryMap[h.glory].push(h.name);
    }
  });

  // 🚀 核心大融合邏輯：讓大表格資料直接繼承新表的掉落物
  mapData = rawMapData.map(map => {
    const matchedGlory = gloryDropData.find(g => g.area && g.area.split('、').includes(map.mapid));
    const matchedPlayer = playerDropData.find(p => p.area && p.area.split('、').includes(map.mapid));

    // 🎯 智慧合併：找到這張地圖在新表裡面的所有掉落物紀錄
    const thisMapDrops = allZoneDrops.filter(d => d.map_id === map.mapid);
    
    // 優先找「全區」，如果找不到，就把所有分區的資料撈出來黏在一起做大去重（這樣就算不建全區大表格也有資料）
    const globalDrop = thisMapDrops.find(d => d.zone_name && d.zone_name.trim() === '全區');

    let result = { ...map };
    const spawnLv = spawnLevelByMap[map.mapid];
    if (spawnLv && isFinite(spawnLv[0]) && isFinite(spawnLv[1])) {
      result.maplv = spawnLv[0] === spawnLv[1] ? `${spawnLv[0]}` : `${spawnLv[0]}-${spawnLv[1]}`;
    }
    // 總表的建議防禦／閃避：和地圖視窗一樣用區域掉落填的建議值，沒有才用地圖資訊的舊欄位
    // （怪物圖鑑的防禦／閃避是怪物自己的數值，意思不同，不能拿來用）
    ['def', 'dodge'].forEach(k => {
      const toNums = (v) => (String(v ?? '').match(/\d+/g) || []).map(Number).filter((n) => n > 0);
      const zoneNums = thisMapDrops.flatMap((d) => toNums(d[k]));
      const list = zoneNums.length ? zoneNums : toNums(map[k]);
      const lo = Math.min(...list), hi = Math.max(...list);
      result[k] = !list.length ? '' : (lo === hi ? `${lo}` : `${lo}~${hi}`);
    });

    // 🎯 智慧計算該地圖對應的世界掉落內容（供大表格欄位顯示與關鍵字搜尋使用）
    let mapMin = 0, mapMax = 0;
    if (result.maplv) {
        const nums = String(result.maplv).match(/\d+/g);
        if (nums) {
            mapMin = parseInt(nums[0]);
            mapMax = nums.length > 1 ? parseInt(nums[1]) : mapMin;
        }
    }

    const matchedTiers = worldDropTiersData.filter(tier => {
        const tierMin = parseInt(tier.min_lv);
        const tierMax = parseInt(tier.max_lv);
        return mapMin <= tierMax && mapMax >= tierMin;
    });

    const getMergedWorldDrop = (colKey) => {
        let items = [];
        matchedTiers.forEach(tier => {
            if (tier[colKey]) {
                const splitItems = tier[colKey].split(/[,，、\s]+/).map(i => i.trim()).filter(i => i);
                items = items.concat(splitItems);
            }
        });
        return Array.from(new Set(items)).join('、');
    };

    result.world_drop_transform   = getMergedWorldDrop('drop_transform');
    result.world_drop_card_equip  = getMergedWorldDrop('drop_card_equip');
    result.world_drop_card_active = getMergedWorldDrop('drop_card_active');
    result.world_drop_card_passive= getMergedWorldDrop('drop_card_passive');
    result.world_drop_card_hero   = getMergedWorldDrop('drop_card_hero');
    result.world_drop_recipes     = getMergedWorldDrop('drop_recipes');
    result.world_drop_texts       = getMergedWorldDrop('drop_texts');
    result.world_drop_materials   = getMergedWorldDrop('drop_materials');
    result.world_drop_other       = getMergedWorldDrop('drop_other');

    // 🚀 八大欄位智慧注入 mapData 物件中，讓表格與搜尋直接對接！
    const mergeColumn = (colName) => {
        if (globalDrop && globalDrop[colName]) {
            return globalDrop[colName]; // 有全區，大表格直接顯示全區
        } else {
            // 沒有全區，就搜集所有分區的該欄位文字，並做去重合併
            let items = [];
            thisMapDrops.forEach(d => {
                if (d[colName]) items = items.concat(d[colName].split(/[,，、\s]+/));
            });
            return Array.from(new Set(items)).filter(x => x).join('、') || "";
        }
    };

    result.drop_rubbish   = mergeColumn('drop_rubbish');
    result.drop_product   = mergeColumn('drop_product');
    result.drop_equidcard = mergeColumn('drop_equidcard');
    result.drop_skillcard = mergeColumn('drop_skillcard');
    result.drop_heroes    = mergeColumn('drop_heroes'); // 完美的 drop_heroes
    result.drop_combo_old = mergeColumn('drop_combo_old');
    result.drop_combo_new = mergeColumn('drop_combo_new');
    result.drop_other     = mergeColumn('drop_other');   // 完美的 drop_other

    if (matchedGlory) {
      result = {
        ...result,
        drop_glory_high: matchedGlory.more,
        drop_glory_low: matchedGlory.low,
        glory_area: matchedGlory.area
      };
    }

    if (matchedPlayer) { result.drop_glory_player = matchedPlayer.drop_content; }

    return result;
  });

  // 給區域連接圖（area-diagram.js）用：查地圖怪物等級
  window.getMapLevel = (id) => (mapData.find(m => m.mapid === id) || {}).maplv || '';
  document.dispatchEvent(new Event('mapdata:ready'));

  if (document.querySelector("#heroes-table tbody")) {
    initTableSearch();
    initColumnSettings();
    // 從英雄頁點光輝過來（?glory=光輝名稱）：只列出掉這個光輝的地圖
    const gloryParam = new URLSearchParams(window.location.search).get('glory');
    const searchInput = document.getElementById('searchInput');
    if (gloryParam && searchInput) {
      searchInput.value = gloryParam.trim();
      applyFilters(gloryParam.trim().toLowerCase());
    }
  }

  // 智慧連動網址導航 (維持不變)
  // ==========================================================================
  // 🧭 智慧連動網址導航（安全升級版：支援舊地圖定位與新隨機任務跨頁定位）
  // ==========================================================================
  const urlParams = new URLSearchParams(window.location.search);
  
  // 舊格式 ?mapId=地圖&zone=分區（隨機任務曾用過）→ 轉成 ?map=，分區由地圖視窗自己讀 zone 參數
  if (urlParams.has('mapId') && !urlParams.has('map')) {
    urlParams.set('map', urlParams.get('mapId'));
    urlParams.delete('mapId');
    if (!urlParams.get('zone')) urlParams.delete('zone');
    history.replaceState(history.state, '', `${location.pathname}?${urlParams}${location.hash}`);
  }

  // 1. 舊有的地圖資源定位功能 (100% 完整保留，一個字都沒動)
  const targetMap = urlParams.get('map');
  const targetResource = urlParams.get('resource');
  const targetX = urlParams.get('x');
  const targetY = urlParams.get('y');

  if (targetMap) {
    setTimeout(() => {
      window.openMapDetail(targetMap);
      if (targetX && targetY && targetResource) {
        setTimeout(() => {
          const item = mapData.find(m => m.mapid === targetMap);
          if (item) {
            window.showResourceMarker(parseFloat(targetX), parseFloat(targetY), targetResource, item.game_max_x, item.game_max_y);
          }
        }, 300);
      }
    }, 500);
  }

  // NPC 定位：從全站搜尋點 NPC 過來（?map=地圖&npc=NPC名稱）→ 切到 NPC 分頁並標出位置
  const targetNpc = urlParams.get('npc');
  if (targetMap && targetNpc) focusNpcFromUrl(targetNpc);
  // 只給 NPC 名稱（任務說明的 ^&名稱|NPC&^ 連結）→ 查它在哪張地圖，網站有顯示的優先
  else if (targetNpc) openNpcAnywhere(targetNpc);

}


let lastWorldDropLv = null;
function renderWorldDropContent(mapLv) {
    const container = document.getElementById('world-drop-content-area');
    if (!container) return;

    // 文片連結用的名稱清單還沒到：先顯示純文字，載入後再畫一次（期間換了地圖或分區就以新的為準）
    lastWorldDropLv = mapLv;
    if (!dropItemSets) {
        loadDropItemSets().then(() => { if (lastWorldDropLv === mapLv) renderWorldDropContent(mapLv); });
    }

    if (!mapLv || mapLv === "-") {
        container.innerHTML = `<p style="color: var(--text-muted);">此地圖無怪物等級資料</p>`;
        return;
    }

    // 1. 解析地圖的等級範圍（支援 "7-13" 或單一數字 "10"）
    let mapMin = 0;
    let mapMax = 0;
    
    const nums = mapLv.match(/\d+/g);
    if (nums) {
        mapMin = parseInt(nums[0]);
        // 如果像 "7-13" 有兩個數字，max 取第二個；如果是單一數字，min 和 max 相同
        mapMax = nums.length > 1 ? parseInt(nums[1]) : mapMin;
    } else {
        container.innerHTML = `<p style="color: var(--text-muted);">此地圖等級格式無法解析</p>`;
        return;
    }

    // 2. 🚀 核心升級：尋找「所有」與該地圖等級區間有交集的 world_drop_tiers 紀錄
    // 區間重疊條件：地圖最小值 <= 區間最大值 且 地圖最大值 >= 區間最小值
    const matchedTiers = worldDropTiersData.filter(tier => {
        const tierMin = parseInt(tier.min_lv);
        const tierMax = parseInt(tier.max_lv);
        return mapMin <= tierMax && mapMax >= tierMin;
    });

    if (matchedTiers.length === 0) {
        container.innerHTML = `<p style="color: var(--text-muted);">此等級區間無世界掉落資料</p>`;
        return;
    }

    // 3. 如果有多個區間（例如 7-13 跨越 1-10 與 11-20），將它們各自欄位的內容進行合併去重
    const mergedData = {
        drop_transform: [],
        drop_card_equip: [],
        drop_card_active: [],
        drop_card_passive: [],
        drop_card_hero: [],
        drop_recipes: [],
        drop_texts: [],
        drop_materials: [],
        drop_other: []
    };

    matchedTiers.forEach(tier => {
        Object.keys(mergedData).forEach(key => {
            if (tier[key]) {
                // 用頓號或逗號切割，並加入陣列
                const items = tier[key].split(/[,，、\s]+/).map(i => i.trim()).filter(i => i);
                mergedData[key] = mergedData[key].concat(items);
            }
        });
    });

    // 4. 對合併後的每個分類去重，排成卡片＋標籤
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const dropFields = [
        { key: 'drop_card_hero', label: '英雄卡', link: 'hero', cls: 'hero' },
        { key: 'drop_card_equip', label: '裝備卡', link: 'equip', cls: 'equip' },
        { key: 'drop_card_active', label: '主動技能卡', link: 'skill', cls: 'skill' },
        { key: 'drop_card_passive', label: '被動技能卡', link: 'skill', cls: 'skill' },
        { key: 'drop_recipes', label: '配方書', link: null, cls: 'item' },
        { key: 'drop_texts', label: '文片', link: 'combo', cls: 'item' },
        { key: 'drop_materials', label: '材料類', link: null, cls: 'item' },
        { key: 'drop_other', label: '其他類', link: null, cls: 'item' },
        { key: 'drop_transform', label: '變身劑 / 還我漂漂水', link: null, cls: 'item' }
    ];

    const tierText = matchedTiers
        .slice().sort((a, b) => parseInt(a.min_lv) - parseInt(b.min_lv))
        .map(t => `Lv ${t.min_lv}–${t.max_lv}`).join('、');
    let html = `<p class="wd-note">對應等級：${esc(tierText)}</p>`;
    let hasAny = false;
    dropFields.forEach(field => {
        const uniqueItems = Array.from(new Set(mergedData[field.key]));
        if (!uniqueItems.length) return;
        hasAny = true;
        // 和「區域掉落」同樣的一行一類排版
        const names = uniqueItems.map(name => {
            const href = field.link ? dropLinkHref(name, field.link) : '';
            return href ? `<a class="hero-link" href="${href}">${esc(name)}</a>` : esc(name);
        }).join('、');
        html += `<p class="align-row"><strong>◢ ${field.label}：</strong><span>${names}</span></p>`;
    });

    container.innerHTML = hasAny ? html : `<p style="color: var(--text-muted);">此等級區間尚無填寫掉落物</p>`;
}


function initTableSearch() {
  const searchInput = document.getElementById("searchInput");
  const clearBtn = document.getElementById('clearFilters');
  if (!searchInput) return;

  renderTable(mapData, "");

  searchInput.addEventListener("input", (e) => {
    const keyword = e.target.value.toLowerCase().trim();
    applyFilters(keyword);
  });

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      applyFilters("");
      searchInput.focus();
    });
  }
}

function applyFilters(keyword) {
  const filtered = mapData.filter(item => {
    return (
      (item.mapid && item.mapid.toLowerCase().includes(keyword)) ||
      (item.drop_rubbish && item.drop_rubbish.includes(keyword)) ||
      (item.drop_heroes && item.drop_heroes.includes(keyword)) || // 🚀 修正：drop_hero -> drop_heroes
      (item.drop_equidcard && item.drop_equidcard.includes(keyword)) ||
      (item.drop_skillcard && item.drop_skillcard.includes(keyword)) ||
      (item.drop_combo_old && item.drop_combo_old.includes(keyword)) ||
      (item.drop_combo_new && item.drop_combo_new.includes(keyword)) ||
      (item.drop_other && item.drop_other.includes(keyword)) ||     // 🚀 新增：支援新表「其他」欄位關鍵字搜尋
      (item.drop_glory_high && item.drop_glory_high.includes(keyword)) ||
      (item.world_drop_transform && item.world_drop_transform.includes(keyword)) ||
      (item.world_drop_card_active && item.world_drop_card_active.includes(keyword)) ||
      (item.world_drop_card_passive && item.world_drop_card_passive.includes(keyword)) ||
      (item.world_drop_card_hero && item.world_drop_card_hero.includes(keyword)) ||
      (item.world_drop_recipes && item.world_drop_recipes.includes(keyword)) ||
      (item.world_drop_texts && item.world_drop_texts.includes(keyword)) ||
      (item.world_drop_materials && item.world_drop_materials.includes(keyword)) ||
      (item.world_drop_other && item.world_drop_other.includes(keyword)) ||
      (item.drop_glory_low && item.drop_glory_low.includes(keyword)) ||
      (item.drop_glory_player && item.drop_glory_player.includes(keyword)) ||
      (item.maplv && String(item.maplv).includes(keyword))
    );
  });
  renderTable(filtered, keyword);
}

function renderTable(data, keyword = "") {
  const thead = document.querySelector("#heroes-table thead tr");
  const tbody = document.querySelector("#heroes-table tbody");
  const table = document.getElementById("heroes-table");
  if (!tbody || !thead) return;

  table.classList.add("rwd-card");
  thead.innerHTML = "";
  activeColumns.forEach(colId => {
    const colInfo = ALL_COLUMNS.find(c => c.id === colId);
    const th = document.createElement("th");
    th.className = "sortable";
    th.dataset.col = colId;
    th.textContent = colInfo ? colInfo.label : colId;
    thead.appendChild(th);
  });

  tbody.innerHTML = "";
  const fragment = document.createDocumentFragment();

  if (data.length === 0) {
    const emptyTr = document.createElement("tr");
    emptyTr.innerHTML = `<td colspan="${activeColumns.length}" style="text-align:center;">找不到相符的地圖資料</td>`;
    tbody.appendChild(emptyTr);
    return;
  }

  data.forEach((item) => {
    const tr = document.createElement("tr");
    tr.style.cursor = "pointer";
    tr.onclick = () => window.openMapDetail(item.mapid);

    activeColumns.forEach((colId, index) => {
      const td = document.createElement("td");
      if (colId === 'mapid') {
        td.classList.add('table-title-cell');
        td.style.textAlign = 'center';
      }
      const colInfo = ALL_COLUMNS.find(c => c.id === colId);
      td.setAttribute("data-label", colInfo ? colInfo.label : colId);
      if (!String(item[colId] ?? "").trim()) td.classList.add("is-empty"); // 手機卡片版不顯示空欄位

      // 🚀 優化點 1：確保欄位沒資料時不會顯示為 undefined
      let val = item[colId] || ""; 
      
      // 🚀 優化點 2：擴大判定，除了 drop_ 開頭，防禦和閃避也納入 formatTieredContent 的排版優化範圍
      const isDropCol = colId.startsWith('drop_') || colId === 'def' || colId === 'dodge';
      // 清單中的垃圾場第一、二層不再顯示 1區～9區標籤，直接合併成同一份掉落清單。
      // 詳細地圖視窗仍保留原本的分區資料與切換功能。
      const shouldFlattenListTiers = ['垃圾場第一層', '垃圾場第二層'].includes(item.mapid);
      const tableValue = isDropCol && (
        String(item.approach_a || '').includes('副本') || shouldFlattenListTiers
      )
        ? stripTierLabels(val)
        : val;
      let content = formatTieredContent(tableValue, isDropCol);

      if (keyword && content !== "-" && content.toLowerCase().includes(keyword.toLowerCase())) {
        const regex = new RegExp(`(${keyword})`, 'gi');
        content = content.replace(regex, '<span class="highlight">$1</span>');
      }

      if (colId === 'mapid') {
        td.innerHTML = `<strong>${content}</strong>`;
      } else if (colId === 'maplv' && val) {
        td.innerHTML = `<span class="lv-badge">${content}</span>`;
      } else {
        td.innerHTML = content;
      }
      tr.appendChild(td);
    });
    fragment.appendChild(tr);
  });
  tbody.appendChild(fragment);
}

function initColumnSettings() {
  const btn = document.getElementById("columnSettingsBtn");
  const menu = document.getElementById("columnSettingsMenu");
  const container = document.getElementById("columnCheckboxes");
  const saveBtn = document.getElementById("saveColumnSettings");
  const closeBtn = document.getElementById("closeColumnSettings");
  const resetBtn = document.getElementById("resetDefaultColumns");

  if (!btn || !menu || !container) return;

  const generateCheckboxes = () => {
    container.innerHTML = "";
    ALL_COLUMNS.forEach(col => {
      const label = document.createElement("label");
      label.className = "checkbox-item";
      const isChecked = activeColumns.includes(col.id) || col.id === 'mapid';
      const isDisabled = col.id === 'mapid';

      label.innerHTML = `
        <input type="checkbox" value="${col.id}" 
          ${isChecked ? 'checked' : ''} 
          ${isDisabled ? 'disabled' : ''}>
        ${col.label} ${isDisabled ? '(固定)' : ''}
      `;
      container.appendChild(label);
    });
  };

  generateCheckboxes();

  btn.onclick = (e) => {
    e.stopPropagation();
    menu.classList.toggle("active");
  };

  closeBtn.onclick = () => menu.classList.remove("active");

  resetBtn.onclick = () => {
    activeColumns = ALL_COLUMNS.filter(c => c.default).map(c => c.id);
    generateCheckboxes();
    saveBtn.click();
  };

  saveBtn.onclick = () => {
    const checkboxes = container.querySelectorAll("input[type='checkbox']");
    activeColumns = Array.from(checkboxes)
      .filter(cb => cb.checked)
      .map(cb => cb.value);

    if (activeColumns.length === 0) activeColumns = ['mapid'];
    localStorage.setItem("mapActiveColumns", JSON.stringify(activeColumns));
    menu.classList.remove("active");
    const searchInput = document.getElementById("searchInput");
    renderTable(mapData, searchInput ? searchInput.value : "");
  };

  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target) && e.target !== btn) {
      menu.classList.remove("active");
    }
  });
}

function loadColumnSettings() {
  const saved = localStorage.getItem("mapActiveColumns");
  if (saved) {
    try {
      activeColumns = JSON.parse(saved);
    } catch (e) {
      activeColumns = ALL_COLUMNS.filter(c => c.default).map(c => c.id);
    }
  } else {
    activeColumns = ALL_COLUMNS.filter(c => c.default).map(c => c.id);
  }
}

function initMapTabs() {
  const tabButtons = document.querySelectorAll(".tab-button");
  const scrollLeftBtn = document.getElementById("scroll-left");
  const scrollRightBtn = document.getElementById("scroll-right");
  const tabsScroll = document.getElementById("tabs-scroll");

  tabButtons.forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".tab-button, .tab-content").forEach(el => el.classList.remove("active"));
      button.classList.add("active");
      const target = document.getElementById(button.dataset.tab);
      if (target) {
        target.classList.add("active");
        if (typeof imageMapResize === 'function') {
          setTimeout(() => imageMapResize('map'), 150);
        }
      }
    });
  });

  if (scrollLeftBtn && scrollRightBtn && tabsScroll) {
    scrollLeftBtn.addEventListener("click", () => tabsScroll.scrollBy({ left: -200, behavior: "smooth" }));
    scrollRightBtn.addEventListener("click", () => tabsScroll.scrollBy({ left: 200, behavior: "smooth" }));
    const updateArrows = () => {
      const scrollLeft = tabsScroll.scrollLeft;
      const maxScroll = tabsScroll.scrollWidth - tabsScroll.clientWidth;
      scrollLeftBtn.style.opacity = scrollLeft <= 0 ? "0.3" : "1";
      scrollLeftBtn.style.pointerEvents = scrollLeft <= 0 ? "none" : "auto";
      scrollRightBtn.style.opacity = scrollLeft >= maxScroll - 1 ? "0.3" : "1";
      scrollRightBtn.style.pointerEvents = scrollLeft >= maxScroll - 1 ? "none" : "auto";
    };
    tabsScroll.addEventListener("scroll", updateArrows);
    window.addEventListener("resize", updateArrows);
    updateArrows();
  }
}

function initImageMapResizer() {
  try {
    if (typeof imageMapResize === 'function' && document.querySelector('map')) {
      imageMapResize('map');
    }
  } catch (e) { console.warn("Resizer skipped"); }
}

function showModal() {
  const modalBox = document.getElementById("modalBox");
  const overlay = document.getElementById("modalOverlay");
  if (modalBox) {
    MoModal.open();
    modalBox.scrollTop = 0;
  }
}

function closeModal() {
  const box = document.getElementById("modalBox");
  const overlay = document.getElementById("modalOverlay");
  if (box) {
      MoModal.close();
      box.classList.remove("modal-large-mode");
  }
}

function bindModalEvents() {
  const overlay = document.getElementById("modalOverlay");
  const closeBtn = document.querySelector(".close-btn");
}
