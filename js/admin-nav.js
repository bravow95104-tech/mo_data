// ==========================================
// 後台左側選單、換頁、網址記住位置、頁面說明與操作步驟
// ==========================================
import { TABLE_CONFIGS, PAGE_FLOWS } from './admin-config.js'
import { app, escHtml } from './admin-core.js'
import { FILTER_EMPTY, getFilterField, setupFilterBar, loadTableData } from './admin-table.js'
import { renderPageDrafts } from './admin-draft.js'
import { renderChangesView, renderTrashView } from './admin-history.js'
import { renderHealthView } from './admin-health.js'
import { loadDashboardData } from './admin-dashboard.js'
import { renderFindView } from './admin-find.js'

// 左側選單：整排收起／展開、分組開合（都記在這台電腦）、快速找功能
const NAV_STATE_KEY = 'modata_admin_nav';
export function setupNavExtras() {
    const panel = document.getElementById('navPanel');
    const backdrop = document.getElementById('navBackdrop');
    const scroll = document.getElementById('navScroll');
    const toggle = document.getElementById('navToggle');
    const filter = document.getElementById('navFilter');
    const secs = [...scroll.querySelectorAll('.nav-sec')];
    const items = [...scroll.querySelectorAll('.nav-item')];
    const secName = (sec) => sec.querySelector('.nav-group').textContent.trim();
    const mobile = window.matchMedia('(max-width: 900px)');

    let state = {};
    try { state = JSON.parse(localStorage.getItem(NAV_STATE_KEY) || '{}') || {}; } catch { /* 讀不到就用預設 */ }
    const save = () => { try { localStorage.setItem(NAV_STATE_KEY, JSON.stringify(state)); } catch { /* 存不了沒關係 */ } };

    // 分組開合
    const setSec = (sec, open) => {
        sec.classList.toggle('open', open);
        sec.querySelector('.nav-group').setAttribute('aria-expanded', String(open));
    };
    const saveSecs = () => { state.groups = secs.filter(s => s.classList.contains('open')).map(secName); save(); };
    const openNames = Array.isArray(state.groups) ? state.groups : ['總覽'];
    secs.forEach(sec => setSec(sec, openNames.includes(secName(sec))));

    // 打字找功能：不管分組有沒有收合，符合的都列出來
    const applyFilter = () => {
        const kw = filter.value.trim().toLowerCase();
        panel.classList.toggle('filtering', !!kw);
        let any = false;
        secs.forEach(sec => {
            let hits = 0;
            sec.querySelectorAll('.nav-item').forEach(el => {
                const hit = !kw || el.textContent.toLowerCase().includes(kw) || el.dataset.page.toLowerCase().includes(kw);
                el.style.display = hit ? '' : 'none';
                if (hit) hits++;
            });
            sec.style.display = hits ? '' : 'none';
            if (hits) any = true;
        });
        document.getElementById('navEmpty').style.display = any ? 'none' : 'block';
    };
    const clearFilter = () => { if (filter.value) { filter.value = ''; applyFilter(); } };

    // 整排收起／展開：電腦版推開內容並記住；手機版蓋在上面，每次都從收起開始
    const setOpen = (open) => {
        panel.hidden = !open;
        backdrop.hidden = !(open && mobile.matches);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.title = open ? '收起選單' : '展開選單';
    };
    const closeMobile = () => { if (mobile.matches && !panel.hidden) { setOpen(false); toggle.focus({ preventScroll: true }); } };
    const initOpen = () => setOpen(!mobile.matches && state.collapsed !== true);
    initOpen();
    mobile.addEventListener('change', initOpen);
    toggle.addEventListener('click', () => {
        const open = panel.hidden;
        setOpen(open);
        if (mobile.matches) { if (open) panel.focus({ preventScroll: true }); }
        else { state.collapsed = !open; save(); }
    });
    backdrop.addEventListener('click', closeMobile);
    document.getElementById('navClose').addEventListener('click', closeMobile);

    scroll.addEventListener('click', (e) => {
        const head = e.target.closest('.nav-group');
        if (head) {
            if (panel.classList.contains('filtering')) return; // 搜尋中本來就全部攤開
            const sec = head.closest('.nav-sec');
            setSec(sec, !sec.classList.contains('open'));
            saveSecs();
            return;
        }
        const item = e.target.closest('.nav-item');
        if (!item) return;
        // 進到某一頁（包含從別的地方跳過來）：打開它的分組，讓人看得到自己在哪
        clearFilter();
        const sec = item.closest('.nav-sec');
        if (!sec.classList.contains('open')) { setSec(sec, true); saveSecs(); }
        if (!panel.hidden) item.scrollIntoView({ block: 'nearest' });
        closeMobile();
    });
    filter.addEventListener('input', applyFilter);
    // 用鍵盤也能操作：Tab 移動、Enter 開啟、Esc 清掉搜尋（手機版關閉選單）
    items.forEach(el => { el.tabIndex = 0; el.setAttribute('role', 'button'); });
    panel.addEventListener('keydown', (e) => {
        if (e.isComposing) return; // 中文選字時的 Enter／Esc 不算
        if (e.key === 'Escape') { e.stopPropagation(); clearFilter(); closeMobile(); return; }
        if (e.key !== 'Enter') return;
        const item = e.target === filter
            ? (filter.value.trim() && items.find(el => el.style.display !== 'none'))
            : e.target.closest('.nav-item');
        if (item) { e.preventDefault(); item.click(); }
    });
}

// 初始化選單項目
export function initSidebar() {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.onclick = function() {
            const page = this.dataset.page;
            document.getElementById('healthView').style.display = 'none';
            document.getElementById('filterBar').style.display = 'none';
            document.getElementById('bulkBar').style.display = 'none';

            document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
            this.classList.add('active');

            // 🚀 自動滾動到最上面
            window.scrollTo(0, 0);
            const contentArea = document.querySelector('.content');
            if (contentArea) contentArea.scrollTop = 0;
            document.getElementById('tableView').scrollTop = 0;

            // 🚀 清空搜尋內容
            const globalSearch = document.getElementById('globalSearch');
            if (globalSearch) {
                globalSearch.value = '';
                const clearBtn = document.getElementById('clearSearch');
                if (clearBtn) clearBtn.style.display = 'none';
            }

            if (page === 'dashboard') {
                app.currentTable = 'dashboard';
                renderPageHelp(null);
                document.getElementById('statInfo').style.display = 'none';
                loadDashboardData();
                return;
            }

            if (page === 'trash') {
                app.currentTable = 'trash';
                renderPageHelp(null);
                document.getElementById('pageTitle').innerText = '最近刪除（可救回）';
                ['dashboardView', 'tableView', 'pageActions', 'statInfo'].forEach(id => document.getElementById(id).style.display = 'none');
                document.getElementById('healthView').style.display = 'block';
                renderTrashView();
                writeHash(); renderPageDrafts();
                return;
            }

            if (page === 'changes') {
                app.currentTable = 'changes';
                renderPageHelp(null);
                document.getElementById('pageTitle').innerText = '修改紀錄';
                ['dashboardView', 'tableView', 'pageActions', 'statInfo'].forEach(id => document.getElementById(id).style.display = 'none');
                document.getElementById('healthView').style.display = 'block';
                renderChangesView();
                writeHash(); renderPageDrafts();
                return;
            }

            if (page === 'find') {
                app.currentTable = 'find';
                renderPageHelp(null);
                document.getElementById('pageTitle').innerText = '全站找資料';
                ['dashboardView', 'tableView', 'pageActions', 'statInfo'].forEach(id => document.getElementById(id).style.display = 'none');
                document.getElementById('healthView').style.display = 'block';
                renderFindView();
                writeHash(); renderPageDrafts();
                return;
            }

            if (page === 'health') {
                app.currentTable = 'health';
                renderPageHelp(null);
                document.getElementById('pageTitle').innerText = '資料健檢';
                ['dashboardView', 'tableView', 'pageActions', 'statInfo'].forEach(id => document.getElementById(id).style.display = 'none');
                document.getElementById('healthView').style.display = 'block';
                renderHealthView();
                writeHash(); renderPageDrafts();
                return;
            }

            if (!TABLE_CONFIGS[page]) {
                alert(this.innerText + ' 配置尚未在 admin-config.js 定義'); return;
            }

            app.currentTable = page;
            app.allData = []; // 🚀 切換頁面時先清空舊資料，避免新增時 sort_id 抓到上一頁的
            document.getElementById('pageTitle').innerText = TABLE_CONFIGS[page].title;
            renderPageHelp(TABLE_CONFIGS[page]);
            document.getElementById('addBtn').innerHTML = `<i class="fas fa-plus"></i> 新增${TABLE_CONFIGS[page].title.replace('管理', '')}`;
            document.getElementById('batchAddBtn').style.display = TABLE_CONFIGS[page].batchAdd ? '' : 'none';

            document.getElementById('dashboardView').style.display = 'none';
            document.getElementById('tableView').style.display = 'block';
            document.getElementById('pageActions').style.display = 'block';
            document.getElementById('statInfo').style.display = 'block';
            document.getElementById('stat-count').innerText = '...';

            setupFilterBar();
            app.selectedIds = new Set();
            app.pendingFilterRestore = page; // 載入後套用這頁上次選的篩選
            writeHash();
            renderPageDrafts();
            loadTableData();
        };
    });
}

// ---------- 網址記住目前頁面、篩選、搜尋（重新整理、重新登入後回到同一個地方）----------
const PAGE_FILTER_KEY = 'modata_admin_page_filters';
export const readPageFilters = () => { try { return JSON.parse(sessionStorage.getItem(PAGE_FILTER_KEY) || '{}'); } catch { return {}; } };
export function rememberPageFilter(page, value) {
    const all = readPageFilters();
    if (value) all[page] = value; else delete all[page];
    try { sessionStorage.setItem(PAGE_FILTER_KEY, JSON.stringify(all)); } catch {}
}
export function writeHash() {
    const p = new URLSearchParams();
    if (app.currentTable && app.currentTable !== 'dashboard') p.set('page', app.currentTable);
    const fv = TABLE_CONFIGS[app.currentTable] ? (document.getElementById('tableFilter')?.value || '') : '';
    const q = TABLE_CONFIGS[app.currentTable] ? (document.getElementById('globalSearch')?.value || '') : '';
    if (fv) p.set('f', fv);
    if (q) p.set('q', q);
    const h = p.toString();
    const url = location.pathname + location.search + (h ? '#' + h : '');
    if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
}
// 回傳 true＝已經照網址開好頁面
export function restoreFromHash() {
    const p = new URLSearchParams(location.hash.replace(/^#/, ''));
    const page = p.get('page');
    const nav = page && document.querySelector(`.nav-item[data-page="${CSS.escape(page)}"]`);
    if (!nav) return false;
    if (p.get('f')) rememberPageFilter(page, p.get('f'));
    const q = p.get('q') || '';
    nav.click();
    if (q && TABLE_CONFIGS[page]) {
        const s = document.getElementById('globalSearch');
        s.value = q;
        document.getElementById('clearSearch').style.display = 'block';
        writeHash();
    }
    return true;
}

// 操作步驟：這頁屬於哪個流程（PAGE_FLOWS）就列出全部步驟、標出現在第幾步，點步驟直接換頁
function pageFlowHtml(page) {
    const flow = PAGE_FLOWS.find(f => f.steps.some(st => st.page === page));
    if (!flow) return '';
    const at = flow.steps.findIndex(st => st.page === page);
    const btns = flow.steps.map((st, i) => `<li><button type="button" onclick="gotoFlowStep('${st.page}')"${i === at ? ' aria-current="step"' : ''}><span class="flow-no">${i + 1}</span>${escHtml(st.label)}</button></li>`).join('');
    return `<div class="page-flow"><div class="flow-title">${escHtml(flow.title)}（點步驟可以直接換頁）</div><ol>${btns}</ol><div class="flow-now"><b>現在是第 ${at + 1} 步，共 ${flow.steps.length} 步：</b>${escHtml(flow.steps[at].tip)}</div></div>`;
}
// 換步驟時，把正在看的地圖一起帶過去（那一頁有這張地圖的資料才會套用篩選）
let flowMap = '';
const isMapFilter = (page) => ['map_name', 'map_id'].includes(getFilterField(TABLE_CONFIGS[page]));
window.gotoFlowStep = (page) => {
    if (page === app.currentTable) return;
    if (isMapFilter(app.currentTable)) flowMap = document.getElementById('tableFilter')?.value || '';
    if (flowMap === FILTER_EMPTY) flowMap = '';
    if (flowMap && isMapFilter(page)) rememberPageFilter(page, flowMap);
    document.querySelector(`.nav-item[data-page="${CSS.escape(page)}"]`)?.click();
};

// 頁面說明：admin-config.js 裡有 help（字串陣列）的頁面，在標題下方顯示可展開的說明
function renderPageHelp(config) {
    const box = document.getElementById('pageHelp');
    if (!box) return;
    const flow = config ? pageFlowHtml(app.currentTable) : '';
    if (!config || (!config.help && !flow)) { box.style.display = 'none'; box.innerHTML = ''; return; }
    if (!config.help) { box.innerHTML = flow; box.style.display = 'block'; return; }
    const items = Array.isArray(config.help) ? config.help : [config.help];
    box.innerHTML = `${flow}<details><summary><i class="fas fa-circle-info"></i> 這頁怎麼用（點開看說明）</summary><ul>${items.map(t => `<li>${t}</li>`).join('')}</ul></details>`;
    box.style.display = 'block';
}
