// componentsLoader.js

// =========================================================
// 網站統計（GoatCounter，後台：https://modata.goatcounter.com）
// 不用 Cookie、不追蹤個人；本機測試（localhost）不會計入。
// 另外記錄：站內搜尋的關鍵字（停止打字 1.5 秒後記一次）。
// 其他頁面可呼叫 MoStats.event("路徑", "說明") 記錄自訂事件。
// =========================================================
window.MoStats = (function () {
    const sent = new Set();
    function event(path, title) {
        const gc = window.goatcounter;
        if (!gc || typeof gc.count !== "function") return; // 被擋廣告外掛擋掉或還沒載入
        const key = path + "|" + location.pathname;
        if (sent.has(key)) return; // 同一頁同一件事只記一次
        sent.add(key);
        gc.count({ path: path, title: title || "", event: true });
    }

    if (!document.querySelector("script[data-goatcounter]")) {
        const s = document.createElement("script");
        s.async = true;
        s.src = "https://gc.zgo.at/count.js";
        s.dataset.goatcounter = "https://modata.goatcounter.com/count";
        document.head.appendChild(s);
    }

    // 站內搜尋：id 裡有 search 的文字輸入框
    const timers = new WeakMap();
    document.addEventListener("input", function (e) {
        const el = e.target;
        if (!(el instanceof HTMLInputElement) || !/search/i.test(el.id)) return;
        if (el.type !== "text" && el.type !== "search") return;
        clearTimeout(timers.get(el));
        timers.set(el, setTimeout(function () {
            const term = el.value.trim();
            if (!term || term.length > 40) return;
            const isHome = /\/mo_data\/(index\.html)?$/.test(location.pathname);
            const page = isHome ? "首頁" : (document.title.split(/[|｜]/)[0] || "").trim();
            event("搜尋/" + term, "在「" + page + "」搜尋");
        }, 1500));
    }, true);

    return { event: event };
})();

// =========================================================
// MoModal － 全站共用彈窗（以英雄清單的彈窗為基準）
// 頁面只要放這段標記：
//   <div id="modalOverlay"></div>
//   <div id="modalBox"><span class="close-btn">&times;</span><div id="modalContent"></div></div>
// 然後在自己的程式裡呼叫：
//   MoModal.open()   打開（填好 #modalContent 之後呼叫）
//   MoModal.open({ name: "名稱" })  打開，並把網址改成 ?name=名稱（可以直接複製分享；關掉後網址恢復）
//   網址帶 ?name=名稱 進來時，會自動填進快速搜尋並打開那一筆（見 applyNameParam）
//   MoModal.close()  關閉
//   MoModal.isOpen() 目前是否開著
// 網址有 ?name= 或 ?map=（地圖視窗）時，右上角關閉鈕旁會出現「🔗 分享」，按了複製這個彈窗的網址；
// 還有「☆ 收藏」（存進 MoMine），打開時也會記到「最近看過」。
// 關閉鈕、點背景、Esc、鎖住背景捲動、關閉後焦點回到原處，都由這裡統一處理。
// 開／關時會發出 mo:modal-open、mo:modal-close 事件，頁面需要額外收尾時可以監聽。
// 外觀在 css/module/modal.css。
// =========================================================
// 全站提示訊息（取代 alert 視窗）：MoToast.show("文字", "warn" | "error")，幾秒後自動消失
window.MoToast = (function () {
    let wrap = null;
    function show(message, type) {
        if (!wrap || !wrap.isConnected) {
            wrap = document.createElement("div");
            wrap.className = "mo-toast-wrap";
            wrap.setAttribute("role", "status");
            wrap.setAttribute("aria-live", "polite");
            document.body.appendChild(wrap);
        }
        // 同一句還在畫面上就不重複疊
        if ([...wrap.children].some((c) => c.textContent === message && !c.classList.contains("is-leaving"))) return;
        const el = document.createElement("div");
        el.className = "mo-toast" + (type ? " is-" + type : "");
        el.textContent = message;
        wrap.appendChild(el);
        while (wrap.children.length > 3) wrap.firstChild.remove();
        const ms = Math.min(7000, 2500 + message.length * 60);
        setTimeout(() => {
            el.classList.add("is-leaving");
            setTimeout(() => el.remove(), 220);
        }, ms);
    }
    return { show };
})();

// 資料表載入中：頁面打開時還是空的清單表格，先放一列「載入中…」；
// 頁面程式放進資料（或清空表格）時這一列就會自然消失
function initLoadingRows() {
    document.querySelectorAll("table tbody").forEach((tbody) => {
        if (tbody.closest("#modalBox, #nav-container, footer") || tbody.children.length) return;
        const table = tbody.closest("table");
        const cols = table.querySelectorAll("thead tr:last-child > *").length || 1;
        const tr = document.createElement("tr");
        tr.className = "mo-loading-row";
        tr.dataset.kb = "skip";
        tr.innerHTML = `<td colspan="${cols}" class="mo-state is-loading">資料載入中…</td>`;
        tbody.appendChild(tr);
        const mo = new MutationObserver(() => {
            if ([...tbody.children].some((c) => c !== tr)) { tr.remove(); mo.disconnect(); }
            else if (!tr.isConnected) mo.disconnect();
        });
        mo.observe(tbody, { childList: true });
    });
}

// MoMine － 玩家自己的「我的收藏」「最近看過」，只存在這台裝置的瀏覽器（localStorage）
//   一筆：{ url, name, cat（頁面名稱，例如 飾品）, group（hero/card/quest/map/item/other）, img, t }
window.MoMine = (function () {
    const FAV = "mo_favs", RECENT = "mo_recent", MAX_FAV = 500, MAX_RECENT = 20;
    // 裝備卡＝專卡，標籤只寫「裝備卡」；讀取時處理，以前存的也會一起變
    const fixCat = (e) => (e && e.cat ? { ...e, cat: String(e.cat).replace("（專卡）", "") } : e);
    // 垃圾名聲的彈窗裡沒有圖，用名稱補上清單的圖示；讀取時處理，以前存的也會一起有圖
    const fixImg = (e) => (e && !e.img && e.name && /^\/mo_data\/other\/garbage\.html\?/.test(e.url) ? { ...e, img: "/mo_data/pic/garbage/" + encodeURIComponent(e.name) + ".png" } : e);
    const read = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(v) ? v.map(fixCat).map(fixImg) : []; } catch (e) { return []; } };
    const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 空間不足就算了 */ } document.dispatchEvent(new CustomEvent("mo:mine-change")); };
    const GROUPS = [["hero/", "hero", "英雄"], ["card/", "card", "卡片"], ["quest/", "quest", "任務"], ["map/", "map", "地圖・怪物"], ["production/", "item", "裝備・物品"], ["equipment/", "item", "裝備・物品"]];
    const GROUP_LABEL = { hero: "英雄", card: "卡片", quest: "任務", map: "地圖・怪物", item: "裝備・物品", other: "其他" };
    // 目前開著的彈窗（從網址 ?name= 或 ?map= 判斷）
    function current() {
        const params = new URLSearchParams(window.location.search);
        const key = params.get("name") ? "name" : (params.get("map") ? "map" : "");
        if (!key) return null;
        const name = params.get(key).trim();
        const path = window.location.pathname;
        const g = GROUPS.find(([p]) => path.includes("/mo_data/" + p)) || [null, "other"];
        let cat = (document.title || "").split("|")[0].trim();
        if (key === "map") cat = "地圖";
        const imgEl = document.querySelector("#modalContent img[src]:not([src=''])");
        let img = "";
        // 存成 /mo_data/... 的絕對路徑，首頁和收藏頁才讀得到（頁面上常寫 ../pic/...）
        try { if (imgEl && !/no_image/.test(imgEl.getAttribute("src"))) { const u = new URL(imgEl.getAttribute("src"), window.location.href); if (u.origin === window.location.origin) img = u.pathname; } } catch (e) { img = ""; }
        return { url: path + "?" + key + "=" + encodeURIComponent(name), name, cat, group: g[1], img, t: Date.now() };
    }
    const favs = () => read(FAV);
    const recent = () => read(RECENT);
    const isFav = (url) => favs().some((x) => x.url === url);
    function toggleFav(entry) {
        const list = favs();
        const i = list.findIndex((x) => x.url === entry.url);
        if (i >= 0) list.splice(i, 1); else list.unshift(entry);
        write(FAV, list.slice(0, MAX_FAV));
        return i < 0;
    }
    function removeFav(url) { write(FAV, favs().filter((x) => x.url !== url)); }
    function addRecent(entry) {
        const old = recent().find((x) => x.url === entry.url);
        if (old && !entry.img) entry.img = old.img;
        write(RECENT, [entry, ...recent().filter((x) => x.url !== entry.url)].slice(0, MAX_RECENT));
    }
    function clearRecent() { write(RECENT, []); }
    function clearFavs() { write(FAV, []); }
    return { current, favs, recent, isFav, toggleFav, removeFav, addRecent, clearRecent, clearFavs, GROUP_LABEL };
})();

// iPhone Safari 26 起，網址列浮在網頁上，瀏覽器自己就會在網址列上方多留約 15px，
// 所以底部的浮動列（分頁、比較）要再往下一點，才不會中間空一段。其他瀏覽器用 CSS 的預設距離。
(function () {
    const ua = navigator.userAgent;
    const m = /iPhone/.test(ua) && /Safari\//.test(ua) && ua.match(/Version\/(\d+)/);
    if (m && Number(m[1]) >= 26) document.documentElement.style.setProperty("--mo-float-b", "-4px");
})();

window.MoModal = (function () {
    let lastFocus = null;

    const overlayEl = () => document.getElementById("modalOverlay");
    const boxEl = () => document.getElementById("modalBox");

    function isOpen() {
        const box = boxEl();
        return !!box && box.style.display === "block";
    }

    // 關閉鈕原本是 <span>：補上按鈕的無障礙屬性，鍵盤也能操作
    function prepare(box) {
        if (box.dataset.moModalReady) return;
        box.dataset.moModalReady = "1";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        box.setAttribute("tabindex", "-1");
        const btn = box.querySelector(".close-btn");
        if (btn && btn.tagName !== "BUTTON") {
            btn.setAttribute("role", "button");
            btn.setAttribute("tabindex", "0");
            btn.setAttribute("aria-label", "關閉");
        }
        // 右上角工具列：分享＋關閉
        if (btn && !btn.closest(".mo-modal-tools")) {
            const tools = document.createElement("div");
            tools.className = "mo-modal-tools";
            btn.parentNode.insertBefore(tools, btn);
            const share = document.createElement("button");
            share.type = "button";
            share.className = "mo-share-btn";
            share.hidden = true;
            share.title = "複製這個彈窗的連結，貼給別人就能直接打開";
            share.setAttribute("aria-label", "分享（複製連結）");
            share.innerHTML = '<span aria-hidden="true">🔗</span><span class="lbl"> 分享</span>';
            const fav = document.createElement("button");
            fav.type = "button";
            fav.className = "mo-fav-btn";
            fav.hidden = true;
            fav.title = "加到「我的收藏」，之後在首頁或「我的收藏」頁可以直接打開";
            fav.setAttribute("aria-label", "收藏");
            tools.append(fav, share, btn);
            // 標題右邊要留多寬：按鈕有幾顆、有沒有文字都會變，量實際寬度給 modal.css 用
            const fit = () => { if (tools.offsetWidth) box.style.setProperty("--mo-tools-w", tools.offsetWidth + "px"); };
            if (window.ResizeObserver) new ResizeObserver(fit).observe(tools);
        }
    }

    // 有可以分享的網址才顯示「分享」鈕
    const SHARE_KEYS = ["name", "map"];
    function refreshShare() {
        const share = boxEl() && boxEl().querySelector(".mo-share-btn");
        if (!share) return;
        const params = new URLSearchParams(window.location.search);
        share.hidden = !SHARE_KEYS.some((k) => params.get(k));
        const fav = boxEl().querySelector(".mo-fav-btn");
        const entry = !share.hidden && isOpen() && window.MoMine ? MoMine.current() : null;
        if (fav) {
            fav.hidden = !entry;
            if (entry) paintFav(fav, MoMine.isFav(entry.url));
        }
        if (entry) MoMine.addRecent(entry); // 最近看過
    }
    function paintFav(fav, on) {
        fav.classList.toggle("is-on", on);
        fav.setAttribute("aria-pressed", on ? "true" : "false");
        fav.innerHTML = on ? '<span aria-hidden="true">★</span><span class="lbl"> 已收藏</span>' : '<span aria-hidden="true">☆</span><span class="lbl"> 收藏</span>';
    }
    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
        return new Promise((resolve, reject) => {
            const ta = document.createElement("textarea");
            ta.value = text;
            ta.setAttribute("readonly", "");
            ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand("copy");
            ta.remove();
            ok ? resolve() : reject(new Error("copy failed"));
        });
    }
    function shareCurrent(share) {
        const url = window.location.href;
        copyText(url).then(() => {
            if (window.MoToast) MoToast.show("已複製連結，可以直接貼到 DC 或 LINE 分享");
            share.classList.add("is-done");
            share.innerHTML = '<span aria-hidden="true">✓</span><span class="lbl"> 已複製</span>';
            setTimeout(() => { share.classList.remove("is-done"); share.innerHTML = '<span aria-hidden="true">🔗</span><span class="lbl"> 分享</span>'; }, 1800);
        }).catch(() => {
            if (window.MoToast) MoToast.show("瀏覽器不讓複製，請直接複製網址列的網址", "warn");
        });
    }

    // 彈窗網址：開著某一筆時網址是 ?name=名稱，關掉就拿掉
    // 舊的 ?hero= ?card= ?q= ?search= ?hl= 也一起拿掉，分享出去的網址只剩 ?name=
    const URL_OLD_KEYS = ["hero", "card", "q", "search", "hl"];
    function setUrlName(name) {
        try {
            const u = new URL(window.location.href);
            if (name) {
                if (u.searchParams.get("name") === name && !URL_OLD_KEYS.some((k) => u.searchParams.has(k))) return;
                URL_OLD_KEYS.forEach((k) => u.searchParams.delete(k));
                u.searchParams.set("name", name);
            } else {
                if (!u.searchParams.has("name")) return;
                u.searchParams.delete("name");
            }
            history.replaceState(history.state, "", u);
        } catch (e) { /* 忽略 */ }
    }

    function open(opts) {
        const box = boxEl();
        if (!box) return;
        const name = opts && opts.name != null ? String(opts.name).trim() : "";
        setUrlName(name);
        prepare(box);
        if (!isOpen()) lastFocus = document.activeElement;
        const overlay = overlayEl();
        if (overlay) overlay.style.display = "block";
        box.style.display = "block";
        document.documentElement.classList.add("mo-modal-open");
        box.scrollTop = 0;
        // 圖片晚一點才載好時，內容高度會變；再拉回頂端一次
        requestAnimationFrame(() => { box.scrollTop = 0; });
        try { box.focus({ preventScroll: true }); } catch (e) { box.focus(); }
        refreshShare();
        setTimeout(refreshShare, 300); // 地圖視窗的 ?map= 是打開後才寫進網址
        setTimeout(refreshShare, 1200); // 圖片比較晚出來，再補一次縮圖
        document.dispatchEvent(new CustomEvent("mo:modal-open"));
    }

    function close() {
        const box = boxEl();
        if (!box || !isOpen()) return;
        const overlay = overlayEl();
        if (overlay) overlay.style.display = "none";
        box.style.display = "none";
        box.scrollTop = 0;
        box.classList.remove("modal-large-mode"); // 地圖頁的寬版視窗，下次開啟時再由頁面加回
        document.documentElement.classList.remove("mo-modal-open");
        setUrlName("");
        document.dispatchEvent(new CustomEvent("mo:modal-close"));
        if (lastFocus && document.contains(lastFocus) && typeof lastFocus.focus === "function") {
            try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
        }
        lastFocus = null;
    }

    // 用事件委派，頁面晚一點才產生的標記也適用
    document.addEventListener("click", (e) => {
        if (!isOpen()) return;
        const share = e.target.closest("#modalBox .mo-share-btn");
        if (share) { shareCurrent(share); return; }
        const fav = e.target.closest("#modalBox .mo-fav-btn");
        if (fav) {
            const entry = window.MoMine && MoMine.current();
            if (!entry) return;
            const on = MoMine.toggleFav(entry);
            paintFav(fav, on);
            if (window.MoToast) MoToast.show(on ? "已加到「我的收藏」" : "已從「我的收藏」移除");
            return;
        }
        if (e.target.closest("#modalBox .close-btn") || e.target.id === "modalOverlay") close();
    });
    document.addEventListener("keydown", (e) => {
        if (!isOpen()) return;
        if (e.key === "Escape") { close(); return; }
        const btn = e.target.closest && e.target.closest("#modalBox .close-btn");
        if (btn && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); close(); }
    });

    return { open, close, isOpen };
})();

function loadComponent(selector, url) {
    const el = document.querySelector(selector);
    if (!el) return Promise.resolve();

    return fetch(url)
        .then((res) => {
            if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
            return res.text();
        })
        .then((html) => {
            el.innerHTML = html;
        })
        .catch((err) => console.error(`Failed to load ${url}:`, err));
}

document.addEventListener("DOMContentLoaded", function () {
    // --- 主題切換初始化 ---
    applyThemePreference(getThemePreference());

    // 計算 baseURL - 更加魯棒的寫法
    const path = window.location.pathname;
    let baseURL = "";
    
    // 優先檢查是否有 /mo_data/ 路徑標記 (適用於 GitHub Pages 等部署環境)
    if (path.includes("/mo_data/")) {
        baseURL = path.substring(0, path.indexOf("/mo_data/")) + "/mo_data";
    } else {
        // 根據路徑深度自動判斷 (適用於本機開發)
        // 排除掉檔名後計算層級
        const segments = path.split("/").filter(s => s.length > 0);
        // 如果最後一個 segment 看起來像檔案 (有副檔名)，則不計入深度
        if (segments.length > 0 && segments[segments.length - 1].includes('.')) {
            segments.pop();
        }
        
        const depth = segments.length;
        if (depth === 0) {
            baseURL = ".";
        } else {
            baseURL = Array(depth).fill("..").join("/");
        }
    }
    
    // 如果是首頁且沒有子路徑，baseURL 可能是空
    if (!baseURL || baseURL === "/") baseURL = ".";
    

    loadComponent("#nav-container", baseURL + "/components/nav/nav.html").then(() => {
        initNavbarBehavior();
        initThemeSwitcher();
        setActiveNavLink();
        initSiteSearch();
        setListCrumb();
    });

    initListHeader();
    initLoadingRows();
    applySearchQueryParam();
    applyNameParam();
    applyHighlightParam();
    initRowKeyboard();
    initStickyOffset();

    // 連結滑過預覽：只在有滑鼠的裝置載入（手機點連結照常進入頁面）
    if (window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches) {
        import("/mo_data/js/link-preview.js").catch((err) => console.warn("連結預覽載入失敗:", err));
    }

    // 資料更新日期與「回報錯誤」：清單頁標題下方、詳細視窗底部、頁尾
    const dataMeta = import("/mo_data/js/data-meta.js").catch((err) => { console.warn("資料更新日期載入失敗:", err); return null; });

    loadComponent("#footer-container", baseURL + "/components/footer/footer.html")
        .then(() => dataMeta)
        .then((m) => { if (m) m.addFooterReport(); });
    // 有些頁面（遊戲系統）自己的程式會更早載入 data-meta.js，那時頁首還沒產生，這裡補一次
    dataMeta.then((m) => { if (m) m.initListMeta(); });

    // --- 動態提示 (Hint) 初始化 ---
    initDynamicHint();

    const backToTopBtn = document.getElementById("backToTop");
    if (backToTopBtn) {
        window.addEventListener("scroll", () => {
            backToTopBtn.style.display = window.scrollY > 200 ? "block" : "none";
        });

        backToTopBtn.addEventListener("click", () => {
            window.scrollTo({ top: 0, behavior: "smooth" });
        });
    }
});

function initNavbarBehavior() {
    const navbar = document.querySelector("#nav-container nav");
    if (!navbar) return;

    const hamburgerBtn = document.getElementById("hamburger-btn");
    const navMenu = document.getElementById("nav-menu");
    if (!hamburgerBtn || !navMenu) return;

    function updateNavOffset() {
        let height = navbar.offsetHeight;
        if (window.innerWidth <= 768) {
            const mobileHeader = document.querySelector(".nav-mobile-header");
            if (mobileHeader) height = mobileHeader.offsetHeight;
        }
        document.documentElement.style.setProperty("--nav-offset", height + "px");
        document.documentElement.style.setProperty("--nav-height", height + "px");
    }

    function closeDropdowns() {
        navMenu.querySelectorAll(".dropdown.open").forEach((dropdown) => {
            dropdown.classList.remove("open");
            const toggle = dropdown.querySelector(".dropdown-toggle");
            if (toggle) {
                toggle.setAttribute("aria-expanded", "false");
                toggle.blur(); // 強制失焦
            }
        });
    }

    function setMenuState(isOpen) {
        const navContainer = document.getElementById("nav-container");
        navMenu.classList.toggle("active", isOpen);
        navbar.classList.toggle("menu-open", isOpen);
        if (navContainer) navContainer.classList.toggle("menu-open", isOpen);
        
        hamburgerBtn.setAttribute("aria-expanded", String(isOpen));
        
        if (isOpen) {
            document.body.style.overflow = "hidden";
        } else {
            document.body.style.overflow = "";
        }

        if (!isOpen) closeDropdowns();
        window.setTimeout(updateNavOffset, 50);
    }

    navbar.classList.add("visible");
    updateNavOffset();
    
    window.addEventListener("resize", () => {
        updateNavOffset();
        if (window.innerWidth > 768 && navMenu.classList.contains("active")) {
            setMenuState(false);
        }
    });

    hamburgerBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        setMenuState(!navMenu.classList.contains("active"));
        navbar.classList.add("visible");
    });

    navMenu.addEventListener("click", (e) => {
        const toggle = e.target.closest(".dropdown-toggle");
        if (toggle) {
            // 只有當此 dropdown 裡面有子選單 (.dropdown-content) 時才攔截預設行為
            const dropdown = toggle.closest(".dropdown");
            const hasContent = dropdown && dropdown.querySelector(".dropdown-content");

            if (hasContent) {
                e.preventDefault();
                e.stopPropagation();

                const isAlreadyOpen = dropdown.classList.contains("open");
                
                // 關閉其他已開啟的選單
                closeDropdowns();
                
                // 如果原本是關閉的，就打開；如果是開啟的，剛才 closeDropdowns() 已經順利收合了
                if (!isAlreadyOpen) {
                    dropdown.classList.add("open");
                    toggle.setAttribute("aria-expanded", "true");
                }

                window.setTimeout(updateNavOffset, 50);
                return;
            }
        }

        // 點擊一般的子連結 (<a>) 時，關閉手機選單
        if (e.target.tagName === "A") {
            setMenuState(false);
        }
    });

    // 點擊頁面其他空白處時自動收合選單
    document.addEventListener("click", (e) => {
        if (!navMenu.contains(e.target) && !hamburgerBtn.contains(e.target)) {
            closeDropdowns();
            if (navMenu.classList.contains("active")) {
                setMenuState(false);
            }
        }
    });
}

// --- 主題：白天 / 黑夜 / 跟隨系統 ---
// localStorage "theme" 存 "light" | "dark" | "system"（沒存過視為跟隨系統）
const THEME_OPTIONS = [
    { value: "light", icon: "☀️", label: "白天" },
    { value: "dark", icon: "🌙", label: "黑夜" },
    { value: "system", icon: "🖥️", label: "跟隨系統" },
];
const systemLightQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

function getThemePreference() {
    let pref = null;
    try { pref = localStorage.getItem("theme"); } catch (e) { /* 無痕模式等情況 */ }
    return pref === "light" || pref === "dark" ? pref : "system";
}

function resolveTheme(pref) {
    if (pref === "light" || pref === "dark") return pref;
    return systemLightQuery && systemLightQuery.matches ? "light" : "dark";
}

function applyThemePreference(pref) {
    const theme = resolveTheme(pref);
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelectorAll(".theme-icon").forEach((icon) => {
        icon.textContent = theme === "light" ? "☀️" : "🌙";
    });
    document.querySelectorAll(".theme-menu-item").forEach((item) => {
        item.setAttribute("aria-checked", item.dataset.value === pref ? "true" : "false");
    });
}

function initThemeSwitcher() {
    const toggleBtns = document.querySelectorAll(".theme-toggle-btn");
    if (toggleBtns.length === 0) {
        console.error("Theme toggle buttons not found!");
        return;
    }

    // 建立共用的主題選單
    const menu = document.createElement("div");
    menu.className = "theme-menu";
    menu.setAttribute("role", "menu");
    menu.hidden = true;
    menu.innerHTML = THEME_OPTIONS.map((opt) =>
        `<button type="button" class="theme-menu-item" role="menuitemradio" data-value="${opt.value}">` +
        `<span class="theme-menu-icon" aria-hidden="true">${opt.icon}</span>${opt.label}` +
        `<span class="theme-menu-check" aria-hidden="true">✓</span></button>`
    ).join("");
    document.body.appendChild(menu);

    let openBtn = null;
    const closeMenu = () => {
        menu.hidden = true;
        if (openBtn) openBtn.setAttribute("aria-expanded", "false");
        openBtn = null;
    };
    const openMenu = (btn) => {
        const rect = btn.getBoundingClientRect();
        menu.hidden = false;
        const width = menu.offsetWidth;
        menu.style.top = `${rect.bottom + 8}px`;
        menu.style.left = `${Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))}px`;
        btn.setAttribute("aria-expanded", "true");
        openBtn = btn;
    };

    toggleBtns.forEach((btn) => {
        btn.setAttribute("aria-haspopup", "menu");
        btn.setAttribute("aria-expanded", "false");
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (openBtn === btn) closeMenu(); else openMenu(btn);
        });
    });

    menu.addEventListener("click", (e) => {
        const item = e.target.closest(".theme-menu-item");
        if (!item) return;
        const pref = item.dataset.value;
        try { localStorage.setItem("theme", pref); } catch (err) { /* 忽略 */ }
        applyThemePreference(pref);
        closeMenu();
    });

    document.addEventListener("click", (e) => {
        if (!menu.hidden && !menu.contains(e.target)) closeMenu();
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") closeMenu();
    });
    window.addEventListener("scroll", closeMenu, { passive: true });
    window.addEventListener("resize", closeMenu);

    // 跟隨系統時，系統切換深淺色就即時跟著變
    if (systemLightQuery) {
        const onSystemChange = () => {
            if (getThemePreference() === "system") applyThemePreference("system");
        };
        if (systemLightQuery.addEventListener) systemLightQuery.addEventListener("change", onSystemChange);
        else if (systemLightQuery.addListener) systemLightQuery.addListener(onSystemChange);
    }

    applyThemePreference(getThemePreference());
}

/**
 * 動態從 Supabase 載入頁面提示 (Hint)
 */
async function initDynamicHint() {
    // 這一頁的提示資料也給 data-meta.js 用（「參數更新日期」），不用再查一次
    let shareRows;
    window.MoPageHints = new Promise((resolve) => { shareRows = resolve; });
    const SUPABASE_URL = 'https://zyupyyqrqxhqczjcxeva.supabase.co';
    const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp5dXB5eXFycXhocWN6amN4ZXZhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAxMDkzNDQsImV4cCI6MjA5NTY4NTM0NH0._5Jc-Nge1rwTyqRv6cErmpO31zFgx8z8nZxeM576j_0';
    
    let path = window.location.pathname;
    if (path.includes("/mo_data/")) {
        path = path.substring(path.indexOf("/mo_data/") + 8);
    }
    
    if (!path.startsWith("/")) path = "/" + path;
    if (path.endsWith("/")) path += "index.html";
    if (path === "/") path = "/index.html";


    try {
        const response = await fetch(`${SUPABASE_URL}/rest/v1/page_hints?page_path=eq.${encodeURIComponent(path)}&select=*`, {
            headers: {
                'apikey': SUPABASE_KEY,
                'Authorization': `Bearer ${SUPABASE_KEY}`
            }
        });

        if (!response.ok) return;

        const data = await response.json();
        shareRows(data);
        // 「說明」區塊：後台有填說明內容才顯示
        const notes = (data || []).find((h) => h && String(h.notes_text || "").trim());
        if (notes) injectPageNotes(notes);
        // 提示文字空白＝這頁先不顯示（後台預先建好的列）
        const hint = (data || []).find((h) => h && String(h.hint_text || "").trim());
        if (!hint) return;
        // 有些標題是 JS 之後才畫出來的：找不到位置時每 0.3 秒再找一次，最多 5 秒
        const selectors = [hint.target_selector, "#dynamic-hint-target", ".list-header"].filter(Boolean);
        let tries = 0;
        const tryInject = () => {
            const sel = selectors.find((q) => { try { return document.querySelector(q); } catch (e) { return false; } });
            if (sel) { injectHintButton(hint.hint_text, sel); return; }
            if (++tries < 17) setTimeout(tryInject, 300);
        };
        tryInject();
    } catch (err) {
        console.error("Failed to fetch page hint:", err);
    } finally {
        shareRows([]); // 查詢失敗時也要有結果（已經給過資料的話，這行不會有作用）
    }
}

/**
 * 在頁面中加入可收合的「說明」區塊（內容來自後台 頁面提示管理 的「說明內容」）
 * 每一行一點，多行會變成 1. 2. 3. 的清單；也可以直接寫 HTML
 */
function injectPageNotes(row) {
    if (document.getElementById("instructionsContainer")) return; // 頁面本來就有說明區塊
    const text = String(row.notes_text || "").trim();
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const isHtml = /<[a-z][^>]*>/i.test(text);
    let body;
    if (isHtml) body = text;
    else if (lines.length > 1) body = '<ol class="page-notes-list">' + lines.map((l) => {
        const t = l.replace(/^\d+[.、．)]\s*/, "");
        // 「※」開頭的是補充說明，不編號
        return /^※/.test(t) ? '<li class="is-remark">' + t.replace(/^※\s*/, "") + "</li>" : "<li>" + t + "</li>";
    }).join("") + "</ol>";
    else body = '<p class="page-notes-text">' + lines[0] + "</p>";

    const box = document.createElement("div");
    box.id = "instructionsContainer";
    box.className = "accordion page-notes" + (String(row.notes_open || "") === "展開" ? "" : " collapsed");
    box.innerHTML = '<h3 class="accordion-header"></h3><div class="accordion-content"></div>';
    box.querySelector(".accordion-header").textContent = String(row.notes_title || "").trim() || "說明";
    box.querySelector(".accordion-content").innerHTML = body;
    box.querySelector(".accordion-header").addEventListener("click", () => box.classList.toggle("collapsed"));

    // 放的位置：後台指定的元素後面；沒指定就放在 搜尋條件／快速搜尋／頁面標題 後面
    const after = [row.notes_selector, "body > #filterContainer", "body > #searchContainer", "body > #quick-search-label", "body > #world-search-container", "body > .list-header", "body > .quick-links"].filter(Boolean);
    // 搜尋框後面緊接著的篩選條件／清除篩選按鈕都算同一組，說明要放在整組後面
    const isFilterPart = (el) => el && el.nodeType === 1 && (
        el.id === "filterContainer" || el.id === "quick-search-label" || el.id === "searchContainer" ||
        /(^|\s)(filter-actions|filter-container|filter-group|accordion)(\s|$)/.test(el.className || "") && el.id !== "instructionsContainer");
    let tries = 0;
    const place = () => {
        if (box.isConnected) return;
        const q = after.find((x) => { try { return document.querySelector(x); } catch (e) { return false; } });
        if (q) {
            let anchor = document.querySelector(q);
            if (q !== row.notes_selector) {
                while (isFilterPart(anchor.nextElementSibling)) anchor = anchor.nextElementSibling;
            }
            anchor.after(box);
            return;
        }
        if (++tries < 4) { setTimeout(place, 300); return; }
        const nav = document.getElementById("nav-container");
        if (nav) nav.after(box);
    };
    place();
}

/**
 * 在頁面中注入提示按鈕
 */
function injectHintButton(text, customSelector = null) {
    let target = null;
    
    // 1. 優先使用後台設定的選擇器
    if (customSelector) {
        target = document.querySelector(customSelector);
    }
    
    // 2. 如果沒設定選擇器，則尋找 HTML 中手動放置的標記點
    if (!target) {
        target = document.getElementById("dynamic-hint-target");
    }
    
    // 如果都找不到，就不顯示，避免亂跑
    if (!target) return;

    // 避免重複注入
    if (target.querySelector(".dynamic-hint")) return;
    if (target.id !== "dynamic-hint-target" && target.parentNode.querySelector(".dynamic-hint")) return;

    // 建立提示按鈕 HTML
    const hintBtn = document.createElement("button");
    hintBtn.className = "hint-btn dynamic-hint";
    hintBtn.type = "button";
    hintBtn.setAttribute("aria-label", "提示說明");
    
    // 同一頁同一段提示只在第一次來的時候自動打開，之後只顯示「!」，想看再點（提示文字改了會再自動打開一次）
    let autoShow = true;
    try {
        let h = 0;
        for (const c of String(text)) h = (h * 31 + c.codePointAt(0)) >>> 0;
        const seenKey = "mo_hint_seen:" + location.pathname + ":" + h.toString(36);
        if (localStorage.getItem(seenKey)) autoShow = false;
        else localStorage.setItem(seenKey, "1");
    } catch (e) { /* 無痕模式等存不了就照舊自動打開 */ }
    hintBtn.innerHTML = `
        <span class="hint-circle">!</span>
        <div class="hint-tooltip${autoShow ? " show" : ""}" role="tooltip">${text}</div>
    `;

    const tooltip = hintBtn.querySelector(".hint-tooltip");

    // 【重點修改 2】：點擊提示框「文字區域」時不要關閉，停止事件冒泡
    tooltip.addEventListener("click", (e) => {
        e.stopPropagation();
    });

    // 點擊「按鈕 (! 圖示)」時，觸發顯示 / 隱藏切換
    hintBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        
        // 關閉網頁上其他有開啟的提示
        document.querySelectorAll(".hint-tooltip.show").forEach(t => {
            if (t !== tooltip) t.classList.remove("show");
        });
        
        tooltip.classList.toggle("show");
    });

    // 點擊網頁其他空白處時，自動關閉提示框
    document.addEventListener("click", () => {
        if (tooltip) tooltip.classList.remove("show");
    });

    // --- 佈局邏輯 ---
    target.classList.add("hint-target-wrapper");
    target.appendChild(hintBtn);
    
    if (window.getComputedStyle(target).position === "static") {
        target.style.position = "relative";
    }
}

/**
 * 自動比對當前網址路徑，並為導覽列對應的 <a> 標籤加上 .active 類別
 */
function setActiveNavLink() {
    const navMenu = document.getElementById("nav-menu");
    if (!navMenu) return;

    // 取得當前頁面檔名 (例如: "map.html" 或 "index.html")
    let currentPath = window.location.pathname;
    
    // 清理路徑，只留最後的檔名/目錄
    let currentPage = currentPath.split("/").pop();
    if (!currentPage || currentPage === "") {
        currentPage = "index.html"; // 預設首頁
    }

    const navLinks = navMenu.querySelectorAll("a");

    navLinks.forEach((link) => {
        const href = link.getAttribute("href");
        if (!href) return;

        // 取得連結對應的檔名
        const linkPage = href.split("/").pop();

        // 比對檔名是否一致
        if (linkPage === currentPage) {
            link.classList.add("active");

            // 🚀 如果該連結在下拉選單內 (.dropdown)，順便讓父級選單按鈕也高亮！
            const parentDropdown = link.closest(".dropdown");
            if (parentDropdown) {
                const parentToggle = parentDropdown.querySelector(".dropdown-toggle");
                if (parentToggle) {
                    parentToggle.classList.add("active");
                }
            }
        }
    });
}

// --- 全站搜尋 ---
// 導覽列的 🔍 按鈕、按「/」或 Ctrl+K 開啟搜尋視窗；首頁則直接聚焦首頁搜尋框
function openSiteSearch() {
    const homeInput = document.getElementById("home-search-input") || document.getElementById("sp-input");
    if (homeInput) {
        homeInput.focus();
        homeInput.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
    }
    import("/mo_data/js/site-search.js")
        .then((m) => m.openSearchOverlay())
        .catch((err) => console.error("載入搜尋失敗:", err));
}

function initSiteSearch() {
    document.querySelectorAll(".nav-search-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            e.preventDefault();
            // 手機版選單開著時先收起
            const navMenu = document.getElementById("nav-menu");
            if (navMenu && navMenu.classList.contains("active")) {
                const hamburger = document.getElementById("hamburger-btn");
                if (hamburger) hamburger.click();
            }
            openSiteSearch();
        });
    });
}

document.addEventListener("keydown", (e) => {
    const el = e.target;
    const typing = el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        openSiteSearch();
    } else if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        openSiteSearch();
    }
});

// 從搜尋結果點進來時（網址帶 ?hl=文字），找到頁面表格裡那一格：展開所在區塊、捲過去並標亮
// 遊戲系統的內容是之後才載入的，所以找不到時每 300ms 再找一次，最多 10 秒
function applyHighlightParam() {
    const raw = new URLSearchParams(window.location.search).get("hl");
    const target = (raw || "").replace(/\s+/g, "");
    if (!target) return;
    const clean = (el) => el.textContent.replace(/\s+/g, "");
    const findCell = () => {
        const cells = Array.from(document.querySelectorAll("main td, #dynamic-content td, td"))
            .filter((td) => !td.closest("#nav-container, header, footer, .ss-overlay"));
        return cells.find((td) => clean(td) === target)
            || cells.find((td) => clean(td).split(/[、，,]/).includes(target))
            || cells.find((td) => clean(td).includes(target));
    };
    const started = Date.now();
    const tick = () => {
        const cell = findCell();
        if (!cell) {
            if (Date.now() - started < 10000) setTimeout(tick, 300);
            return;
        }
        // 收合的卡片先打開
        const card = cell.closest(".card-ui");
        if (card && !card.classList.contains("open")) card.classList.add("open");
        const row = cell.closest("tr") || cell;
        setTimeout(() => {
            row.scrollIntoView({ block: "center" }); // 不用平滑捲動：有些瀏覽器會被中途打斷而停在原地
            row.classList.add("mo-hl-row");
            cell.classList.add("mo-hl-cell");
            setTimeout(() => row.classList.remove("mo-hl-row"), 4000);
        }, 100);
    };
    tick();
}

// 從搜尋結果點進來時（網址帶 ?q=名稱），自動填進頁面的快速搜尋
// 資料多半是非同步載入，所以載入過程中再補送幾次，使用者自己改了內容就停止
function applySearchQueryParam() {
    const q = new URLSearchParams(window.location.search).get("q");
    if (!q) return;
    const input = document.querySelector("#searchInput, #searchInput1, #world-search-input");
    if (!input) return;
    const fire = () => input.dispatchEvent(new Event("input", { bubbles: true }));
    input.value = q;
    fire();
    [300, 900, 1800, 3500].forEach((ms) => setTimeout(() => {
        if (input.value === q) fire();
    }, ms));
    openSearchMatch(q, input);
}

// 從搜尋點進來：等資料載入、篩選完後，找到名稱完全相同的那一筆，直接打開它的彈窗
// （點的是名稱那一格，事件會一路傳到列或卡片本身的點擊處理）
// 網址帶 ?name=名稱（分享出來的彈窗網址）：跟 ?q= 一樣先填進快速搜尋、找到那一筆打開，
// 關掉彈窗時，如果搜尋框還是自動填的那個名稱，就清掉，清單恢復完整
// （地圖頁用自己的 ?map=；頁面自己會處理 ?name= 的，打開後這裡就不再動作）
function applyNameParam() {
    const params = new URLSearchParams(window.location.search);
    const name = (params.get("name") || "").trim();
    if (!name || params.has("q") || params.has("map")) return;
    if (!document.getElementById("modalBox")) return;
    const input = document.querySelector("#searchInput, #searchInput1, #world-search-input");
    if (input) {
        const fire = () => input.dispatchEvent(new Event("input", { bubbles: true }));
        input.value = name;
        fire();
        [300, 900, 1800, 3500].forEach((ms) => setTimeout(() => {
            if (input.value === name) fire();
        }, ms));
        let opened = false;
        document.addEventListener("mo:modal-open", () => { opened = true; }, { once: true });
        const onClose = () => {
            if (!opened) return;  // 還沒打開過（例如頁面載入中途的其他彈窗）先不動
            document.removeEventListener("mo:modal-close", onClose);
            if (input.value !== name) return;
            input.value = "";
            fire();
        };
        document.addEventListener("mo:modal-close", onClose);
    }
    openSearchMatch(name, input);
}

function openSearchMatch(q, input) {
    if (!document.getElementById("modalBox")) return;
    const target = q.trim();
    const skip = "#nav-container, header, footer, #modalBox, #modalOverlay, .ss-overlay, #searchContainer, #note, .filter-section, .list-header";
    const visible = (el) => el.getClientRects().length > 0;
    const findMatch = () => {
        const roots = document.querySelectorAll("tbody, #heroes-card-container, .card-container, #card-equip-container, [id$='card-container'], [id$='Cards'], [id$='-cards'], main, .main-container");
        for (const root of roots) {
            if (!visible(root) || root.closest(skip)) continue;
            const els = root.querySelectorAll("*");
            for (const el of els) {
                if (el.closest(skip) || !visible(el)) continue;
                if (el.textContent.trim() !== target) continue;
                // 取最內層：子元素也完全相同就交給子元素
                if (Array.from(el.children).some((c) => c.textContent.trim() === target)) continue;
                return el;
            }
        }
        return null;
    };
    const started = Date.now();
    const tick = () => {
        if (input && input.value !== q) return;              // 使用者已經改了搜尋
        if (window.MoModal && MoModal.isOpen()) return;      // 頁面自己已經打開了
        const el = findMatch();
        if (el) {
            el.click();
            // 有些頁面要按同一列的按鈕才會開（例如道具的「配方」），名稱本身點了沒反應就改按按鈕
            setTimeout(() => {
                if (window.MoModal && MoModal.isOpen()) return;
                const row = el.closest("tr, .card-item, .card");
                const btn = row && row.querySelector(".item-recipe-btn, .pt-pop");
                if (btn) btn.click();
            }, 150);
            return;
        }
        if (Date.now() - started < 15000) setTimeout(tick, 300);
    };
    setTimeout(tick, 400);
}

// --- 表格列也能用鍵盤打開 ---
// 有彈窗的頁面：可點的表格列（游標是手指的列或格子）加上 tabindex，
// Tab 移過去、按 Enter 或空白鍵就等於點一下
function rowClickTarget(tr) {
    if (getComputedStyle(tr).cursor === "pointer") return tr;
    return Array.from(tr.cells).find((td) => getComputedStyle(td).cursor === "pointer" && !td.querySelector("a, button")) || null;
}

// 表格表頭固定在畫面上方時，要讓出導覽列的位置（導覽列往下捲會收起、往上捲會出現）
// 把導覽列目前的下緣寫進 --sticky-top，CSS 用它當 top
function initStickyOffset() {
    const root = document.documentElement;
    let queued = false;
    const update = () => {
        queued = false;
        const nav = document.querySelector("#nav-container nav");
        const bottom = nav ? Math.max(0, Math.round(nav.getBoundingClientRect().bottom)) : 0;
        root.style.setProperty("--sticky-top", bottom + "px");
    };
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    // 導覽列收起／出現有 0.35 秒動畫，動畫過程跟結束都再算一次
    document.addEventListener("transitionrun", queue, true);
    document.addEventListener("transitionend", queue, true);
    queue();
}

function initRowKeyboard() {
    if (!document.getElementById("modalBox")) return;
    let queued = false;
    const mark = () => {
        queued = false;
        document.querySelectorAll("tbody tr:not([data-kb])").forEach((tr) => {
            tr.setAttribute("data-kb", "");
            if (tr.hasAttribute("tabindex") || !rowClickTarget(tr)) return;
            tr.tabIndex = 0;
            tr.classList.add("mo-kb-row");
        });
    };
    new MutationObserver(() => {
        if (!queued) { queued = true; setTimeout(mark, 60); }
    }).observe(document.body, { childList: true, subtree: true });
    mark();

    document.addEventListener("keydown", (e) => {
        const tr = e.target;
        if (!tr.classList || !tr.classList.contains("mo-kb-row")) return;
        if (e.key !== "Enter" && e.key !== " ") return;
        const target = rowClickTarget(tr);
        if (!target) return;
        e.preventDefault();
        target.click();
    });
}

// 頁首分類（頁面檔名 → 導覽列分類），讓分類文字一開始就出現、畫面不會往下跳
// 導覽列載入後 setListCrumb() 會再依導覽列確認一次；新增頁面時這裡沒加也沒關係
const LIST_CRUMBS = (function () {
    const groups = {
        "英雄": ["heroes.html", "hero-meal.html", "awakening.html", "awakening_exp.html", "calculation.html"],
        "裝備系統": ["equip-info.html", "processing.html", "equip-slotting.html", "Inlaid-runestones.html", "specialstones.html", "equip-combo.html", "runereset.html", "rune-combo.html", "refine.html"],
        "任務": ["quest.html", "random_quest.html", "quest-star.html", "quest-job.html", "quest-rebirth.html"],
        "卡片": ["card-equip.html", "card-active.html", "card-passive.html", "card-spirit.html"],
        "地圖": ["map.html", "detailed_map.html", "world-drops.html", "monsters.html", "mapdescription.html"],
        "物品資料": ["weapons.html", "equipment.html", "accessories.html", "medicine.html", "items.html", "works.html"],
        "其他": ["ultimate_ability.html", "garbage.html", "exp.html", "beautiful.html", "family_tech.html", "skills.html", "char_growth.html"],
    };
    const map = {};
    Object.entries(groups).forEach(([cat, files]) => files.forEach((f) => { if (!map[f]) map[f] = cat; }));
    return map;
})();

// --- 列表頁頁首：分類／標題／共 N 筆 ---
// 取代頁面上空的 <h1>；沒有空 <h1> 的列表頁就插在快速搜尋前面
function initListHeader() {
    const emptyH1 = Array.from(document.querySelectorAll("body > h1")).find((h) => !h.textContent.trim());
    const anchor = emptyH1 || document.querySelector("#searchContainer, #quick-search-label");
    if (!anchor) return;

    const header = document.createElement("header");
    header.className = "list-header";
    header.innerHTML = '<div><p class="list-crumb"></p><h1 class="list-title"></h1></div><p class="list-count" aria-live="polite" hidden></p>';
    header.querySelector(".list-title").textContent = document.title.split(/[|｜]/)[0].trim();
    header.querySelector(".list-crumb").textContent = LIST_CRUMBS[window.location.pathname.split("/").pop()] || "";

    if (emptyH1) {
        emptyH1.replaceWith(header);
    } else {
        const prev = anchor.previousElementSibling;
        if (prev && prev.tagName === "BR") prev.remove();
        anchor.before(header);
    }
    // 說明類頁面（<h1 data-no-count>）只顯示標題，不數筆數
    if (!(emptyH1 && emptyH1.hasAttribute("data-no-count"))) {
        startListCounter(header.querySelector(".list-count"));
    }
}

// 分類名稱取自導覽列：找到指向這一頁的連結，往上找所屬選單
function setListCrumb() {
    const crumb = document.querySelector(".list-header .list-crumb");
    if (!crumb) return;
    const file = window.location.pathname.split("/").pop();
    const link = Array.from(document.querySelectorAll("#nav-menu .dropdown-content a"))
        .find((a) => a.getAttribute("href").split("/").pop() === file);
    const toggle = link && link.closest(".dropdown") && link.closest(".dropdown").querySelector(".dropdown-toggle");
    if (toggle) crumb.textContent = toggle.textContent.replace("▾", "").trim();
}

// 筆數：有分頁的頁面由 pagination.js 送事件；其他頁面直接數表格列或卡片
function startListCounter(el) {
    const ROW_SELECTORS = ["#quest-table tbody tr", "#heroes-table tbody tr", "#card-equip-table tbody tr", "#monsterTable tbody tr", "#comboList .combo-card"];
    const CARD_CONTAINERS = ["#starContainer", "#awakening-container", "#hero-card-container", "#card-equip-container"];
    const isMessage = (node) =>
        node.children.length <= 1 && /找不到|無法|載入|沒有|查無/.test(node.textContent || "");
    const visible = (node) => node.style.display !== "none" && !node.hidden;

    let total = 0;
    let paginated = false;

    const show = (shown) => {
        if (!shown && !total) { el.hidden = true; return; }
        total = Math.max(total, shown);
        const searchBox = document.querySelector("#searchInput, #searchInput1");
        const searching = searchBox && searchBox.value.trim();
        if (shown !== total) {
            el.innerHTML = `符合 <strong>${shown.toLocaleString()}</strong> 筆 / 共 ${total.toLocaleString()} 筆`;
        } else if (searching) {
            // 從搜尋結果帶 ?q= 進來時，一開始就是篩選後的結果，還不知道總數
            el.innerHTML = `符合 <strong>${shown.toLocaleString()}</strong> 筆`;
        } else {
            el.innerHTML = `共 <strong>${total.toLocaleString()}</strong> 筆`;
        }
        el.hidden = false;
    };

    const countDom = () => {
        for (const sel of ROW_SELECTORS) {
            // 手機版只畫卡片，隱藏的表格會一直留著「資料載入中」那一列，不能算
            const rows = Array.from(document.querySelectorAll(sel)).filter((r) => !r.classList.contains("mo-loading-row") && !(isMessage(r) && /載入中/.test(r.textContent)));
            if (rows.length) return rows.filter((r) => visible(r) && !isMessage(r)).length;
        }
        for (const sel of CARD_CONTAINERS) {
            let box = document.querySelector(sel);
            // 卡片外面若只包了一層容器，往內一層數（只剩一張卡片時，不要數到卡片裡面去）
            while (box && box.children.length === 1 && !box.firstElementChild.matches(".card-item, .hero-summary-card") && box.firstElementChild.children.length > 1 && !isMessage(box.firstElementChild)) {
                box = box.firstElementChild;
            }
            if (box && box.children.length) {
                return Array.from(box.children).filter((c) => visible(c) && !isMessage(c)).length;
            }
        }
        return 0;
    };

    document.addEventListener("mo:list-count", (e) => {
        paginated = true;
        show(e.detail.shown);
    });

    let timer = null;
    const observer = new MutationObserver(() => {
        if (paginated) { observer.disconnect(); return; }
        clearTimeout(timer);
        timer = setTimeout(() => { if (!paginated) show(countDom()); }, 120);
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "hidden"] });
}

/**
 * 篩選區：手機一開始先收起來，一進頁面就看得到資料；
 * 標題顯示「已選 N」，收起來也知道目前有沒有套用條件。
 */
document.addEventListener("DOMContentLoaded", () => {
    const box = document.getElementById("filterContainer");
    const header = box && box.querySelector(".accordion-header");
    if (!header) return;
    if (window.matchMedia("(max-width: 768px)").matches) box.classList.add("collapsed");

    const picked = document.createElement("span");
    picked.className = "filter-picked";
    picked.hidden = true;
    header.appendChild(picked);
    const update = () => {
        const n = box.querySelectorAll(".filter-btn.active").length;
        const text = n ? `已選 ${n}` : "";
        if (picked.textContent !== text) picked.textContent = text;
        picked.hidden = !n;
    };
    // 各頁的按鈕有些是之後才產生、清除鈕也可能在外面，直接看 class 變化最可靠
    const content = box.querySelector(".accordion-content");
    if (content) new MutationObserver(update).observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    update();
});
