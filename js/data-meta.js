// data-meta.js — 資料更新日期與「回報錯誤」
// 由 componentsLoader.js 在每一頁載入：
//   1. 清單頁標題下方：「資料更新於 12 月 18 日 · 回報錯誤」（日期取這頁資料表 updated_at 的最大值）
//      計算機這類沒有資料表的頁面：後台「頁面提示管理」有填「參數更新日期」就顯示「參數更新於 …」
//   2. 詳細視窗底部：「最後修改 2026/12/18 · 回報錯誤」（日期取這一筆的 updated_at）
//   3. 頁尾：「回報錯誤」
// 回報錯誤會打開 Google 表單，自動帶入目前頁面網址和資料名稱。
// updated_at 由 Supabase 觸發器自動維護（見「其他資料(不上傳)/claude/SQL/新增updated_at欄位.sql」），只改排序不算更新。

import { SUPABASE_URL, SUPABASE_KEY } from '/mo_data/js/supabase-config.js'

// Google 表單（預先填入）：entry.1292506183＝頁面網址、entry.748171500＝資料名稱
const REPORT_FORM = 'https://docs.google.com/forms/d/e/1FAIpQLScI669NyYXtYr9F0GMDPkC6msjsvOQP6ywUtRrEolUcTUhMaA/viewform?usp=pp_url'
const FIELD_URL = 'entry.1292506183'
const FIELD_NAME = 'entry.748171500'

// 頁面 → 資料表：從後台設定 admin-config.js 自動推出來，新增頁面不用改這裡
// 後台每張表的 viewUrl（表單左下「在網站上看」）寫了「哪個頁面、用哪個網址參數帶哪個欄位」，例如
//   viewUrl: (r) => PAGE('hero/heroes.html', { hero: r.name })  → heroes.html 用 heroes 表、名稱欄位 name、參數 hero
// 一個頁面可以對到好幾張表（地圖頁有地圖、分區掉落、NPC…），日期取它們的最大值；
// 還沒有 updated_at 欄位的表查詢會失敗，直接略過。
// 同一頁有兩個檔名時寫在這裡
const PAGE_ALIASES = { 'map/detailed_map.html': 'map/map.html' }

// 後台沒有 viewUrl、但內容來自資料表的頁面：頁面 → 要看哪幾張表的更新日期
const EXTRA_TABLES = { 'skills/skills.html': ['skills', 'skill_levels'] }

const sitePath = (pathname) => {
  const p = decodeURIComponent(pathname).replace(/^.*?\/mo_data\//, '').replace(/^\//, '')
  return PAGE_ALIASES[p] || p
}

function buildPages(configs) {
  const MARK = '\u0001'
  // 假的資料列：讀任何欄位都回傳「⟨欄位名⟩」，看 viewUrl 把哪個欄位放進哪個參數
  const probe = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? `${MARK}${k}${MARK}` : undefined) })
  const pages = {}
  Object.values(configs).forEach((cfg) => {
    if (!cfg || !cfg.tableName || typeof cfg.viewUrl !== 'function') return
    let url
    try { url = cfg.viewUrl(probe) } catch (e) { return }
    if (typeof url !== 'string' || !url) return
    let u
    try { u = new URL(url, location.origin) } catch (e) { return }
    const path = sitePath(u.pathname)
    if (!/\.html$/.test(path)) return
    const page = (pages[path] ||= { tables: [], lookups: [], param: null })
    if (!page.tables.includes(cfg.tableName)) page.tables.push(cfg.tableName)
    // 第一個「值是欄位」的參數就是名稱參數（地圖分區的 zone 之類排在後面，不用）
    for (const [key, value] of u.searchParams) {
      const m = value.match(/^\u0001(\w+)\u0001$/)
      if (!m) continue
      if (!page.param) page.param = key
      if (key === page.param) page.lookups.push({ table: cfg.tableName, col: m[1] })
      break
    }
  })
  return pages
}

let pagePromise = null
let pageInfo = null // 讀到之後存起來，回報連結要用這頁的參數（hero=、card=…）
function loadPage() {
  if (!pagePromise) {
    pagePromise = import('/mo_data/js/admin-config.js')
      .then((m) => (pageInfo = buildPages(m.TABLE_CONFIGS)[sitePath(location.pathname)] || null))
      .catch((err) => { console.warn('讀取後台設定失敗：', err); return null })
  }
  return pagePromise
}

async function query(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  })
  if (!res.ok) throw new Error(`${path}: ${res.status}`)
  return res.json()
}

// 日期一律用台灣時間
const tw = (iso) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date(iso))
  const get = (t) => Number(parts.find((p) => p.type === t).value)
  return { y: get('year'), m: get('month'), d: get('day') }
}
const thisYear = () => tw(new Date().toISOString()).y
// 清單頁：今年寫「12 月 18 日」，其他年份加上年
function friendlyDate(iso) {
  const { y, m, d } = tw(iso)
  return `${y === thisYear() ? '' : `${y} 年 `}${m} 月 ${d} 日`
}
// 詳細視窗：2026/12/18
function slashDate(iso) {
  const { y, m, d } = tw(iso)
  return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`
}

function pageTitle() {
  if (/\/mo_data\/(index\.html)?$/.test(location.pathname)) return '首頁'
  return (document.title.split(/[|｜]/)[0] || '').trim() || location.pathname
}

// ---------------- 回報錯誤 ----------------
export function reportUrl(name, pageUrl) {
  return `${REPORT_FORM}&${FIELD_URL}=${encodeURIComponent(pageUrl || location.href)}&${FIELD_NAME}=${encodeURIComponent(name || '')}`
}

// name、pageUrl 可以是函式：點下去的當下才取值（遊戲系統頁這類不換頁就切內容的頁面，才會帶到目前那一篇）
function reportLink(name, pageUrl, label) {
  const get = (v) => (typeof v === 'function' ? v() : v)
  const a = document.createElement('a')
  a.className = 'mo-report-link'
  a.target = '_blank'
  a.rel = 'noopener'
  a.textContent = label || '回報錯誤'
  const refresh = () => {
    const n = get(name)
    a.href = reportUrl(n, get(pageUrl))
    a.title = n ? `回報「${n}」的資料錯誤（開啟 Google 表單）` : '回報這一頁的資料錯誤（開啟 Google 表單）'
  }
  refresh()
  // 中鍵、右鍵另開分頁也要是最新的網址
  ;['mousedown', 'focus', 'touchstart'].forEach((ev) => a.addEventListener(ev, refresh, { passive: true }))
  a.addEventListener('click', () => {
    refresh()
    if (window.MoStats) MoStats.event(`回報錯誤/${pageTitle()}`, get(name) || '')
  })
  return a
}

// 不換頁就切換內容的頁面（遊戲系統）：在內容最上方放一個回報連結，帶入這一篇的名稱和網址
export function addContentReport(container, name) {
  if (!container) return
  container.querySelector(':scope > .mo-content-report')?.remove()
  const bar = document.createElement('p')
  bar.className = 'mo-content-report'
  bar.appendChild(reportLink(name, () => location.href, `回報「${name}」的錯誤`))
  container.prepend(bar)
}

// ---------------- 1. 清單頁標題下方 ----------------
async function latestOf(tables) {
  const rows = await Promise.all(tables.map((t) =>
    query(`${t}?select=updated_at&updated_at=not.is.null&order=updated_at.desc&limit=1`)
      .then((r) => (r[0] && r[0].updated_at) || null)
      .catch(() => null)))
  return rows.filter(Boolean).sort().pop() || null
}

// 後台「頁面提示管理」填的「參數更新日期」（YYYY-MM-DD，當成台灣時間）
async function paramDate() {
  const rows = (await window.MoPageHints) || []
  const day = rows.map((r) => String((r && r.params_updated) || '').slice(0, 10)).find((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  return day ? `${day}T00:00:00+08:00` : null
}

// 可以重複呼叫（已經加過就略過）；componentsLoader 產生頁首後也會再呼叫一次
export function initListMeta() {
  const header = document.querySelector('.list-header')
  if (!header || header.querySelector('.list-meta')) return
  const titleBox = header.querySelector('.list-title')?.parentElement || header
  const meta = document.createElement('p')
  meta.className = 'list-meta'
  meta.appendChild(reportLink(pageTitle, () => location.href))
  titleBox.appendChild(meta)

  const tableDate = loadPage().then((page) => {
    const tables = [...((page && page.tables) || []), ...(EXTRA_TABLES[sitePath(location.pathname)] || [])]
    return tables.length ? latestOf(tables) : null
  })
  Promise.all([tableDate, paramDate()]).then(([dataIso, paramIso]) => {
    // 兩種日期都有時用比較新的那個
    const iso = [dataIso, paramIso].filter(Boolean).sort((a, b) => new Date(a) - new Date(b)).pop()
    if (!iso) return
    const what = dataIso ? '資料' : '參數'
    const span = document.createElement('span')
    span.className = 'list-updated'
    span.textContent = `${what}更新於 ${friendlyDate(iso)}`
    span.title = `這一頁的${what}最後一次修改是 ${slashDate(iso)}`
    meta.prepend(span)
  })
}

// ---------------- 2. 詳細視窗底部 ----------------
// 視窗標題就是資料名稱；去掉「詳情」「- 製作清單」這類字尾
function modalName() {
  const box = document.getElementById('modalContent')
  if (!box) return ''
  const tagged = box.querySelector('[data-monster]')
  if (tagged) return tagged.dataset.monster.trim()
  const h = box.querySelector('h2.hero-name, .mission-title, h2, h3')
  if (!h) return ''
  return h.textContent.replace(/\s+/g, ' ').trim().replace(/\s*(-\s*製作清單|詳情)$/, '').trim()
}

// 直接打開這一筆的網址，回報時管理者點了就能看到
function itemUrl(name, page) {
  const url = new URL(location.origin + location.pathname)
  if (name) url.searchParams.set((page && page.param) || 'q', name)
  return url.href
}

const rowCache = new Map()
// 這一筆在這頁所有相關表裡最晚的修改時間（地圖：地圖本身、分區掉落、NPC…取最新）
function updatedOf(name, page) {
  if (!page || !name || !page.lookups.length) return Promise.resolve(null)
  if (!rowCache.has(name)) {
    rowCache.set(name, Promise.all(page.lookups.map(({ table, col }) =>
      query(`${table}?select=updated_at&${col}=eq.${encodeURIComponent(name)}&updated_at=not.is.null&order=updated_at.desc&limit=1`)
        .then((rows) => (rows[0] && rows[0].updated_at) || null)
        .catch(() => null)))
      .then((list) => list.filter(Boolean).sort().pop() || null))
  }
  return rowCache.get(name)
}

let shownName = null
function renderModalMeta() {
  const box = document.getElementById('modalBox')
  if (!box || !window.MoModal || !MoModal.isOpen()) return
  const name = modalName()
  let meta = document.getElementById('moModalMeta')
  if (meta && meta.parentElement === box && name === shownName) return
  shownName = name
  if (!meta) {
    meta = document.createElement('div')
    meta.id = 'moModalMeta'
    meta.className = 'mo-modal-meta'
  }
  meta.replaceChildren(reportLink(name, () => itemUrl(name, pageInfo)))
  box.appendChild(meta) // 放在 #modalContent 外面，頁面重畫內容時不會被清掉

  loadPage().then((page) => {
    if (shownName !== name || !meta.isConnected) return null
    return updatedOf(name, page)
  }).then((iso) => {
    if (!iso || shownName !== name || !meta.isConnected) return
    const span = document.createElement('span')
    span.className = 'mo-modal-updated'
    span.textContent = `最後修改 ${slashDate(iso)}`
    meta.prepend(span)
  })
}

function initModalMeta() {
  if (!document.getElementById('modalBox')) return
  let timer = null
  const queue = () => { clearTimeout(timer); timer = setTimeout(renderModalMeta, 60) }
  document.addEventListener('mo:modal-open', queue)
  document.addEventListener('mo:modal-close', () => { shownName = null; document.getElementById('moModalMeta')?.remove() })
  // 有些頁面打開視窗後才換內容（切分頁、晚一點載入），內容變了就重新確認名稱
  const content = document.getElementById('modalContent')
  if (content) new MutationObserver(() => { if (MoModal.isOpen()) queue() }).observe(content, { childList: true })
  if (window.MoModal && MoModal.isOpen()) queue()
}

// ---------------- 3. 頁尾 ----------------
export function addFooterReport() {
  const p = document.querySelector('#footer-container .footer p')
  if (!p || p.querySelector('.mo-report-link')) return
  p.append(' · ', reportLink(pageTitle, () => location.href))
}

initListMeta()
initModalMeta()
