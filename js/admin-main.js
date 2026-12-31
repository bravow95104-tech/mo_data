// ==========================================
// 後台入口（admin.html 只載入這支）：登入檢查、閒置登出、啟動
// 各功能在 admin-*.js：core 共用、ui 小元件、nav 選單與頁面說明、
// dashboard 儀表板、table 列表、form 編輯表單、draft 草稿、suggest 打字建議、
// map 地圖選點與畫分區、markup 特殊標記、rename 改名連動、upload 上傳圖示、
// import 批次新增與 Excel 匯入、history 修改紀錄與最近刪除、health 資料健檢、
// find 全站找資料
// 頁面欄位設定在 admin-config.js
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { supabase, app } from './admin-core.js'
import { showToast } from './admin-ui.js'
import { saveDraftNow } from './admin-draft.js'
import { autoHealthCheck } from './admin-health.js'
import { loadDashboardData } from './admin-dashboard.js'
import { setupNavExtras, initSidebar, restoreFromHash } from './admin-nav.js'
import './admin-suggest.js'
import './admin-map.js'
import './admin-table.js'
import './admin-form.js'
import './admin-rename.js'
import './admin-upload.js'
import './admin-import.js'
import './admin-history.js'
import './admin-markup.js'
import './admin-find.js'

window.TABLE_CONFIGS = TABLE_CONFIGS;
let idleTimer;
let isIntentionalLogout = false; // 🚀 主動登出時不要跳「登入過期」提示
let isRedirecting = false;       // 🚀 避免多個檢查同時跳出提示

// 統一的「強制回登入頁」處理：只提示一次
function forceRelogin(message) {
    if (isRedirecting || isIntentionalLogout) return;
    isRedirecting = true;
    saveDraftNow(); // 表單沒存的先留成草稿
    if (message) alert(message);
    window.location.href = 'login.html' + location.hash; // 重新登入後回到同一頁
}

// 統一的主動登出流程
async function doLogout(target) {
    isIntentionalLogout = true;
    await supabase.auth.signOut();
    window.location.href = target;
}

// 閒置多久自動登出（分鐘，0＝不自動登出），右上角可以改，記在這台電腦
const IDLE_KEY = 'modata_idle_min';
const idleMinutes = () => {
    const v = parseInt(localStorage.getItem(IDLE_KEY) ?? '60', 10);
    return Number.isNaN(v) ? 60 : v;
};
function setupIdleSelect() {
    const sel = document.getElementById('idleSelect');
    if (!sel) return;
    const cur = String(idleMinutes());
    if (![...sel.options].some(o => o.value === cur)) sel.add(new Option(`閒置 ${cur} 分鐘登出`, cur));
    sel.value = cur;
    sel.onchange = () => { localStorage.setItem(IDLE_KEY, sel.value); markActive(); showToast('已設定：' + sel.options[sel.selectedIndex].text); };
}

// 最後一次操作的時間：存在瀏覽器裡，所有後台分頁共用，關掉再開、電腦睡眠後也還在
// login.html 登入成功時也會寫這個，名稱要一致
const LAST_ACTIVE_KEY = 'modata_last_active';
let lastSeenAt = 0; // 這個分頁上次處理操作的時間（滑鼠移動很頻繁，不用每次都寫）
function markActive() {
    lastSeenAt = Date.now();
    localStorage.setItem(LAST_ACTIVE_KEY, String(lastSeenAt));
}
// since：另外一個可以當作「最後操作」的時間（開後台時用登入時間）
function isIdleExpired(since = 0) {
    const min = idleMinutes();
    if (!min) return false; // 不自動登出
    const last = Math.max(Number(localStorage.getItem(LAST_ACTIVE_KEY)) || 0, since);
    return last > 0 && Date.now() - last >= min * 60 * 1000;
}

// 有操作：先看是不是早就超過時間（睡眠或分頁休眠後回來），沒有才更新時間
function onActivity() {
    if (Math.abs(Date.now() - lastSeenAt) < 2000) return;
    if (isIdleExpired()) { idleLogout(); return; }
    markActive();
}
function checkIdle() {
    if (isIdleExpired()) idleLogout();
}

async function idleLogout() {
    if (isRedirecting || isIntentionalLogout) return;
    isIntentionalLogout = true;
    clearInterval(idleTimer);
    const hadDraft = app.isDirty && saveDraftNow();
    // local：只登出這個瀏覽器，不影響其他電腦和手機；斷網時也會清掉這裡的登入
    try { await supabase.auth.signOut({ scope: 'local' }); } catch (e) { console.warn('登出時連不到伺服器', e); }
    alert('您已閒置過久，系統已自動登出以保護資料安全。' + (hadDraft ? '\n表單還沒存的內容已留成草稿，重新登入後打開同一筆就能還原。' : ''));
    window.location.href = 'login.html' + location.hash;
}

// 監聽使用者活動
function setupActivityListeners() {
    // keydown、input：打中文（輸入法）和倒退鍵也算操作
    const events = ['mousedown', 'mousemove', 'keydown', 'input', 'wheel', 'scroll', 'touchstart'];
    events.forEach(name => {
        document.addEventListener(name, onActivity, { capture: true, passive: true });
    });
    // 切回這個分頁時馬上檢查，平常每 15 秒檢查一次
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIdle(); });
    window.addEventListener('focus', checkIdle);
    window.addEventListener('pageshow', checkIdle);
    idleTimer = setInterval(checkIdle, 15 * 1000);
}

// 檢查登入狀態
async function checkAuth() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
        window.location.href = 'login.html' + location.hash;
    } else {
        // 離開前就已經閒置過久（例如關掉後台隔天再開）：直接登出，不載入資料
        if (isIdleExpired(Date.parse(session.user.last_sign_in_at) || 0)) return idleLogout();
        markActive();
        document.getElementById('userEmail').innerText = session.user.email;
        initSidebar();
        setupNavExtras();
        setupIdleSelect();

        // 網址有記住頁面（重新整理、重新登入）就回到那一頁，沒有就開儀表板
        if (!restoreFromHash()) loadDashboardData();

        setupAuthListener();
        setupHeartbeat();
        setupActivityListeners(); // 啟動閒置監控
        setTimeout(autoHealthCheck, 1500);
    }
}

// 監聽登入狀態變化
function setupAuthListener() {
    supabase.auth.onAuthStateChange((event, session) => {
        if (isIntentionalLogout) return; // 🚀 自己按登出 / 閒置登出，不跳過期提示
        if (event === 'SIGNED_OUT' || !session) {
            if (isIdleExpired()) return idleLogout(); // 其他分頁先閒置登出了，顯示同樣的說明
            forceRelogin('登入已過期或已在其他地方登出，請重新登入。');
        }
    });
}

// 定期驗證連線 (每 10 分鐘)
function setupHeartbeat() {
    setInterval(async () => {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error || !session) {
            forceRelogin('連線已中斷或登入過期，為了確保資料安全，請重新登入。');
        }
    }, 10 * 60 * 1000);
}

// 儲存前的登入檢查
export async function verifySessionBeforeAction() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
        forceRelogin('登入已失效，請先重新登入後再進行操作，以免資料遺失。');
        return false;
    }
    return true;
}

document.getElementById('logoutBtn').onclick = async () => {
    if (app.isDirty && !confirm('表單還有尚未儲存的變更，確定要登出嗎？')) return;
    await doLogout('index.html');
};

checkAuth();
