// pagination.js
export class Pagination {
  /**
   * @param {Object} options
   * @param {number} options.pageSize - 每頁顯示筆數 (預設 20)
   * @param {string} options.containerId - 放置分頁按鈕 HTML 的 DOM ID
   * @param {Function} options.onPageChange - 頁碼改變時的回呼函式，傳入 (pagedData, currentPage)
   */
  constructor({ pageSize = 20, containerId = 'pagination-container', onPageChange }) {
    this.pageSize = pageSize;
    this.containerId = containerId;
    this.onPageChange = onPageChange;
    this.currentPage = 1;
    this.data = [];
  }

  // 設定並更新資料來源
  setData(data) {
    this.data = data || [];
    // 通知頁首更新「共 N 筆」（componentsLoader.js 監聽）
    document.dispatchEvent(new CustomEvent('mo:list-count', { detail: { shown: this.data.length } }));
    this.currentPage = 1; // 重新搜尋或篩選時重置回第 1 頁
    this.render();
  }

  // 取得總頁數
  getTotalPages() {
    return Math.max(1, Math.ceil(this.data.length / this.pageSize));
  }

  // 切換頁碼
  goToPage(page) {
    const totalPages = this.getTotalPages();
    if (page < 1 || page > totalPages) return;
    this.currentPage = page;
    this.render();
    scrollToListTop(document.getElementById(this.containerId));
  }

  // 渲染分頁 UI 控制項並觸發更新視圖
  render() {
    const totalPages = this.getTotalPages();
    const startIndex = (this.currentPage - 1) * this.pageSize;
    const pagedData = this.data.slice(startIndex, startIndex + this.pageSize);

    // 觸發外部的繪製表格/卡片邏輯
    if (typeof this.onPageChange === 'function') {
      this.onPageChange(pagedData, this.currentPage);
    }

    // 繪製分頁按鈕 UI
    const container = document.getElementById(this.containerId);
    if (!container) return;

    renderPager(container, {
      page: this.currentPage,
      totalPages: this.data.length ? totalPages : 0,
      count: this.data.length,
      onGo: (page) => this.goToPage(page),
    });
  }
}

/**
 * 畫出浮動分頁列（樣式在 css/module/pagination.css）：捲動時浮在畫面下方，捲到清單底就停在清單後面。
 * 只有一頁時不顯示。更新日誌（changelog.html）也用這個。
 */
export function renderPager(container, { page, totalPages, count, onGo }) {
  container.classList.add('mo-pager');
  if (totalPages <= 1) {
    container.innerHTML = '';
    return;
  }
  // 箭頭用 SVG 畫，各手機看起來才會一樣（文字符號有的會變成表情圖）
  const icon = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const btn = (target, label, d, disabled) =>
    `<button type="button" class="page-btn" data-page="${target}" aria-label="${label}" title="${label}" ${disabled ? 'disabled' : ''}>${icon(d)}</button>`;
  const first = page === 1;
  const last = page === totalPages;

  container.innerHTML = `<div class="pagination" role="navigation" aria-label="分頁">
    ${btn(1, '第一頁', 'M12 6l-6 6 6 6M18 6l-6 6 6 6', first)}
    ${btn(page - 1, '上一頁', 'M15 6l-6 6 6 6', first)}
    <label class="page-info">第 <input class="page-input" type="text" inputmode="numeric" autocomplete="off" value="${page}" aria-label="輸入頁碼跳頁，共 ${totalPages} 頁" title="輸入頁碼按 Enter 跳頁"> / ${totalPages} 頁</label>
    ${count ? `<span class="page-count">共 ${count.toLocaleString()} 筆</span>` : ''}
    ${btn(page + 1, '下一頁', 'M9 6l6 6-6 6', last)}
    ${btn(totalPages, '最後一頁', 'M6 6l6 6-6 6M12 6l6 6-6 6', last)}
  </div>`;
  container.querySelectorAll('.page-btn').forEach((b) => {
    b.addEventListener('click', () => onGo(Number(b.dataset.page)));
  });

  // 頁碼可以直接輸入：超過範圍就到最後一頁，亂打就改回目前頁
  const input = container.querySelector('.page-input');
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  input.addEventListener('change', () => {
    const n = parseInt(input.value.normalize('NFKC'), 10); // 全形數字也可以
    const target = Number.isNaN(n) ? page : Math.min(totalPages, Math.max(1, n));
    if (target === page) input.value = page;
    else onGo(target);
  });
}

/** 換頁後回到清單第一筆（不是整頁最上面，才不用再捲過篩選區） */
export function scrollToListTop(container) {
  let list = container && container.previousElementSibling;
  // 電腦版表格和手機版卡片是兩個容器，找正在顯示的那個
  while (list && !list.offsetHeight) list = list.previousElementSibling;
  if (!list) return;
  const top = list.getBoundingClientRect().top + window.scrollY - 80; // 80：導覽列高度＋一點空隙
  if (window.scrollY > top) window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}
