// data-meta.js — 資料更新日期與「回報錯誤」
// 由 componentsLoader.js 在每一頁載入：
//   1. 清單頁標題下方：「資料更新於 12 月 18 日 · 回報錯誤」（日期取這頁資料表 updated_at 的最大值）
//   2. 詳細視窗底部：「最後修改 2026/12/18 · 回報錯誤」（日期取這一筆的 updated_at）
//   3. 頁尾：「回報錯誤」
// 回報錯誤會打開 Google 表單，自動帶入目前頁面網址和資料名稱。
// updated_at 由 Supabase 觸發器自動維護（見「其他資料(不上傳)/新增updated_at欄位.sql」），只改排序不算更新。

import { SUPABASE_URL, SUPABASE_KEY } from '/mo_data/js/supabase-config.js'

// Google 表單（預先填入）：entry.1292506183＝頁面網址、entry.748171500＝資料名稱
const REPORT_FORM = 'https://docs.google.com/forms/d/e/1FAIpQLScI669NyYXtYr9F0GMDPkC6msjsvOQP6ywUtRrEolUcTUhMaA/viewform?usp=pp_url'
const FIELD_URL = 'entry.1292506183'
const FIELD_NAME = 'entry.748171500'

// 頁面檔名 → 資料表設定
//   tables：清單頁「資料更新於」要看的表（取最大值）
//   lookup：詳細視窗用名稱查這一筆的表（依序找，找到就停）
//   col：名稱欄位；param：直接打開這一筆的網址參數
const PAGES = {
  'heroes.html': { tables: ['heroes'], col: 'name', param: 'hero' },
  'weapons.html': { tables: ['weapons'], col: 'item' },
  'equipment.html': { tables: ['equipment'], col: 'item', dir: 'production' },
  'accessories.html': { tables: ['accessories'], col: 'item' },
  'medicine.html': { tables: ['medicine'], col: 'item' },
  'items.html': { tables: ['items'], col: 'items' },
  'works.html': { tables: ['works'], col: 'name' },
  'card-equip.html': { tables: ['card_equip'], lookup: ['card_equip', 'card_spirit'], col: 'card_id', param: 'card' },
  'card-active.html': { tables: ['card_active'], col: 'card_id', param: 'card' },
  'card-passive.html': { tables: ['card_passive'], col: 'card_id', param: 'card' },
  'card-spirit.html': { tables: ['card_spirit'], col: 'card_id', param: 'card' },
  'monsters.html': { tables: ['monsters'], col: 'name', param: 'name' },
  'quest.html': { tables: ['quests'], col: 'quest_id' },
  'random_quest.html': { tables: ['random_quest'], col: 'quest_name' },
  'quest-star.html': { tables: ['quest_star'], col: 'quest_name' },
  'quest-job.html': { tables: ['quest_job'], col: 'quest_name' },
  'map.html': { tables: ['detailed_map', 'map_zone_drops'], lookup: ['detailed_map'], col: 'mapid', param: 'map' },
  'detailed_map.html': { tables: ['detailed_map', 'map_zone_drops'], lookup: ['detailed_map'], col: 'mapid', param: 'map' },
}

function currentPage() {
  const parts = location.pathname.split('/')
  const page = PAGES[parts[parts.length - 1]]
  if (!page) return null
  if (page.dir && parts[parts.length - 2] !== page.dir) return null // equipment/ 資料夾裡的頁面不是防具清單
  return page
}

const PAGE = currentPage()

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
  return (document.title.split('|')[0] || '').trim() || location.pathname
}

// ---------------- 回報錯誤 ----------------
export function reportUrl(name, pageUrl) {
  return `${REPORT_FORM}&${FIELD_URL}=${encodeURIComponent(pageUrl || location.href)}&${FIELD_NAME}=${encodeURIComponent(name || '')}`
}

function reportLink(name, pageUrl) {
  const a = document.createElement('a')
  a.className = 'mo-report-link'
  a.href = reportUrl(name, pageUrl)
  a.target = '_blank'
  a.rel = 'noopener'
  a.textContent = '回報錯誤'
  a.title = name ? `回報「${name}」的資料錯誤（開啟 Google 表單）` : '回報這一頁的資料錯誤（開啟 Google 表單）'
  a.addEventListener('click', () => {
    if (window.MoStats) MoStats.event(`回報錯誤/${pageTitle()}`, name || '')
  })
  return a
}

// ---------------- 1. 清單頁標題下方 ----------------
async function latestOf(tables) {
  const rows = await Promise.all(tables.map((t) =>
    query(`${t}?select=updated_at&updated_at=not.is.null&order=updated_at.desc&limit=1`)
      .then((r) => (r[0] && r[0].updated_at) || null)
      .catch(() => null)))
  return rows.filter(Boolean).sort().pop() || null
}

function initListMeta() {
  const header = document.querySelector('.list-header')
  if (!header || header.querySelector('.list-meta')) return
  const titleBox = header.querySelector('.list-title')?.parentElement || header
  const meta = document.createElement('p')
  meta.className = 'list-meta'
  meta.appendChild(reportLink(pageTitle()))
  titleBox.appendChild(meta)

  if (!PAGE) return
  latestOf(PAGE.tables).then((iso) => {
    if (!iso) return
    const span = document.createElement('span')
    span.className = 'list-updated'
    span.textContent = `資料更新於 ${friendlyDate(iso)}`
    span.title = `這一頁的資料最後一次修改是 ${slashDate(iso)}`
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
function itemUrl(name) {
  const url = new URL(location.origin + location.pathname)
  if (name) url.searchParams.set((PAGE && PAGE.param) || 'q', name)
  return url.href
}

const rowCache = new Map()
function updatedOf(name) {
  if (!PAGE || !name) return Promise.resolve(null)
  if (!rowCache.has(name)) {
    rowCache.set(name, (async () => {
      for (const t of PAGE.lookup || PAGE.tables) {
        const rows = await query(`${t}?select=updated_at&${PAGE.col}=eq.${encodeURIComponent(name)}&order=updated_at.desc.nullslast&limit=1`)
        if (rows.length) return rows[0].updated_at || null
      }
      return null
    })().catch(() => { rowCache.delete(name); return null }))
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
  meta.replaceChildren(reportLink(name, itemUrl(name)))
  box.appendChild(meta) // 放在 #modalContent 外面，頁面重畫內容時不會被清掉

  updatedOf(name).then((iso) => {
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
  p.append(' · ', reportLink(pageTitle()))
}

initListMeta()
initModalMeta()
