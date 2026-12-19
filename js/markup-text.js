// markup-text.js — 把特殊標記 ^&…&^ 拿掉，只留顯示文字（摘要、搜尋、預覽框用）
// 很小、不載入後台設定；要把標記變成顏色、彈窗、連結請用 markup.js 的 renderMarkup。
//   ^&99個茯苓|道具:茯苓&^ → 99個茯苓
//   ^&備戰效果&^ → 備戰效果

const MARK_RE = /\^&([\s\S]*?)&\^/g
// 「|」後面像種類（1–6 個字，可再接 :目標）、頁面或網址，才當成標記設定拿掉
const SPEC_RE = /^(https?:\/\/\S+|[\u4e00-\u9fffA-Za-z]{1,6}([:：][\s\S]*)?)$/i

export function markText(inner) {
  const raw = String(inner)
  const bar = raw.lastIndexOf('|')
  if (bar > 0 && SPEC_RE.test(raw.slice(bar + 1).trim())) return raw.slice(0, bar).trim()
  return raw
}

export function stripMarkup(text) {
  if (text === null || text === undefined) return ''
  return String(text).replace(MARK_RE, (_, inner) => markText(inner))
}
