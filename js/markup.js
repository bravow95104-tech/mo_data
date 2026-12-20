// markup.js — 全站共用的特殊標記 ^&…&^
//
// 寫法：^&顯示文字&^ 或 ^&顯示文字|種類&^ 或 ^&顯示文字|種類:目標名稱&^
//   ^&99個茯苓&^                 沒寫種類：照這個欄位的預設效果（任務＝亮、道具＝系統、武器防具飾品＝彈窗、消息＝色）
//   ^&99個茯苓|亮&^              亮度提示
//   ^&天外|色&^                  只變色
//   ^&備戰效果|彈窗&^            打開這一筆的「詳細效果」視窗
//   ^&七寶琉璃塔|系統&^          連到遊戲系統那一篇
//   ^&茯苓|道具&^                連到道具頁那一筆（種類：道具、武器、防具、飾品、藥水、材料、英雄、各種卡片、怪物、地圖、任務…）
//   ^&99個茯苓|道具:茯苓&^       顯示「99個茯苓」，連到「茯苓」
//   ^&世界掉寶|頁:map/world-drops.html&^   網站上任一個頁面
//   ^&官方公告|https://…&^       外部網址
//
// 連結種類從後台設定 admin-config.js 來：每張表的 markupKind（種類名稱）＋ viewUrl（在網站上看）。
// 新增資料頁時，在後台設定那張表加上 markupKind 就能用。
// 種類打錯時不會出現壞掉的連結，只會變成亮度提示（後台預覽會提醒）。

import { TABLE_CONFIGS } from '/mo_data/js/admin-config.js'
export { stripMarkup } from '/mo_data/js/markup-text.js'

const MARK_RE = /\^&([\s\S]*?)&\^/g
const escAttr = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// 種類名稱 → { table, url(目標名稱) }
export const LINK_KINDS = (() => {
  const kinds = {}
  Object.values(TABLE_CONFIGS).forEach((cfg) => {
    if (!cfg || !cfg.markupKind || typeof cfg.viewUrl !== 'function') return
    const names = Array.isArray(cfg.markupKind) ? cfg.markupKind : [cfg.markupKind]
    // viewUrl 讀哪個欄位都給目標名稱，就能得到「打開這一筆」的網址
    const url = (target) => {
      try {
        return cfg.viewUrl(new Proxy({}, { get: (_, k) => (typeof k === 'string' ? target : undefined) })) || ''
      } catch (e) { return '' }
    }
    // 名稱欄位：viewUrl 第一個讀到的欄位（後台預覽用它檢查「找不到這一筆」）
    let col = null
    try { cfg.viewUrl(new Proxy({}, { get: (_, k) => { if (typeof k === 'string' && !col) col = k; return 'x' } })) } catch (e) { /* 略過 */ }
    names.forEach((n) => { if (!kinds[n]) kinds[n] = { table: cfg.tableName, col, url } })
  })
  kinds['系統'] = {
    table: 'game_systems',
    col: 'title',
    url: (target) => `/mo_data/sys/systems.html?title=${encodeURIComponent(target)}`,
  }
  // NPC 沒有自己的頁面：打開所在地圖並標出位置。目標寫「名稱@地圖」指定地圖（同名 NPC 用），
  // 只寫名稱時地圖頁自己查 NPC 在哪張地圖
  kinds['NPC'] = {
    table: 'map_npcs',
    col: 'npc_name',
    url: (target) => {
      const at = target.lastIndexOf('@')
      const name = (at > 0 ? target.slice(0, at) : target).trim()
      const map = at > 0 ? target.slice(at + 1).trim() : ''
      return `/mo_data/map/map.html?${map ? `map=${encodeURIComponent(map)}&` : ''}npc=${encodeURIComponent(name)}`
    },
  }
  return kinds
})()

export const EFFECT_KINDS = ['亮', '色', '彈窗']

// 拆開一個標記的內容 → { text, kind, target, url, external, unknown }
export function parseMark(inner, defaultKind) {
  const raw = String(inner)
  let text = raw
  let spec = ''
  const bar = raw.lastIndexOf('|')
  if (bar > 0) {
    const tail = raw.slice(bar + 1).trim()
    // 只有後面真的是種類、頁面或網址才當成指定，不然「|」就是內容的一部分
    const kindName = tail.split(/[:：]/)[0].trim()
    if (/^https?:\/\//i.test(tail) || EFFECT_KINDS.includes(kindName) || LINK_KINDS[kindName] || kindName === '頁') {
      text = raw.slice(0, bar)
      spec = tail
    } else if (/^[\u4e00-\u9fffA-Za-z]{1,6}([:：].*)?$/.test(tail)) {
      // 看起來是種類但對不到（打錯字）
      return { text: raw.slice(0, bar), kind: '亮', unknown: tail }
    }
  }
  text = text.trim()

  if (!spec) {
    const kind = defaultKind || '色'
    if (kind === '系統') {
      const target = text.replace(/^系統\s*[>＞]\s*/, '')
      return { text, kind, target, url: LINK_KINDS['系統'].url(target) }
    }
    return { text, kind }
  }
  if (/^https?:\/\//i.test(spec)) return { text, kind: '網址', url: spec, external: true }

  const m = spec.match(/^([^:：]+)(?:[:：]([\s\S]*))?$/)
  const kind = m[1].trim()
  const target = (m[2] || '').trim() || text.replace(/^系統\s*[>＞]\s*/, '')
  if (EFFECT_KINDS.includes(kind)) return { text, kind }
  if (kind === '頁') return { text, kind, target, url: `/mo_data/${target.replace(/^\/?(mo_data\/)?/, '')}` }
  const def = LINK_KINDS[kind]
  const url = def && def.url(target)
  if (!url) return { text, kind: '亮', unknown: spec }
  return { text, kind, target, url, table: def.table }
}

// 把整段文字裡的標記換成 HTML（其他文字照原樣，換行由呼叫的頁面自己處理）
// options.defaultKind：沒寫種類時的效果
// options.modal：這裡能打開「詳細效果」視窗（武器、防具、飾品的清單）。沒開的地方彈窗標記顯示成亮度提示，
//                不會出現看起來能點、點了卻沒反應的字
export function renderMarkup(text, options = {}) {
  if (text === null || text === undefined) return ''
  return String(text).replace(MARK_RE, (_, inner) => markHtml(parseMark(inner, options.defaultKind), options))
}

// 和 renderMarkup 一樣，但標記以外的文字先跳脫（給原本用 esc() 輸出純文字的頁面用）
export function renderMarkupEscaped(text, options = {}) {
  if (text === null || text === undefined) return ''
  const s = String(text)
  let out = ''
  let last = 0
  for (const m of s.matchAll(MARK_RE)) {
    out += escAttr(s.slice(last, m.index))
    out += renderMarkup(m[0].replace(/</g, '&lt;').replace(/>/g, '&gt;'), options)
    last = m.index + m[0].length
  }
  return out + escAttr(s.slice(last))
}

function markHtml(p, options) {
  const text = p.text
  switch (p.kind) {
    case '色':
      return `<span class="colored-text">${text}</span>`
    case '亮':
      return `<span class="mo-mk-hl"${p.unknown ? ` data-mk-unknown="${escAttr(p.unknown)}"` : ''}>${text}</span>`
    case '彈窗':
      if (!options.modal) return `<span class="mo-mk-hl">${text}</span>`
      return `<span class="keyword-link mo-mk-modal" role="button" tabindex="0" data-mk-modal="${escAttr(text)}">${text}</span>`
    default:
      return `<a class="hero-link mo-mk-link" href="${escAttr(p.url)}"${p.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`
  }
}

// 彈窗標記：點一下（或按 Enter／空白鍵）呼叫 onModal(名稱, 元素)；連結點了不要觸發表格列的點擊
export function bindMarkup(root, { onModal } = {}) {
  if (!root) return
  root.querySelectorAll('.mo-mk-modal').forEach((el) => {
    const fire = (e) => {
      e.stopPropagation()
      e.preventDefault()
      if (onModal) onModal(el.dataset.mkModal || el.textContent, el)
    }
    el.addEventListener('click', fire)
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fire(e) })
  })
  root.querySelectorAll('.mo-mk-link').forEach((a) => a.addEventListener('click', (e) => e.stopPropagation()))
}

// 搜尋關鍵字標亮：只動文字，不動 HTML 標籤（避免把連結網址也標進去）
export function highlightHtml(html, keyword, cls = 'highlight') {
  const kw = String(keyword || '').trim()
  if (!kw) return html
  const re = new RegExp(`(${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
  return String(html).split(/(<[^>]+>)/).map((part) => (part.startsWith('<') ? part : part.replace(re, `<span class="${cls}">$1</span>`))).join('')
}
