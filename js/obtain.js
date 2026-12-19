// obtain.js — 詳細視窗的「如何取得」區塊（怪物掉落、地圖掉落、世界掉寶、任務獎勵）
// 用法：import { appendObtain } from '/mo_data/js/obtain.js'
//       appendObtain(容器, 物品名稱, { skip: ['map'] })   // skip：該頁已經顯示的來源
// 資料第一次用到才載入，同一個分頁期間快取在 sessionStorage。
//
// 比對方式：在掉落清單、任務獎勵文字裡找物品名稱（任務獎勵多半是「強運酒X5」「御傷藥一瓶」這種句子）。
// 同一個位置如果有更長的已知名稱（例如「螺絲釘」出現在「扭曲螺絲釘」裡），就不算這個較短的名稱。

import { SUPABASE_URL, SUPABASE_KEY } from '/mo_data/js/supabase-config.js'
import { stripMarkup } from '/mo_data/js/markup-text.js'

const CACHE_KEY = 'mo_obtain_v4'

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const enc = encodeURIComponent

// 顯示順序與標題
const KINDS = [
  { id: 'monster', label: '怪物掉落' },
  { id: 'map', label: '地圖掉落' },
  { id: 'world', label: '世界掉寶' },
  { id: 'quest', label: '任務獎勵' },
]

// 名稱索引裡不是物品的分類：不拿來判斷「更長的名稱」
const NOT_ITEM_GROUPS = new Set(['地圖', 'NPC', '怪物', '英雄', '遊戲系統', '一般任務', '隨機任務', '星曜任務', '轉職任務', '覺醒技能', '符石'])

async function fetchAll(table, columns, filter = '') {
  const rows = []
  for (let offset = 0; ; offset += 1000) {
    const url = `${SUPABASE_URL}/rest/v1/${table}?select=${columns}${filter ? `&${filter}` : ''}&limit=1000&offset=${offset}`
    const res = await fetch(url, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } })
    if (!res.ok) throw new Error(`${table}: ${res.status}`)
    const page = await res.json()
    rows.push(...page)
    if (page.length < 1000) break
  }
  return rows
}

// 「、」分隔的清單拆成名稱；括號裡的「、」不拆，例如「神通修為丹(下品、綁定)」
function splitList(text) {
  const out = []
  let buf = ''
  let depth = 0
  for (const ch of String(text ?? '')) {
    if (ch === '(' || ch === '（') depth++
    if (ch === ')' || ch === '）') depth = Math.max(0, depth - 1)
    if (depth === 0 && '、,，\n'.includes(ch)) {
      if (buf.trim()) out.push(buf.trim())
      buf = ''
    } else buf += ch
  }
  if (buf.trim()) out.push(buf.trim())
  return out
}

const join = (r, cols) => cols.map((c) => r[c]).filter(Boolean).join('、')

// 每筆來源：{ k: 種類, t: 要搜尋的文字, l: 顯示名稱, u: 連結 }
async function loadSources() {
  const safe = (p) => p.catch((err) => { console.warn('如何取得資料載入失敗：', err); return [] })
  const [monsters, zones, tiers, quests, randoms, stars, jobs] = await Promise.all([
    safe(fetchAll('monsters', 'name,drops', 'drops=not.is.null')),
    safe(fetchAll('map_zone_drops', 'map_id,zone_name,sort_id,drop_rubbish,drop_product,drop_equidcard,drop_skillcard,drop_combo_old,drop_combo_new,drop_other')),
    safe(fetchAll('world_drop_tiers', 'min_lv,max_lv,drop_transform,drop_card_equip,drop_card_active,drop_card_passive,drop_recipes,drop_texts,drop_materials,drop_other')),
    safe(fetchAll('quests', 'quest_id,process_item', 'process_item=not.is.null')),
    safe(fetchAll('random_quest', 'quest_name,rewards', 'rewards=not.is.null')),
    safe(fetchAll('quest_star', 'quest_name,award', 'award=not.is.null')),
    safe(fetchAll('quest_job', 'quest_name,award', 'award=not.is.null')),
  ])
  const out = []
  monsters.forEach((r) => out.push({ k: 'monster', t: r.drops, l: r.name, u: `/mo_data/map/monsters.html?name=${enc(r.name)}` }))
  zones.sort((a, b) => (a.sort_id ?? 0) - (b.sort_id ?? 0)).forEach((r) => {
    const t = join(r, ['drop_rubbish', 'drop_product', 'drop_equidcard', 'drop_skillcard', 'drop_combo_old', 'drop_combo_new', 'drop_other'])
    if (!t) return
    const zone = String(r.zone_name || '').trim()
    const whole = !zone || zone === '全區'
    out.push({
      k: 'map',
      t,
      l: whole ? r.map_id : `${r.map_id}（${zone}）`,
      u: whole ? `/mo_data/map/detailed_map.html?map=${enc(r.map_id)}` : `/mo_data/map/detailed_map.html?map=${enc(r.map_id)}&zone=${enc(zone)}`,
    })
  })
  tiers.sort((a, b) => a.min_lv - b.min_lv).forEach((r) => {
    const t = join(r, ['drop_transform', 'drop_card_equip', 'drop_card_active', 'drop_card_passive', 'drop_recipes', 'drop_texts', 'drop_materials', 'drop_other'])
    if (t) out.push({ k: 'world', t, l: `Lv ${r.min_lv}~${r.max_lv}`, u: '/mo_data/map/world-drops.html', a: Number(r.min_lv), b: Number(r.max_lv) })
  })
  quests.forEach((r) => out.push({ k: 'quest', t: r.process_item, l: r.quest_id, u: `/mo_data/quest/quest.html?q=${enc(r.quest_id)}` }))
  randoms.forEach((r) => out.push({ k: 'quest', t: r.rewards, l: `${r.quest_name}（隨機任務）`, u: `/mo_data/quest/random_quest.html?q=${enc(r.quest_name)}` }))
  stars.forEach((r) => out.push({ k: 'quest', t: r.award, l: `${r.quest_name}（星曜任務）`, u: `/mo_data/quest/quest-star.html?q=${enc(r.quest_name)}` }))
  jobs.forEach((r) => out.push({ k: 'quest', t: r.award, l: `${r.quest_name}（轉職任務）`, u: `/mo_data/quest/quest-job.html?q=${enc(r.quest_name)}` }))
  // 任務文字可能有 ^&名稱|種類&^ 標記，比對前只留顯示的字
  return out.map((s) => ({ ...s, t: stripMarkup(s.t || '') })).filter((s) => s.t.trim())
}

async function loadItemNames() {
  try {
    const { loadDataIndex } = await import('/mo_data/js/site-search.js')
    const index = await loadDataIndex()
    return [...new Set(index.filter((e) => e.kind === 'data' && !NOT_ITEM_GROUPS.has(e.group)).map((e) => e.title))]
  } catch (err) {
    console.warn('物品名稱索引載入失敗：', err)
    return []
  }
}

let dataPromise = null
function loadData() {
  if (dataPromise) return dataPromise
  dataPromise = (async () => {
    try {
      const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null')
      if (cached && cached.sources?.length) return cached
    } catch (e) { /* 快取壞掉就重抓 */ }
    const [sources, itemNames] = await Promise.all([loadSources(), loadItemNames()])
    // 掉落清單裡的每一項本身就是物品名稱（很多素材不在任何物品表裡），一起拿來判斷「更長的名稱」
    const listed = sources.filter((s) => s.k !== 'quest').flatMap((s) => splitList(s.t))
    const data = { sources, names: [...new Set([...itemNames, ...listed])] }
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify(data)) } catch (e) { /* 空間不足就算了 */ }
    return data
  })()
  return dataPromise
}

// 文字裡是否真的出現這個名稱（排除只是更長名稱的一部分）
function mentions(text, name, longer) {
  for (let i = text.indexOf(name); i !== -1; i = text.indexOf(name, i + 1)) {
    const covered = longer.some((L) => {
      for (let j = text.indexOf(L); j !== -1; j = text.indexOf(L, j + 1)) {
        if (j <= i && j + L.length >= i + name.length) return true
      }
      return false
    })
    if (!covered) return true
  }
  return false
}

export async function findObtain(name, { skip = [] } = {}) {
  const target = String(name || '').trim()
  if (target.length < 2) return []
  const { sources, names } = await loadData()
  // 只差在結尾括號的（「五鬼符水(綁定)」）算同一件物品，不當成更長的名稱
  const stripTag = (n) => n.replace(/\s*[(（][^()（）]*[)）]$/, '')
  const longer = names.filter((n) => n.length > target.length && n.includes(target) && stripTag(n) !== target)
  const groups = new Map()
  sources.forEach((s) => {
    if (skip.includes(s.k) || !String(s.t).includes(target)) return
    if (!mentions(String(s.t), target, longer)) return
    const list = groups.get(s.k) || []
    if (!list.some((x) => x.l === s.l)) list.push(s)
    groups.set(s.k, list)
  })
  // 世界掉寶：相連的等級段合併成一段（Lv 1~10、Lv 11~20 → Lv 1~20）
  if (groups.has('world')) {
    const merged = []
    groups.get('world').forEach((s) => {
      const last = merged[merged.length - 1]
      if (last && s.a === last.b + 1) { last.b = s.b; last.l = `Lv ${last.a}~${last.b}` } else merged.push({ ...s })
    })
    groups.set('world', merged)
  }
  return KINDS.filter((k) => groups.has(k.id)).map((k) => ({ ...k, items: groups.get(k.id) }))
}

// 在容器最後加上「如何取得」；沒有任何資料就不加
export async function appendObtain(container, name, opts = {}) {
  if (!container) return
  const token = String(Math.random())
  container.dataset.obtainToken = token // 資料載入期間若已換成別筆，就不加到新的內容上
  const groups = await findObtain(name, opts)
  if (!groups.length || !container.isConnected || container.dataset.obtainToken !== token) return
  container.querySelector('.mo-obtain')?.remove()
  const MAX = 12 // 每類最多列幾個，太多只顯示總數（例如藏寶圖碎片有幾十個隨機任務會給）
  const rows = groups.map((g) => {
    const links = g.items.slice(0, MAX).map((s) => `<a href="${esc(s.u)}" class="hero-link">${esc(s.l)}</a>`).join('、')
    const more = g.items.length > MAX ? `<span style="color: var(--text-muted);">…等共 ${g.items.length} 個</span>` : ''
    return `<p><strong>${g.label}：</strong>${links}${more}</p>`
  }).join('')
  const el = document.createElement('div')
  if (opts.plain) {
    // 純文字列：放進原本就是一欄的視窗（卡片、道具、藥水），接在掉落地圖或材料後面
    el.className = 'mo-obtain'
    el.innerHTML = `<hr style="margin: 15px 0; border: 0; border-top: 1px solid var(--border-separator);">${rows}`
  } else {
    el.className = 'hero-column-base hero-column-details mo-obtain'
    el.style.cssText = 'grid-column: 1 / -1; border-top: 1px solid var(--border-separator); padding-top: 10px;'
    el.innerHTML = `<h3 class="modal-sub-title">如何取得</h3>${rows}`
  }
  container.appendChild(el)
}
