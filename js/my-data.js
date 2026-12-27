// my-data.js
// 「我的收藏」「最近看過」的畫面：首頁的「你的資料」區塊（#myData）和 我的收藏 頁（#favPage）。
// 資料由 componentsLoader.js 的 MoMine 管理（只存在這台裝置的瀏覽器）。
(function () {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = { hero: '🧑', card: '🃏', quest: '📜', map: '🗺️', item: '🎒', other: '📄' };
  const TAGS = ['hero', 'card', 'item', 'quest', 'map'];
  const safeUrl = (u) => (/^\/mo_data\//.test(String(u)) ? u : '#');
  const thumb = (e, cls) => e.img
    ? `<img class="${cls}" src="${esc(e.img)}" data-group="${esc(e.group || 'other')}" alt="" loading="lazy">`
    : `<span class="${cls} mine-ic" aria-hidden="true">${ICON[e.group] || ICON.other}</span>`;

  // ---------- 首頁：你的資料 ----------
  function renderHome() {
    const box = document.getElementById('myData');
    if (!box || !window.MoMine) return;
    const favs = MoMine.favs();
    const recent = MoMine.recent();
    if (!favs.length && !recent.length) { box.hidden = true; return; }
    box.hidden = false;
    let tab = box.dataset.tab || (recent.length ? 'recent' : 'fav');
    if (tab === 'recent' && !recent.length) tab = 'fav';
    if (tab === 'fav' && !favs.length && recent.length) tab = 'recent';
    box.dataset.tab = tab;
    const list = tab === 'fav' ? favs : recent;
    box.innerHTML = `
      <div class="home-section-head">
        <h2 id="mine-heading">你的資料</h2>
        <div class="news-tabs mine-tabs" role="tablist">
          <button type="button" class="news-tab${tab === 'recent' ? ' is-active' : ''}" role="tab" aria-selected="${tab === 'recent'}" data-tab="recent">🕘 最近看過</button>
          <button type="button" class="news-tab${tab === 'fav' ? ' is-active' : ''}" role="tab" aria-selected="${tab === 'fav'}" data-tab="fav">★ 我的收藏${favs.length ? ' ' + favs.length : ''}</button>
        </div>
      </div>
      ${list.length ? `<div class="mine-chips">${list.slice(0, 20).map((e) => `
        <a class="mine-chip" href="${esc(safeUrl(e.url))}">${thumb(e, 'mine-chip-img')}<span class="mine-chip-name">${esc(e.name)}</span>${e.cat ? `<span class="news-tag mine-tag${TAGS.includes(e.group) ? ' recent-tag-' + e.group : ''}">${esc(e.cat)}</span>` : ''}</a>`).join('')}</div>`
        : `<p class="mine-empty">${tab === 'fav' ? '還沒有收藏。打開任何資料的彈窗，按右上角「☆ 收藏」就會出現在這裡。' : '還沒有看過的資料。'}</p>`}
      <div class="mine-foot">
        <span>只存在這台裝置的瀏覽器，不用登入</span>
        ${tab === 'fav' ? '<a href="/mo_data/favorites.html">看全部收藏 →</a>' : (recent.length ? '<button type="button" class="mine-clear">清除紀錄</button>' : '')}
      </div>`;
  }

  // ---------- 我的收藏 頁 ----------
  // 武器／防具／飾品 可以加入「裝備比較」：從收藏的網址看是哪一種，其他類別回傳 null
  // 按鈕按下去的動作、已加入的樣子、下方比較清單，都由 compare-service.js 處理
  function compareItem(e) {
    const m = /^\/mo_data\/production\/(weapons|equipment|accessories)\.html\?name=/.exec(String(e.url));
    return m && e.name ? { type: m[1], name: e.name } : null;
  }
  function compareBtn(e) {
    const c = compareItem(e);
    return c ? `<button type="button" class="compare-toggle" data-compare-type="${c.type}" data-compare-name="${esc(c.name)}">+ 比較</button>` : '';
  }

  let favGroup = 'all';
  function renderFavPage() {
    const box = document.getElementById('favPage');
    if (!box || !window.MoMine) return;
    const favs = MoMine.favs();
    const kwEl = document.getElementById('favSearch');
    const kw = (kwEl ? kwEl.value : '').trim().toLowerCase();
    const groups = Object.keys(MoMine.GROUP_LABEL).filter((g) => favs.some((e) => (e.group || 'other') === g));
    if (favGroup !== 'all' && !groups.includes(favGroup)) favGroup = 'all';
    const count = document.getElementById('favCount');
    if (count) count.textContent = favs.length ? `${favs.length} 筆` : '';
    const tabs = document.getElementById('favTabs');
    if (tabs) {
      tabs.innerHTML = favs.length ? [['all', '全部'], ...groups.map((g) => [g, MoMine.GROUP_LABEL[g]])]
        .map(([g, l]) => `<button type="button" class="news-tab${favGroup === g ? ' is-active' : ''}" data-group="${g}">${esc(l)}</button>`).join('') : '';
    }
    const shown = favs.filter((e) => (favGroup === 'all' || (e.group || 'other') === favGroup)
      && (!kw || [e.name, e.cat].join(' ').toLowerCase().includes(kw)));
    if (!favs.length) {
      box.innerHTML = '<div class="fav-empty"><p>還沒有收藏。</p><p>打開任何資料的彈窗（英雄、卡片、裝備、任務、地圖、怪物…），按右上角「☆ 收藏」就會加到這裡。</p></div>';
      return;
    }
    if (!shown.length) { box.innerHTML = '<p class="fav-empty">找不到符合的收藏。</p>'; return; }
    const byGroup = Object.keys(MoMine.GROUP_LABEL).map((g) => [g, shown.filter((e) => (e.group || 'other') === g)]).filter(([, l]) => l.length);
    box.innerHTML = byGroup.map(([g, list]) => `
      <section class="fav-group">
        <h2>${esc(MoMine.GROUP_LABEL[g])} <small>${list.length}</small></h2>
        <div class="fav-grid">${list.map((e) => `
          <div class="fav-card">
            <a class="fav-link" href="${esc(safeUrl(e.url))}">${thumb(e, 'fav-img')}<span class="fav-text"><b>${esc(e.name)}</b><span>${esc(e.cat || '')}</span></span></a>
            ${compareBtn(e)}
            <button type="button" class="fav-x" data-url="${esc(e.url)}" title="從收藏移除" aria-label="從收藏移除 ${esc(e.name)}">×</button>
          </div>`).join('')}</div>
      </section>`).join('');
  }

  function renderAll() { renderHome(); renderFavPage(); }

  document.addEventListener('click', (ev) => {
    const t = ev.target;
    const tab = t.closest('#myData .mine-tabs [data-tab]');
    if (tab) { document.getElementById('myData').dataset.tab = tab.dataset.tab; renderHome(); return; }
    if (t.closest('#myData .mine-clear')) { MoMine.clearRecent(); return; }
    const g = t.closest('#favTabs [data-group]');
    if (g) { favGroup = g.dataset.group; renderFavPage(); return; }
    const x = t.closest('#favPage .fav-x');
    if (x) { MoMine.removeFav(x.dataset.url); if (window.MoToast) MoToast.show('已從收藏移除'); return; }
    if (t.closest('#favClearAll')) {
      if (MoMine.favs().length && window.confirm('確定要清除全部收藏嗎？清除後不能復原。')) MoMine.clearFavs();
    }
  });
  document.addEventListener('input', (ev) => { if (ev.target.id === 'favSearch') renderFavPage(); });
  // 圖片缺檔時換回預設圖示，不要出現破圖
  document.addEventListener('error', (ev) => {
    const im = ev.target;
    if (!im.matches || !im.matches('img.mine-chip-img, img.fav-img')) return;
    const s = document.createElement('span');
    s.className = im.className + ' mine-ic';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = ICON[im.dataset.group] || ICON.other;
    im.replaceWith(s);
  }, true);
  document.addEventListener('mo:mine-change', renderAll);
  // 別的分頁改了收藏，這裡也跟著更新
  window.addEventListener('storage', (ev) => { if (ev.key === 'mo_favs' || ev.key === 'mo_recent') renderAll(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderAll); else renderAll();
})();
