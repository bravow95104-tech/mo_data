import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { renderMarkup, stripMarkup } from '/mo_data/js/markup.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
let allQuestData = [];

// 地圖名稱清單：任務地區／起始 NPC 只有對得上地圖名稱時才變成連結
let mapNames = new Set();
const mapNamesReady = supabase.from('detailed_map').select('mapid')
    .then(({ data }) => { mapNames = new Set((data || []).map((m) => String(m.mapid || '').trim())); })
    .catch(() => {});

document.addEventListener("DOMContentLoaded", () => {
    // 1. 從 Supabase 載入資料
    async function loadQuests() {
        try {
            const { data, error } = await supabase
                .from('quests')
                .select('*')
                .order('sort_id', { ascending: true });

            if (error) throw error;

            // 將 quest_id 映射回 id 以保持與現有程式碼相容
            allQuestData = data.map(item => ({
                ...item,
                id: item.quest_id 
            }));

            // 🚀 產生動態地區篩選按鈕
            renderAreaFilters(allQuestData);

            renderQuests(allQuestData);
            await mapNamesReady; // 地圖名稱載好才開，連結才會出現
            openFromQuery();
        } catch (err) {
            console.error("❌ 載入失敗：", err);
            const tbody = document.querySelector("#quest-table tbody");
            if (tbody) tbody.innerHTML = `<tr><td colspan="5" class="quest-empty">資料載入失敗，請稍後重新整理頁面</td></tr>`;
        }
    }

    initQuestTable();
    loadQuests();

    // 🚀 動態地區按鈕生成
    function renderAreaFilters(data) {
        const areaContainer = document.getElementById('areaFilterContainer');
        if (!areaContainer) return;

        // 提取所有唯一地區，排除空白
        const uniqueAreas = [...new Set(data.map(q => q.area).filter(a => a && a.trim() !== ""))].sort();
        
        areaContainer.innerHTML = uniqueAreas.map(area => `
            <button class="filter-btn" data-type="area" data-value="${area}">${area}</button>
        `).join('');

        // 為新產生的按鈕綁定事件
        areaContainer.querySelectorAll('.filter-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                btn.classList.toggle('active');
                applyFilters();
            });
        });
    }

    // 2. 監聽搜尋與篩選邏輯
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            clearTimeout(window.searchTimer);
            window.searchTimer = setTimeout(applyFilters, 300);
        });
    }

    // --- 摺疊選單邏輯 ---
    document.querySelectorAll(".accordion-header").forEach((header) => {
        header.addEventListener("click", () => {
            header.parentElement.classList.toggle("collapsed");
        });
    });
    // 手機版：地區按鈕很多，篩選條件預設收起，點標題再展開
    if (window.matchMedia("(max-width: 768px)").matches) document.getElementById("filterContainer")?.classList.add("collapsed");

    // --- 篩選按鈕邏輯 (支援多選) ---
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            // 切換目前的按鈕狀態
            btn.classList.toggle('active');
            applyFilters();
        });
    });

    const clearBtn = document.getElementById('clearFilters');
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            if (searchInput) searchInput.value = '';
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            applyFilters();
        });
    }
});

/**
 * ✅ 核心：文字處理函式
 */
function formatContent(text) {
    if (!text) return "-";
    // 特殊標記 ^&…&^：沒寫種類＝亮度提示（任務道具），也可以寫 ^&茯苓|道具&^ 連到道具頁（見 markup.js）
    return renderMarkup(String(text), { defaultKind: '亮' }).replace(/\n/g, "<br>");
}

/**
 * ✅ 核心：搜尋過濾 (支援多條件)
 */
function applyFilters() {
    const searchInput = document.getElementById('searchInput');
    const keyword = searchInput ? searchInput.value.trim().toLowerCase() : "";
    
    // 取得所有啟用的篩選條件
    const activeFilters = {};
    document.querySelectorAll('.filter-btn.active').forEach(btn => {
        const type = btn.dataset.type;
        const val = btn.dataset.value;
        if (!activeFilters[type]) activeFilters[type] = [];
        activeFilters[type].push(val);
    });

    const filtered = allQuestData.filter(task => {
        // 1. 關鍵字搜尋
        const cleanId = stripMarkup(task.id || "");
        const cleanArea = stripMarkup(task.area || "");
        const cleanAward = stripMarkup(task.award || "");
        const cleanRestriction = stripMarkup(task.restriction || "");
        const cleanStart = stripMarkup(task.start || "");
        const cleanProcess = stripMarkup(task.process || "");
        const cleanRemark = stripMarkup(task.remark || "");
        
        const searchStr = [cleanId, cleanArea, cleanStart, cleanAward, cleanRestriction, cleanProcess, cleanRemark].join("|").toLowerCase();
        const matchKeyword = searchStr.includes(keyword);

        // 2. 多條件篩選 (各群組內為 OR, 群組間為 AND)
        let matchButton = true;
        for (const type in activeFilters) {
            const values = activeFilters[type];
            const taskValue = String(task[type] || "");
            if (!values.includes(taskValue)) {
                matchButton = false;
                break;
            }
        }

        return matchKeyword && matchButton;
    });

    renderQuests(filtered);
}

// ✅ 渲染：表格列表，點一列開啟完整任務資料
const plain = (t) => stripMarkup(t || "");
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function rewardSummary(task) {
    const parts = [];
    if (task.process_exp) parts.push(`<span class="q-badge q-badge-exp">經驗 ${esc(task.process_exp)}</span>`);
    if (task.process_money) parts.push(`<span class="q-badge q-badge-money">金錢 ${esc(task.process_money)}</span>`);
    if (task.process_renown) parts.push(`<span class="q-badge q-badge-renown">名聲 ${esc(task.process_renown)}</span>`);
    if (task.process_item) parts.push(`<span class="q-badge q-badge-item">物品</span>`);
    return parts.length ? `<div class="badge-list">${parts.join("")}</div>` : "-";
}

function renderQuests(data) {
    const tbody = document.querySelector("#quest-table tbody");
    if (!tbody) return;

    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="quest-empty">找不到相符的任務內容</td></tr>`;
        return;
    }

    tbody.innerHTML = data.map((task, i) => `
        <tr class="quest-row" tabindex="0" data-index="${allQuestData.indexOf(task)}">
            <td class="quest-name-cell">
                <span class="quest-name">${formatContent(task.id)}</span>
                <span class="quest-area-m">${esc(task.area) || ""}</span>
                ${task.star ? `<span class="quest-chain">${esc(task.star)}</span>` : ""}
            </td>
            <td>${esc(task.area) || "-"}</td>
            <td class="quest-npc">${formatContent(task.start)}</td>
            <td class="quest-cond" title="${esc(plain(task.restriction))}">${esc(plain(task.restriction).split("\n")[0]) || "-"}</td>
            <td>${rewardSummary(task)}</td>
        </tr>`).join("");
}

// 點列表開啟詳細視窗（用原本的任務卡片版面）
// 任務地區 → 地圖連結（新分頁開地圖視窗）
const MAP_PAGE = '/mo_data/map/detailed_map.html';
function cleanQuestText(t) {
    return stripMarkup(t || '').trim();
}
function areaLinkHtml(area) {
    const name = cleanQuestText(area);
    if (!name) return '-';
    if (!mapNames.has(name)) return esc(name);
    return `<a class="quest-map-link" href="${MAP_PAGE}?map=${encodeURIComponent(name)}" target="_blank" rel="noopener" title="在地圖上查看${esc(name)}">${esc(name)} <span aria-hidden="true">🗺</span></a>`;
}
// 起始 NPC → 開地圖並標出 NPC。寫法像「地理師 徐銘(64,74)」「京城古董舖,強納森(9,69)」：
// 取括號前最後一段當名字（括號內的座標常是屋內座標，不拿來標點）
function npcLinkHtml(start, area) {
    const raw = cleanQuestText(start);
    const map = cleanQuestText(area);
    if (!raw || !map || !mapNames.has(map) || /\n/.test(raw)) return formatContent(start);
    // 去掉最後的括號（座標或「客棧 26,55」這類說明）
    const namePart = raw.replace(/[（(][^（()）]*[)）]\s*$/, '').trim();
    const name = namePart.split(/[\s　,，、]+/).filter(Boolean).pop() || namePart;
    if (!name) return formatContent(start);
    let href = `${MAP_PAGE}?map=${encodeURIComponent(map)}&npc=${encodeURIComponent(name)}`;
    return `<a class="quest-map-link" href="${href}" target="_blank" rel="noopener" title="在地圖上標出${esc(name)}的位置">${esc(raw)} <span aria-hidden="true">📍</span></a>`;
}

function buildCard(task) {
    const rewardBadges = [];
    if (task.process_exp)    rewardBadges.push(`<span class="q-badge q-badge-exp">經驗：${task.process_exp}</span>`);
    if (task.process_money)  rewardBadges.push(`<span class="q-badge q-badge-money">金錢：${task.process_money} 元</span>`);
    if (task.process_renown) rewardBadges.push(`<span class="q-badge q-badge-renown">名聲：${task.process_renown}</span>`);

    let rewardHtml = "";
    if (rewardBadges.length > 0 || task.process_item || task.process) {
        rewardHtml = `
            <div class="mission-section">
                <div class="section-title">任務獎勵</div>
                <div class="reward-content">
                    <div class="badge-list">${rewardBadges.join("")}</div>
                    ${task.process_item ? `<div class="item-reward"><strong>物品：</strong>${formatContent(task.process_item)}</div>` : ""}
                    ${task.process ? `<div class="reward-detail">${formatContent(task.process)}</div>` : ""}
                </div>
            </div>`;
    }

    let imageSection = "";
    if (task.image) {
        const imgSrc = task.image.startsWith('http') ? task.image : `/mo_data/pic/quest/${task.image.toLowerCase()}`;
        imageSection = `<div class="mission-section img-section"><div class="section-title">任務參考圖</div><img src="${imgSrc}" class="mission-img" onerror="this.closest('.img-section').style.display='none'"></div>`;
    }

    return `
        <div class="mission-card">
            <div class="mission-header">
                <div class="mission-tag">${task.star || "一般任務"}</div>
                <h3 class="mission-title" id="quest-dialog-title">${formatContent(task.id) || "未命名任務"}</h3>
            </div>
            <div class="mission-body">
                <div class="info-grid">
                    <div class="info-item"><span class="label">任務地區</span><span class="value">${areaLinkHtml(task.area)}</span></div>
                    <div class="info-item"><span class="label">起始 NPC</span><span class="value">${npcLinkHtml(task.start, task.area)}</span></div>
                </div>
                <div class="mission-section">
                    <div class="section-title">任務條件</div>
                    <div class="section-text">${formatContent(task.restriction)}</div>
                </div>
                <div class="mission-section">
                    <div class="section-title">任務流程</div>
                    <div class="section-text">${formatContent(task.award)}</div>
                </div>
                ${rewardHtml}
                ${task.remark ? `
                <div class="mission-section remark-section">
                    <div class="section-title">備註</div>
                    <div class="section-text">${formatContent(task.remark)}</div>
                </div>` : ""}
                ${imageSection}
            </div>
        </div>`;
}

function openQuest(task) {
    const body = document.getElementById("modalContent");
    if (!body || !task) return;
    body.innerHTML = buildCard(task);
    MoModal.open({ name: plain(task.id).trim() });
}

function initQuestTable() {
    const tbody = document.querySelector("#quest-table tbody");
    if (!tbody) return;

    const openFromRow = (row) => {
        if (row) openQuest(allQuestData[Number(row.dataset.index)]);
    };
    tbody.addEventListener("click", (e) => openFromRow(e.target.closest(".quest-row")));
    tbody.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            const row = e.target.closest(".quest-row");
            if (row) { e.preventDefault(); openFromRow(row); }
        }
    });
    // 關閉（×、點背景、Esc）由全站共用的 MoModal 處理
}

// 從全站搜尋點進來（?q=任務名稱）且剛好對到一筆時，直接打開它
function openFromQuery() {
    const params = new URLSearchParams(location.search);
    const q = params.get("q") || params.get("name"); // ?name= 是分享出來的彈窗網址
    if (!q) return;
    const hit = allQuestData.filter((t) => plain(t.id).trim() === q.trim());
    if (hit.length === 1) openQuest(hit[0]);
}
