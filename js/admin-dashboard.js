// ==========================================
// 後台儀表板：筆數、最近修改、資料庫用量
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { supabase, escHtml } from './admin-core.js'
import { renderPageDrafts } from './admin-draft.js'
import { readTrash, trashLabel } from './admin-history.js'
import { readHealthSummary, runHealthCheck, runImageCheck } from './admin-health.js'
import { writeHash } from './admin-nav.js'

// 載入儀表板統計數據
export async function loadDashboardData() {
    writeHash();
    renderPageDrafts();
    document.getElementById('pageTitle').innerText = '儀表板概覽';
    document.getElementById('dashboardView').style.display = 'grid';
    document.getElementById('tableView').style.display = 'none';
    document.getElementById('pageActions').style.display = 'none';
    renderDashTodo();

    const tables = {
        heroes: ['heroes'],
        equips: ['weapons', 'equipment', 'accessories'],
        cards: ['card_equip', 'card_active', 'card_passive', 'card_spirit'],
        maps: ['detailed_map'],
        quests: ['quests','random_quest','quest_star','quest_job','quest_rebirth'],
        changelogs: ['changelog']
    };

    // 所有表同時查，不用一張等一張；哪張卡片先查完就先顯示
    await Promise.all(Object.entries(tables).map(async ([key, tableNames]) => {
        const results = await Promise.all(tableNames.map(name => supabase.from(name).select('*', { count: 'exact', head: true })));
        const total = results.reduce((sum, { count, error }) => sum + (error ? 0 : count), 0);
        document.getElementById(`dash-${key}`).innerText = total;
    }));
}
let recentEditsCache = null;
async function loadRecentEdits() {
    if (recentEditsCache && Date.now() - recentEditsCache.at < 2 * 60 * 1000) return recentEditsCache.rows;
    const pages = Object.entries(TABLE_CONFIGS).filter(([, c]) => c && c.tableName);
    const lists = await Promise.all(pages.map(async ([page, c]) => {
        const { data, error } = await supabase.from(c.tableName).select('*').not('updated_at', 'is', null).order('updated_at', { ascending: false }).limit(5);
        return error ? [] : (data || []).map(row => ({ page, title: c.title, row }));
    }));
    // 同一張表可能有兩個管理頁，同一筆只留一次
    const seen = new Set();
    const rows = lists.flat().sort((a, b) => String(b.row.updated_at).localeCompare(String(a.row.updated_at)))
        .filter(r => { const k = r.page.replace(/[-_]/g, '') + '|' + r.row.id; if (seen.has(TABLE_CONFIGS[r.page].tableName + '|' + r.row.id)) return false; seen.add(TABLE_CONFIGS[r.page].tableName + '|' + r.row.id); return true; })
        .slice(0, 10);
    recentEditsCache = { at: Date.now(), rows };
    return rows;
}
const shortTime = (t) => { const d = new Date(t); if (isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
window.dashGoHealth = (images) => {
    document.querySelector('.nav-item[data-page="health"]')?.click();
    setTimeout(() => (images ? runImageCheck : runHealthCheck)(), 50);
};
// 資料庫用量（要先跑 62_後台顯示資料庫用量.sql）；免費方案的資料庫額度是 500 MB
const DB_LIMIT_MB = 500;
let dbUsageCache = null;
const sizeText = (b) => { const mb = b / 1048576; return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`; };
async function renderDbUsage() {
    let html;
    try {
        if (!dbUsageCache || Date.now() - dbUsageCache.at > 5 * 60 * 1000) {
            const { data, error } = await supabase.rpc('admin_db_usage');
            if (error) throw error;
            dbUsageCache = { at: Date.now(), data };
        }
        const bytes = Number(dbUsageCache.data.bytes);
        const pct = bytes / (DB_LIMIT_MB * 1048576) * 100;
        const color = pct >= 90 ? '#dc2626' : pct >= 70 ? '#f59e0b' : '#10b981';
        const titleOf = (t) => t === 'admin_changes' ? '修改紀錄' : Object.values(TABLE_CONFIGS).find(c => c && c.tableName === t)?.title || t;
        html = `
                <div style="font-size:14px;"><b style="font-size:22px; color:${color};">${sizeText(bytes)}</b> ／ ${DB_LIMIT_MB} MB（${pct.toFixed(1)}%）</div>
                <div class="dash-meter"><div style="width:${Math.min(100, pct)}%; background:${color};"></div></div>
                <p style="margin:0 0 8px; font-size:12px; color:#64748b;">${pct >= 90 ? '快滿了，請清理資料或考慮升級方案。' : pct >= 70 ? '用了七成以上，可以開始留意。' : '空間還很夠。'}上限以免費方案計算，圖片放在 GitHub，不算在內。</p>
                <ul>${(dbUsageCache.data.top || []).map(t => `<li><span class="grow" title="${escHtml(t.name)}">${escHtml(titleOf(t.name))}</span><span class="muted">${sizeText(Number(t.bytes))}</span></li>`).join('')}</ul>`;
    } catch (e) {
        html = e.code === 'PGRST202'
            ? '<p style="margin:0; color:#b45309;">還沒啟用：請先在 Supabase 執行「62_後台顯示資料庫用量.sql」。</p>'
            : `<p style="margin:0; color:#dc2626;">讀取失敗：${escHtml(e.message)}</p>`;
    }
    const box = document.getElementById('dashUsage');
    if (box) box.innerHTML = html;
}
export async function renderDashTodo() {
    const box = document.getElementById('dashTodo');
    if (!box) return;
    const sum = readHealthSummary();
    const healthBody = !sum ? '<p class="muted" style="margin:0; color:#94a3b8;">背景檢查中…（約 10 秒）</p>'
        : !sum.n ? '<p class="dash-ok" style="margin:0;"><i class="fas fa-check-circle"></i> 名稱與座標都沒發現問題</p>'
        : `<ul>${sum.top.slice(0, 6).map(g => `<li><span class="grow">${escHtml(g.title)}</span><span class="dash-warn">${g.count} 筆</span></li>`).join('')}</ul>`;
    const trashN = readTrash().length;
    box.innerHTML = `
            <div class="dash-box">
                <h3><i class="fas fa-stethoscope"></i> 資料健檢 ${sum && sum.n ? `<span class="nav-badge" style="margin-left:0;">${sum.n} 類</span>` : ''}</h3>
                ${healthBody}
                <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary" onclick="dashGoHealth(false)"><i class="fas fa-search"></i> 看詳細、直接修改</button>
                    <button type="button" class="btn" style="background:#fef3c7; color:#92400e;" onclick="dashGoHealth(true)"><i class="fas fa-image"></i> 檢查缺圖</button>
                </div>
            </div>
            <div class="dash-box">
                <h3><i class="fas fa-clock-rotate-left"></i> 最近修改的資料</h3>
                <ul id="dashRecent"><li class="muted" style="color:#94a3b8;">載入中…</li></ul>
            </div>
            <div class="dash-box">
                <h3><i class="fas fa-trash-restore"></i> 最近刪除</h3>
                <p style="margin:0 0 12px; font-size:14px;">${trashN ? `這台電腦有 <b>${trashN}</b> 筆刪掉的資料可以救回。` : '沒有刪除紀錄。'}</p>
                ${trashN ? `<button type="button" class="btn" style="background:#f1f5f9;" onclick="document.querySelector('.nav-item[data-page=&quot;trash&quot;]').click()">去看看</button>` : ''}
            </div>
            <div class="dash-box">
                <h3><i class="fas fa-database"></i> 資料庫用量</h3>
                <div id="dashUsage"><p style="margin:0; color:#94a3b8;">載入中…</p></div>
            </div>`;
    renderDbUsage();
    try {
        const rows = await loadRecentEdits();
        const ul = document.getElementById('dashRecent');
        if (!ul) return;
        ul.innerHTML = rows.length ? rows.map(r => `<li><span class="muted">${escHtml(shortTime(r.row.updated_at))}</span><span class="grow" title="${escHtml(r.title)}：${escHtml(trashLabel({ row: r.row }))}"><span style="color:#64748b;">${escHtml(String(r.title).replace(/管理$/, ''))}：</span>${escHtml(trashLabel({ row: r.row }))}</span><button type="button" class="btn btn-edit" onclick="goEdit('${escHtml(r.page)}','${escHtml(r.row.id)}')"><i class="fas fa-edit"></i> 修改</button></li>`).join('')
            : '<li class="muted" style="color:#94a3b8;">還沒有修改紀錄</li>';
    } catch (e) {
        const ul = document.getElementById('dashRecent');
        if (ul) ul.innerHTML = `<li style="color:#dc2626;">讀取失敗：${escHtml(e.message)}</li>`;
    }
}
