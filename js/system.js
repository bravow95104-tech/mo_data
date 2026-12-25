// /mo_data/js/system.js
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { addContentReport } from '/mo_data/js/data-meta.js'

// 初始化你的 supabase 客戶端
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

document.addEventListener("DOMContentLoaded", async () => {
    const sidebar = document.getElementById('system-sidebar');
    const sidebarTitle = sidebar.querySelector('h2');
    const menuContainer = document.getElementById('system-menu');
    const contentDisplay = document.getElementById('dynamic-content');
    
    // 取得搜尋輸入框與清除按鈕節點
    const searchInput = document.getElementById('system-search-input');
    const clearBtn = document.getElementById('search-clear-btn');

    // 手機版：點擊標題切換展開/收合
    sidebarTitle.addEventListener('click', () => {
        if (window.innerWidth <= 768) {
            sidebar.classList.toggle('open');
        }
    });

    // 檔名 → 資料庫裡的文章內容（content 有填才放進來）
    const systemContents = {};

    // === 請在 system.js 中找到這段並修改 ===
function loadSystemPage(fileName, titleText) {
    if (window.innerWidth <= 768 && titleText) {
        sidebarTitle.innerHTML = `系統：${titleText}`;
    } else {
        sidebarTitle.innerHTML = "遊戲系統";
    }

    // 取得當前 system.html 所在的絕對目錄路徑，與 fileName 結合
    const currentDir = window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/') + 1);
    const fullFetchPath = currentDir + '備援/' + fileName;

    // 🌟 修正：因為 system.html 本身就在 sys 資料夾裡了，
    // 這裡直接 fetch 子網頁的檔案名稱 (fileName) 即可，不需要再加前綴！
    // 後台編輯的文章（game_systems.content）優先；內容空白的才讀 sys/備援/ 裡的舊檔
    const loader = systemContents[fileName]
        ? Promise.resolve(systemContents[fileName])
        : fetch(`備援/${encodeURIComponent(fileName)}`).then(response => {
            if (!response.ok) throw new Error('找不到內容檔案');
            return response.text();
        });
    loader
        .then(html => {
            contentDisplay.innerHTML = html;
            // 內容最上方放「回報這個系統的錯誤」，帶入系統名稱和目前網址
            if (titleText) addContentReport(contentDisplay, titleText);
            // 圖片檔還沒放上去時，整張圖（含圖說）先藏起來，不顯示破圖
            contentDisplay.querySelectorAll('img').forEach(img => {
                const hide = () => { (img.closest('figure') || img).style.display = 'none'; };
                if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) hide();
                else img.addEventListener('error', hide, { once: true });
            });
            if (window.innerWidth <= 768) {
                window.scrollTo({ top: sidebar.offsetTop, behavior: 'smooth' });
            }
        })
        .catch(error => {
            contentDisplay.innerHTML = `<div class="search-tip" style="color:#dc2626;line-height:1.8;">
                <h3 style="margin:0 0 6px;">這篇文章暫時讀不到</h3>
                <p style="margin:0;">網站可能剛更新，你的瀏覽器還留著舊版。請強制重新整理一次：</p>
                <ul style="margin:4px 0 8px;padding-left:20px;">
                    <li>電腦：按 <b>Ctrl + F5</b>（Mac 按 <b>Cmd + Shift + R</b>）</li>
                    <li>手機：關掉分頁重新開啟，或到瀏覽器設定清除這個網站的快取</li>
                </ul>
                <p style="margin:0;font-size:.85em;opacity:.75;">還是不行的話，請回報給我們。（${fullFetchPath}：${error.message}）</p>
            </div>`;
        });
}

    // ==========================================
    // 🛠️ 修正：過濾選單項目的重用函式（同時比對名稱與隱藏別名）
    // ==========================================
    // 側欄分組（game_systems.category）；沒填分類的放「其他」
    const CATEGORY_ORDER = ['近期改版', '英雄養成', '卡片強化', '便利與資源', '家族與社交'];
    const NEW_DAYS = 90; // 網站新增幾天內顯示 NEW

    function setGroupOpen(groupName, open) {
        const header = menuContainer.querySelector(`li.sys-group[data-group="${CSS.escape(groupName)}"]`);
        if (!header) return;
        header.classList.toggle('collapsed', !open);
        header.setAttribute('aria-expanded', open ? 'true' : 'false');
        menuContainer.querySelectorAll(`li.sys-item[data-group="${CSS.escape(groupName)}"]`).forEach(li => {
            li.classList.toggle('group-hidden', !open);
        });
    }

    // 過濾選單（比對名稱與隱藏別名）；有關鍵字時展開有符合項目的組
    function filterMenuItems(keyword) {
        const groupHits = {};
        menuContainer.querySelectorAll('li.sys-item').forEach(li => {
            const text = li.innerText.toLowerCase();
            const aliases = (li.getAttribute('data-aliases') || '').toLowerCase();
            const hit = !keyword || text.includes(keyword) || aliases.includes(keyword);
            li.classList.toggle('search-hidden', !hit);
            const g = li.getAttribute('data-group');
            groupHits[g] = (groupHits[g] || 0) + (hit ? 1 : 0);
        });
        menuContainer.querySelectorAll('li.sys-group').forEach(h => {
            const g = h.getAttribute('data-group');
            h.style.display = groupHits[g] ? '' : 'none';
            if (keyword) {
                setGroupOpen(g, true);
            } else {
                // 清空搜尋：只展開目前所在的組
                const active = menuContainer.querySelector('li.sys-item.active');
                setGroupOpen(g, !!active && active.getAttribute('data-group') === g);
            }
        });
    }

    try {
        // 從 Supabase 撈取已啟用的系統清單
        let { data: gameSystems, error } = await supabase
            .from('game_systems')
            .select('*')
            .eq('is_active', true)
            .order('sort_id', { ascending: false });

        if (error) throw error;
        
        (gameSystems || []).forEach(item => {
            if (item.content && item.content.trim()) systemContents[item.file_name] = item.content;
        });

        if (!gameSystems || gameSystems.length === 0) {
            menuContainer.innerHTML = '<li>目前沒有可用的系統介紹</li>';
            return;
        }

        menuContainer.innerHTML = '';

        // 🌟 修正點 1：先獲取網址參數，以便在渲染清單時就知道哪一個該亮起 active
        const urlParams = new URLSearchParams(window.location.search);
        const targetSysFile = urlParams.get('sys'); 
        // 檢查撈出的清單有沒有符合這個網址參數的項目
        // 也接受 ?title=系統名稱（特殊標記 ^&七寶琉璃塔|系統&^ 用名稱連過來），名稱前後空白不計
        const targetTitle = (urlParams.get('title') || '').trim();
        const matchedSystem = gameSystems.find(item => item.file_name === targetSysFile)
            || (targetTitle ? gameSystems.find(item => String(item.title || '').trim() === targetTitle) : null);
        if (matchedSystem && !targetSysFile) {
            // 網址換成一般的 ?sys=，分享和回報錯誤帶的都是同一種網址
            const url = new URL(window.location.href);
            url.searchParams.delete('title');
            url.searchParams.set('sys', matchedSystem.file_name);
            history.replaceState(history.state, '', url);
        }

        // 依分類分組，組內維持 sort_id 排序
        const groups = new Map();
        gameSystems.forEach(item => {
            const g = (item.category || '').trim() || '其他';
            if (!groups.has(g)) groups.set(g, []);
            groups.get(g).push(item);
        });
        const groupNames = [...groups.keys()].sort((a, b) => {
            const ia = CATEGORY_ORDER.indexOf(a), ib = CATEGORY_ORDER.indexOf(b);
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        });
        // 預設（沒帶 ?sys=）開第一組的第一篇
        const defaultSystem = matchedSystem || groups.get(groupNames[0])[0];
        const now = Date.now();

        groupNames.forEach(groupName => {
            const header = document.createElement('li');
            header.className = 'sys-group';
            header.setAttribute('data-group', groupName);
            header.setAttribute('role', 'button');
            header.innerHTML = `<span>${groupName}</span><span class="sys-group-count">${groups.get(groupName).length}</span>`;
            header.addEventListener('click', () => {
                setGroupOpen(groupName, header.classList.contains('collapsed'));
            });
            menuContainer.appendChild(header);

            groups.get(groupName).forEach(item => {
            const li = document.createElement('li');
            li.className = 'sys-item';
            li.setAttribute('data-file', item.file_name);
            li.setAttribute('data-group', groupName);
            li.setAttribute('data-aliases', item.aliases || '');
            li.innerText = item.title;
            if (item.created_at && now - new Date(item.created_at).getTime() < NEW_DAYS * 86400000) {
                const tag = document.createElement('span');
                tag.className = 'sys-new';
                tag.textContent = 'NEW';
                li.appendChild(tag);
            }

            if (item.file_name === defaultSystem.file_name) li.classList.add('active');

            li.addEventListener('click', () => {
                menuContainer.querySelectorAll('li.sys-item').forEach(i => i.classList.remove('active'));
                li.classList.add('active');

                loadSystemPage(item.file_name, item.title);
                document.title = `${item.title}｜天外 Online 天外資料網`;

                // 網址跟著換成 ?sys=檔名，複製網址分享就會開到同一篇
                const url = new URL(window.location.href);
                if (url.searchParams.get('sys') !== item.file_name) {
                    url.searchParams.set('sys', item.file_name);
                    history.pushState({ sys: item.file_name }, '', url);
                }

                if (window.innerWidth <= 768) {
                    sidebar.classList.remove('open');
                }
            });

            menuContainer.appendChild(li);
            });
        });

        // 一開始只展開目前這篇所在的組
        groupNames.forEach(g => setGroupOpen(g, g === ((defaultSystem.category || '').trim() || '其他')));
        const activeLi = menuContainer.querySelector('li.sys-item.active');
        // 只捲側欄本身，不要帶動整頁捲動
        if (activeLi) menuContainer.scrollTop = Math.max(0, activeLi.offsetTop - menuContainer.offsetTop - 60);

        // 🌟 修正點 3：移除重複的 loadSystemPage，統一由這段邏輯決定初始載入哪一頁
        loadSystemPage(defaultSystem.file_name, defaultSystem.title);
        if (matchedSystem) document.title = `${matchedSystem.title}｜天外 Online 天外資料網`;

        // 瀏覽器「上一頁／下一頁」時切回對應的系統
        window.addEventListener('popstate', () => {
            const file = new URLSearchParams(window.location.search).get('sys');
            const target = gameSystems.find(item => item.file_name === file) || defaultSystem;
            menuContainer.querySelectorAll('li.sys-item').forEach(li => {
                li.classList.toggle('active', li.getAttribute('data-file') === target.file_name);
            });
            setGroupOpen((target.category || '').trim() || '其他', true);
            loadSystemPage(target.file_name, target.title);
            document.title = `${target.title}｜天外 Online 天外資料網`;
        });

        // ==========================================
        // 🌟 新增：包含清除按鈕的即時搜尋過濾邏輯
        // ==========================================
        if (searchInput && clearBtn) {
            // 監聽輸入框變化
            searchInput.addEventListener('input', (e) => {
                const keyword = e.target.value.toLowerCase().trim();
                
                // 如果有輸入文字就顯示 X，沒有就隱藏
                if (keyword.length > 0) {
                    clearBtn.style.display = 'block';
                } else {
                    clearBtn.style.display = 'none';
                }

                // 執行過濾
                filterMenuItems(keyword);
            });

            // 監聽 X 按鈕點擊事件
            clearBtn.addEventListener('click', () => {
                searchInput.value = '';        // 清空輸入框文字
                clearBtn.style.display = 'none'; // 隱藏 X 按鈕
                filterMenuItems('');           // 恢復還原所有選單項目
                searchInput.focus();           // 讓游標自動點回輸入框
            });
        }

    } catch (err) {
        console.error('資料載入失敗:', err);
        menuContainer.innerHTML = `<li style="color: red;">選單載入錯誤</li>`;
    }
});