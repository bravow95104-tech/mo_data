// monsters.js － 怪物圖鑑
// 資料來源：Supabase monsters（怪物）、monster_spawns（地圖出沒）
// 屬性欄先不顯示（公開資訊太少），資料庫欄位保留
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'
import { Pagination } from '/mo_data/js/pagination.js'

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const lvText = (a, b) => (a == null ? '' : a === b || b == null ? `${a}` : `${a}-${b}`)
const mapUrl = (name) => `/mo_data/map/detailed_map.html?map=${encodeURIComponent(name)}`

// === 掉落物連結 ===
// 用全站搜尋同一份名稱索引（site-search.js，同一分頁期間快取在 sessionStorage），名稱完全相同才連
// 世界掉寶只是「在哪掉」，不是物品本身的頁面，所以不拿來連；查不到頁面的維持純文字
let dropLinkPromise = null
function loadDropLinks() {
  if (!dropLinkPromise) {
    dropLinkPromise = import('/mo_data/js/site-search.js')
      .then((m) => m.loadDataIndex())
      .then((index) => {
        const links = new Map()
        index
          .filter((e) => e.kind !== 'page' && e.group !== '世界掉寶' && e.group !== '怪物')
          .sort((a, b) => (a.kind === 'data' ? 0 : 1) - (b.kind === 'data' ? 0 : 1)) // 資料表優先於頁面表格
          .forEach((e) => { if (!links.has(e.title)) links.set(e.title, e.url) })
        return links
      })
      .catch((err) => { console.warn('掉落物連結載入失敗：', err); return new Map() })
  }
  return dropLinkPromise
}

function dropUrl(name, links) {
  if (links.has(name)) return links.get(name)
  // 文片沒有單獨頁面：舊文片後面有「星」（文片-紫微星），連到文片組合，列出用到這顆星的組合；
  // 新文片沒有「星」（文片-天刑），組合不會用到，連到文片重鑄
  const star = name.match(/^文片[-－](.+)$/)
  if (star) return star[1].endsWith('星')
    ? `/mo_data/equipment/equip-combo.html?q=${encodeURIComponent(star[1])}`
    : `/mo_data/equipment/runereset.html?q=${encodeURIComponent(star[1])}`
  return ''
}

function dropsHtml(text, links) {
  return String(text).split(/[、,，]/).map((x) => x.trim()).filter(Boolean).map((name) => {
    const url = links ? dropUrl(name, links) : ''
    return url ? `<a href="${esc(url)}" class="hero-link">${esc(name)}</a>` : esc(name)
  }).join('、')
}

// Supabase 一次最多回 1000 筆，分批撈完
async function fetchAll(table, columns, order) {
  const all = []
  for (let from = 0; ; from += 1000) {
    let q = supabase.from(table).select(columns).range(from, from + 999)
    if (order) q = q.order(order, { ascending: true })
    const { data, error } = await q
    if (error) throw error
    all.push(...data)
    if (data.length < 1000) break
  }
  return all
}

document.addEventListener('DOMContentLoaded', async () => {
  let monsters = []
  let spawnsByMonster = {}
  let lastFiltered = []
  let searchTimer = null
  const active = { level: null }

  const tableContainer = document.getElementById('hero-table-container')
  const cardContainer = document.getElementById('hero-card-container')
  const searchInput = document.getElementById('searchInput')

  // 一千多隻怪一次畫出來手機要滑很久：改成每頁 30 筆，頁首「共 N 筆」由 pagination.js 通知
  let pageData = []
  const pagination = new Pagination({
    pageSize: 30,
    containerId: 'paginationContainer',
    onPageChange: (data) => { pageData = data; applyLayout() },
  })

  const isBelow768 = () => window.innerWidth <= 768
  let resizeFlag = isBelow768()
  let resizeTimeout
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimeout)
    resizeTimeout = setTimeout(() => {
      const f = isBelow768()
      if (f !== resizeFlag) { resizeFlag = f; applyLayout() }
    }, 150)
  })

  // === 載入資料 ===
  try {
    const [m, s] = await Promise.all([
      fetchAll('monsters', '*', 'sort_id'),
      fetchAll('monster_spawns', 'map_name, monster_name, level_min, level_max, is_leader', 'level_min'),
    ])
    monsters = m
    spawnsByMonster = {}
    s.forEach((r) => { (spawnsByMonster[r.monster_name] ||= []).push(r) })
    applyFilters()

    // 網址帶 ?name= 時直接打開該怪物
    const params = new URLSearchParams(location.search)
    const q = params.get('q')
    if (q && searchInput) { searchInput.value = q; applyFilters() }
    const target = params.get('name')
    if (target) {
      const found = monsters.find((x) => x.name === target)
      if (found) showMonster(found)
    }
  } catch (err) {
    console.error('載入怪物資料錯誤:', err)
    const tbody = document.querySelector('#monsterTable tbody')
    if (tbody) tbody.innerHTML = '<tr><td colspan="3" class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</td></tr>'
    if (cardContainer) cardContainer.innerHTML = '<p class="mo-state is-error">資料載入失敗，請稍後重新整理頁面</p>'
  }

  // === 搜尋與篩選 ===
  searchInput?.addEventListener('input', () => {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(applyFilters, 200)
  })

  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { type, value } = btn.dataset
      const on = btn.classList.contains('active')
      document.querySelectorAll(`.filter-btn[data-type="${type}"]`).forEach((b) => b.classList.remove('active'))
      if (on) { active[type] = null } else { btn.classList.add('active'); active[type] = value }
      applyFilters()
    })
  })

  document.getElementById('clearFilters')?.addEventListener('click', () => {
    if (searchInput) searchInput.value = ''
    active.level = null
    document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'))
    applyFilters()
  })

  document.querySelectorAll('.accordion-header').forEach((h) => {
    h.addEventListener('click', () => h.parentElement.classList.toggle('collapsed'))
  })

  function applyFilters() {
    const kw = (searchInput?.value || '').trim().toLowerCase()
    let lo = null, hi = null
    if (active.level) [lo, hi] = active.level.split('-').map(Number)

    lastFiltered = monsters.filter((m) => {
      if (kw && !`${m.name} ${m.maps || ''}`.toLowerCase().includes(kw)) return false
      if (lo != null && !(m.level_min <= hi && m.level_max >= lo)) return false
      return true
    })
    pagination.setData(lastFiltered)
  }

  function applyLayout() {
    if (resizeFlag) {
      renderCards(pageData)
      tableContainer.style.display = 'none'
      cardContainer.style.display = 'flex'
    } else {
      renderTable(pageData)
      tableContainer.style.display = 'table'
      cardContainer.style.display = 'none'
    }
  }

  function highlight(text) {
    const kw = (searchInput?.value || '').trim()
    const safe = esc(text)
    if (!kw) return safe
    const re = new RegExp(`(${esc(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
    return safe.replace(re, '<span class="highlight">$1</span>')
  }

  function mapLinks(m) {
    return (m.maps || '').split('、').filter(Boolean)
      .map((n) => `<a href="${mapUrl(n)}" class="hero-link" onclick="event.stopPropagation()">${highlight(n)}</a>`).join('、')
  }

  // === 表格（電腦版）===
  function renderTable(data) {
    const tbody = document.querySelector('#monsterTable tbody')
    if (!tbody) return
    if (!data.length) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:20px;">找不到符合條件的怪物</td></tr>'
      return
    }
    const table = document.getElementById('monsterTable')
    if (!table.querySelector('colgroup')) {
      const cg = document.createElement('colgroup')
      cg.innerHTML = '<col style="width:22%"><col style="width:12%"><col style="width:66%">'
      table.insertBefore(cg, table.firstChild)
    }
    const frag = document.createDocumentFragment()
    data.forEach((m) => {
      const tr = document.createElement('tr')
      tr.style.cursor = 'pointer'
      tr.title = '點擊查看詳細'
      tr.onclick = () => showMonster(m)
      tr.innerHTML = `
        <td class="table-title-cell">${highlight(m.name)}${bossBadge(m)}</td>
        <td>${lvText(m.level_min, m.level_max)}</td>
        <td>${mapLinks(m)}</td>`
      frag.appendChild(tr)
    })
    tbody.innerHTML = ''
    tbody.appendChild(frag)
  }

  // === 卡片（手機版）===
  function renderCards(data) {
    if (!data.length) {
      cardContainer.innerHTML = '<p style="text-align:center; padding:20px; color:#999;">找不到符合條件的怪物</p>'
      return
    }
    const frag = document.createDocumentFragment()
    data.forEach((m) => {
      const card = document.createElement('div')
      card.className = 'card-item'
      card.style.cursor = 'pointer'
      card.onclick = () => showMonster(m)
      card.innerHTML = `
        <h3 style="margin:0 0 10px; font-size:1.1rem; color:var(--primary-blue); text-align:left;">${highlight(m.name)}</h3>
        <div class="card-body">
          <p><strong>等級：</strong>${lvText(m.level_min, m.level_max)}</p>
          <p><strong>出沒地圖：</strong>${mapLinks(m)}</p>
        </div>`
      frag.appendChild(card)
    })
    cardContainer.innerHTML = ''
    cardContainer.appendChild(frag)
  }

  // 名稱旁的標籤：有特殊標籤（世界王等）就顯示它，否則小隊長
  function bossBadge(m) {
    if (m.boss_tag) return ` <span class="monster-boss monster-world-boss">${esc(m.boss_tag)}</span>`
    return m.is_boss ? ' <span class="monster-boss">小隊長</span>' : ''
  }

  // === 詳細彈窗 ===
  async function showMonster(m) {
    const modalContent = document.getElementById('modalContent')
    let spawns = spawnsByMonster[m.name] || []
    // 只出現在分區、沒有全圖出沒資料的怪（例如世界王），用怪物圖鑑填的出沒地圖
    if (!spawns.length && m.maps) {
      spawns = String(m.maps).split('、').filter(Boolean).map((name) => ({ map_name: name.trim(), level_min: m.level_min, level_max: m.level_max }))
    }
    const extra = [
      ['行為', m.behavior], ['技能', m.skills], ['掉落', m.drops], ['備註', m.note],
    ].filter(([, v]) => v && String(v).trim())
    const extraHtml = ([k, v]) => k === '掉落'
      ? `<p class="monster-drops"><strong>掉落：</strong><span>${dropsHtml(v)}</span></p>`
      : `<p style="white-space:pre-line;"><strong>${k}：</strong>${esc(v)}</p>`

    const spawnRows = spawns.map((s) => `
      <tr>
        <td><a href="${mapUrl(s.map_name)}" class="hero-link">${esc(s.map_name)}</a>${s.is_leader ? ' <span class="monster-boss">小隊長</span>' : ''}</td>
        <td>${lvText(s.level_min, s.level_max)}</td>
      </tr>`).join('')

    modalContent.innerHTML = `
      <h2 class="hero-name" data-monster="${esc(m.name)}">${esc(m.name)}${bossBadge(m)}</h2>
      <div class="hero-column-details" style="padding:16px 20px;">
        <p><strong>等級：</strong>${lvText(m.level_min, m.level_max)}</p>
        ${(m.def != null || m.dodge != null) ? `<p><strong>防禦：</strong>${m.def ?? '-'}　<strong>閃避：</strong>${m.dodge ?? '-'}</p>` : ''}
        ${extra.map(extraHtml).join('')}
        <h3 class="monster-sub">出沒地圖</h3>
        <table class="monster-spawn-table">
          <thead><tr><th>地圖</th><th>等級</th></tr></thead>
          <tbody>${spawnRows || '<tr><td colspan="2">目前沒有出沒資料</td></tr>'}</tbody>
        </table>
      </div>`
    MoModal.open({ name: m.name })

    // 掉落物先顯示文字，名稱索引載好後換成連結（期間若已切到別隻怪就不動）
    if (m.drops && String(m.drops).trim()) {
      const links = await loadDropLinks()
      const span = modalContent.querySelector('.monster-drops span')
      if (span && modalContent.querySelector('.hero-name')?.dataset.monster === m.name) {
        span.innerHTML = dropsHtml(m.drops, links)
      }
    }

  }
})
