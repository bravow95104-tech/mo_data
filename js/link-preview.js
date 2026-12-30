// link-preview.js — 滑鼠移到資料連結上時，跳出小框顯示重點資料（不用點進去就能先看）
// 由 componentsLoader.js 在「有滑鼠的裝置」才載入；手機不載入，點連結照常進入頁面。
// 支援的連結：卡片、武器、防具、飾品、藥水、道具、製作材料、垃圾、怪物、英雄（看網址判斷是哪一種、哪一筆）。

import { SUPABASE_URL, SUPABASE_KEY } from '/mo_data/js/supabase-config.js'
import { stripMarkup } from '/mo_data/js/markup-text.js'

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const val = (v) => (v === null || v === undefined || String(v).trim() === '' || String(v) === 'null' ? '' : String(v).trim())
const clip = (s, n = 70) => { const t = stripMarkup(val(s)).replace(/\s+/g, ' '); return t.length > n ? `${t.slice(0, n)}…` : t }
const pic = (folder, name) => `/mo_data/pic/${folder}/${encodeURIComponent(name)}.png`

// 頁面檔名 → { 資料表, 名稱欄位, 網址參數 }（name 是全站彈窗網址 ?name=名稱，其他是舊寫法）
const PAGES = {
  'card-equip.html': { table: 'card_equip', col: 'card_id', params: ['name', 'card', 'q'], fallback: 'card_spirit' },
  'card-active.html': { table: 'card_active', col: 'card_id', params: ['name', 'card', 'q'] },
  'card-passive.html': { table: 'card_passive', col: 'card_id', params: ['name', 'card', 'q'] },
  'card-spirit.html': { table: 'card_spirit', col: 'card_id', params: ['name', 'card', 'q'] },
  'weapons.html': { table: 'weapons', col: 'item', params: ['name', 'q'] },
  'equipment.html': { table: 'equipment', col: 'item', params: ['name', 'q'], dir: 'production' },
  'accessories.html': { table: 'accessories', col: 'item', params: ['name', 'q'] },
  'medicine.html': { table: 'medicine', col: 'item', params: ['name', 'q'] },
  'items.html': { table: 'items', col: 'items', params: ['name', 'q'] },
  'works.html': { table: 'works', col: 'name', params: ['name', 'q'] },
  'garbage.html': { table: 'garbage', col: 'name', params: ['name', 'q'] },
  'monsters.html': { table: 'monsters', col: 'name', params: ['name', 'q'] },
  'heroes.html': { table: 'heroes', col: 'name', params: ['name', 'hero', 'q'] },
}

function targetOf(a) {
  let url
  try { url = new URL(a.getAttribute('href'), location.href) } catch (e) { return null }
  if (url.origin !== location.origin) return null
  const parts = url.pathname.split('/')
  const file = parts[parts.length - 1]
  const page = PAGES[file]
  if (!page) return null
  if (page.dir && parts[parts.length - 2] !== page.dir) return null // equipment/ 資料夾也有同名頁面以外的檔案
  const name = page.params.map((p) => url.searchParams.get(p)).find((v) => v && v.trim())
  return name ? { ...page, name: name.trim() } : null
}

const cache = new Map()
async function fetchRow(table, col, name, extra = '') {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*&${col}=eq.${encodeURIComponent(name)}${extra}&limit=1`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  })
  if (!res.ok) throw new Error(`${table}: ${res.status}`)
  return (await res.json())[0] || null
}
function loadRow(t) {
  const key = `${t.table}|${t.name}`
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      let row = await fetchRow(t.table, t.col, t.name)
      // 同名的裝備卡網址是「卡名_屬性」，拆開再找一次
      const cut = t.name.lastIndexOf('_')
      if (!row && t.table === 'card_equip' && cut > 0) row = await fetchRow(t.table, t.col, t.name.slice(0, cut), `&card_property=eq.${encodeURIComponent(t.name.slice(cut + 1))}`)
      if (row && t.table === 'card_equip' && row.card_id !== t.name) row.img_name = t.name
      if (row || !t.fallback) return row ? { table: t.table, row } : null
      const alt = await fetchRow(t.fallback, t.col, t.name) // 裝備卡頁找不到時會轉到靈具卡
      return alt ? { table: t.fallback, row: alt } : null
    })().catch((err) => { console.warn('預覽載入失敗：', err); cache.delete(key); return null }))
  }
  return cache.get(key)
}

const line = (label, v) => (val(v) ? `<p><strong>${label}：</strong>${esc(v)}</p>` : '')

function render(table, r) {
  const type = {
    card_equip: '裝備卡', card_active: '主動技能卡', card_passive: '被動技能卡', card_spirit: '靈具卡',
    weapons: '武器', equipment: '防具', accessories: '飾品', medicine: '藥水', items: '道具', works: '製作材料', garbage: '垃圾',
    monsters: '怪物', heroes: '英雄',
  }[table]
  let title = '', img = '', body = ''
  switch (table) {
    case 'card_equip':
      title = r.card_id
      img = pic('card-equip', r.img_name || r.card_id)
      body = line('等級', r.card_lv) + line('屬性', [val(r.card_property), val(r.card_data)].filter(Boolean).join(' + ')) + line('倍率', r.nemultiplier) + line('專屬英雄', r.hero_name)
      break
    case 'card_active':
    case 'card_passive':
      title = r.card_id
      img = pic(table.replace('_', '-'), r.card_id)
      body = line('等級', r.card_lv) + line('屬性', r.card_property) + line('拜官', r.card_class) + line('消耗MP', r.card_mp) + line('說明', clip(r.directions))
      break
    case 'card_spirit':
      title = r.card_id
      img = pic('card-spirit', r.card_id)
      body = line('等級', r.card_lv) + line('屬性', [r.property_first, r.property_second, r.property_third].map(val).filter(Boolean).join('、')) + line('說明', clip(r.directions))
      break
    case 'weapons':
      title = r.item
      img = pic('weapons', r.item)
      body = line('等級', r.lv) + line('攻擊', r.property1) + line('命中', r.property2) + line('說明', clip(r.illustrate))
      break
    case 'equipment':
    case 'accessories':
      title = r.item
      img = pic(table, r.item)
      body = line('等級', r.lv) + line('防禦', r.property1) + line('閃避', r.property2) + line('說明', clip(r.illustrate))
      break
    case 'medicine':
      title = r.item
      img = pic('medicine', r.item)
      body = line('等級', r.lv) + line('效果', clip(r.illustrate))
      break
    case 'items':
      title = r.items
      img = pic('items', r.items)
      body = line('類型', r.type) + line('說明', clip(r.illustrate))
      break
    case 'works':
      title = r.name
      img = pic('works', r.name)
      body = line('類型', r.type) + line('等級', r.lv) + line('地點', r.area)
      break
    case 'garbage':
      title = r.name
      img = pic('garbage', r.name)
      body = line('類別', r.class) + '<p class="mo-lp-note">交 30 / 60 / 90 個可得</p>' + line('家族威望', r.family) + line('個人名聲', r.renown) + line('貢獻度', r.contribute)
      break
    case 'monsters': {
      title = r.name
      const lv = r.level_min == null ? '' : r.level_min === r.level_max || r.level_max == null ? r.level_min : `${r.level_min}-${r.level_max}`
      body = line('等級', lv) + line('出沒地圖', clip(r.maps, 50)) + line('掉落', clip(r.drops, 50))
      break
    }
    case 'heroes':
      title = r.name
      img = pic('heroes', `${r.name}_正`) // 英雄卡正面
      body = line('光輝', r.glory) + line('素質', r.traits) + line('個性', r.personality) + line('屬性', r.element) +
        line('五維', ['str', 'int', 'vit', 'agi', 'luk'].map((k) => val(r[k]) || '-').join(' / '))
      break
  }
  return `
    <div class="mo-lp-head"><span class="mo-lp-type">${type}</span><span class="mo-lp-title">${esc(title)}</span></div>
    <div class="mo-lp-main">
      ${img ? `<img class="mo-lp-img" src="${img}" alt="" onerror="this.remove()">` : ''}
      <div class="mo-lp-body">${body || '<p>沒有更多資料</p>'}</div>
    </div>`
}

// ---------- 小框 ----------
const style = document.createElement('style')
style.textContent = `
.mo-lp { position: fixed; z-index: 20000; /* 要蓋過詳細視窗（10061） */ width: max-content; max-width: min(320px, calc(100vw - 16px)); min-width: 200px; padding: 10px 12px;
  background: var(--surface, #fff); color: var(--text, inherit); border: 1px solid var(--border-strong, #ccc);
  border-radius: 8px; box-shadow: var(--shadow-md, 0 6px 20px rgba(0,0,0,.25)); font-size: 13px; line-height: 1.55;
  pointer-events: none; opacity: 0; transition: opacity .12s; }
.mo-lp.is-on { opacity: 1; }
.mo-lp-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 6px; }
.mo-lp-type { font-size: 11px; padding: 1px 6px; border-radius: 4px; background: var(--accent-soft, #eee); color: var(--accent-strong, inherit); white-space: nowrap; }
.mo-lp-title { font-weight: 700; font-size: 14px; }
.mo-lp-main { display: flex; gap: 10px; align-items: flex-start; }
.mo-lp-img { width: 64px; max-height: 96px; object-fit: contain; flex: 0 0 auto; }
.mo-lp-body p { margin: 0; }
.mo-lp-note { color: var(--text-muted, inherit); font-size: 12px; }
.mo-lp-body strong { color: var(--text-muted, inherit); font-weight: 600; }
`
document.head.appendChild(style)

const box = document.createElement('div')
box.className = 'mo-lp'
box.setAttribute('role', 'tooltip')
document.body.appendChild(box)

let current = null // 目前滑過的連結
let timer = null

function place(a) {
  const r = a.getBoundingClientRect()
  box.style.left = '0px' // 先放到左邊量出原本的寬度，靠近右邊時才不會被擠窄
  box.style.top = '0px'
  const w = box.offsetWidth, h = box.offsetHeight
  let left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8)
  let top = r.bottom + 8
  if (top + h > window.innerHeight - 8) top = r.top - h - 8 // 下面放不下就放上面
  box.style.left = `${left}px`
  box.style.top = `${Math.max(8, top)}px`
}

function hide() {
  clearTimeout(timer)
  current = null
  box.classList.remove('is-on')
}

async function show(a, t) {
  const data = await loadRow(t)
  if (current !== a) return
  if (!data) { hide(); return }
  box.innerHTML = render(data.table, data.row)
  place(a)
  box.classList.add('is-on')
  box.querySelector('img')?.addEventListener('load', () => { if (current === a) place(a) })
}

document.addEventListener('mouseover', (e) => {
  const a = e.target.closest?.('a[href]')
  if (a === current) return
  if (!a || a.closest('#nav-container, .ss-overlay')) { if (current) hide(); return }
  const t = targetOf(a)
  if (!t) { if (current) hide(); return }
  hide()
  current = a
  timer = setTimeout(() => show(a, t), 250) // 稍微停一下才顯示，滑過去不會一直閃
})
document.addEventListener('mouseout', (e) => {
  if (current && !current.contains(e.relatedTarget)) hide()
})
window.addEventListener('scroll', hide, { passive: true, capture: true })
document.addEventListener('click', hide, true)
