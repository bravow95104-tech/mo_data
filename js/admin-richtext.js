// admin-richtext.js — 後台文章編輯器（遊戲系統內文等 type: 'richtext' 欄位）
//
// 用 Jodit（MIT，從 jsDelivr 載入）把 <textarea data-rich> 變成圖文編輯器：
// 標題、粗體、清單、表格、連結、圖片、注意框，也能切到「原始碼」直接改 HTML。
// 存檔還是讀原本的 textarea（後台存檔流程不用改）；CDN 載不到時就留著 textarea 直接打 HTML。

const JODIT_VER = '4.22.3'
const JODIT_JS = `https://cdn.jsdelivr.net/npm/jodit@${JODIT_VER}/es2021/jodit.min.js`
const JODIT_CSS = `https://cdn.jsdelivr.net/npm/jodit@${JODIT_VER}/es2021/jodit.min.css`

let loading = null
function loadJodit() {
  if (window.Jodit) return Promise.resolve(window.Jodit)
  if (loading) return loading
  loading = new Promise((resolve, reject) => {
    const css = document.createElement('link')
    css.rel = 'stylesheet'
    css.href = JODIT_CSS
    document.head.appendChild(css)
    const s = document.createElement('script')
    s.src = JODIT_JS
    s.onload = () => (window.Jodit ? resolve(window.Jodit) : reject(new Error('Jodit 沒有載入')))
    s.onerror = () => reject(new Error('編輯器載入失敗'))
    document.head.appendChild(s)
  })
  loading.catch(() => { loading = null })
  return loading
}

// 編輯區裡的樣式，盡量接近網站上看到的樣子
const EDITOR_CSS = `
.rich-wrap .jodit-wysiwyg { font-size: 15px; line-height: 1.8; color: #1e293b; }
.rich-wrap .jodit-wysiwyg h2 { font-size: 1.5em; color: #2563eb; border-bottom: 2px solid #bfdbfe; padding-bottom: 6px; margin: 0.6em 0; }
.rich-wrap .jodit-wysiwyg h3 { font-size: 1.15em; color: #2563eb; border-left: 4px solid #3b82f6; background: #eff6ff; padding: 4px 12px; margin: 1em 0 0.5em; border-radius: 0 6px 6px 0; }
.rich-wrap .jodit-wysiwyg h4 { font-size: 1.02em; border-left: 3px solid #3b82f6; padding: 2px 10px; margin: 0.8em 0 0.4em; background: linear-gradient(90deg,#dbeafe,transparent); display: inline-block; }
.rich-wrap .jodit-wysiwyg table { border-collapse: collapse; width: 100%; margin: 10px 0; }
.rich-wrap .jodit-wysiwyg th, .rich-wrap .jodit-wysiwyg td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: center; min-width: 40px; }
.rich-wrap .jodit-wysiwyg th { background: #e0ecff; color: #1d4ed8; }
.rich-wrap .jodit-wysiwyg .note-text { border-left: 4px solid #f5c26b; background: #fff8e6; padding: 8px 12px; border-radius: 6px; margin: 8px 0; }
.rich-wrap .jodit-wysiwyg figure { margin: 10px 0; text-align: center; }
.rich-wrap .jodit-wysiwyg figure img, .rich-wrap .jodit-wysiwyg img { max-width: 100%; }
.rich-wrap .jodit-wysiwyg figcaption { font-size: 0.85em; color: #64748b; }
.rich-wrap .rich-tip { font-size: 12px; color: #64748b; margin-top: 4px; }
`

const escAttr = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const editors = []

export function destroyRichEditors() {
  while (editors.length) {
    const e = editors.pop()
    try { e.destruct() } catch (err) { /* 已經被移除就算了 */ }
  }
}

export async function initRichEditors(container = document) {
  destroyRichEditors()
  const areas = [...container.querySelectorAll('textarea[data-rich]')]
  if (!areas.length) return
  let Jodit
  try {
    Jodit = await loadJodit()
  } catch (err) {
    areas.forEach((ta) => {
      ta.rows = 20
      const tip = document.createElement('small')
      tip.className = 'field-hint'
      tip.textContent = '⚠ 圖文編輯器載入失敗（網路問題），可以先直接在這裡改 HTML。'
      ta.after(tip)
    })
    return
  }
  if (!document.getElementById('rich-editor-css')) {
    const st = document.createElement('style')
    st.id = 'rich-editor-css'
    st.textContent = EDITOR_CSS
    document.head.appendChild(st)
  }

  areas.forEach((ta) => {
    if (!ta.isConnected) return
    const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
    const wrap = document.createElement('div')
    wrap.className = 'rich-wrap'
    const host = document.createElement('div')
    wrap.appendChild(host)
    const tip = document.createElement('div')
    tip.className = 'rich-tip'
    tip.textContent = '表格：游標放在表格裡會出現加列、加欄、刪除的按鈕。「</>」可以切換成原始 HTML。圖片路徑例：/mo_data/pic/sys/資料夾/檔名.png'
    wrap.appendChild(tip)
    ta.style.display = 'none'
    ta.after(wrap)

    let lock = false
    const editor = Jodit.make(host, {
      language: 'zh_tw',
      height: 560,
      minHeight: 300,
      toolbarAdaptive: false,
      toolbarSticky: true,
      iframe: false,
      showCharsCounter: false,
      showWordsCounter: false,
      showXPathInStatusbar: false,
      askBeforePasteHTML: false,
      askBeforePasteFromWord: false,
      defaultActionOnPaste: 'insert_clear_html',
      beautifyHTML: false,
      sourceEditor: 'area',
      enter: 'p',
      cleanHTML: { removeEmptyElements: false, fillEmptyParagraph: false, replaceNBSP: false },
      controls: {
        // atom：只留這四種，不要 Jodit 內建的 標題1／引文／程式碼（網站沒有那些樣式）
        paragraph: {
          list: Jodit.atom({ p: '一般文字', h2: '大標題（頁面標題）', h3: '段落標題', h4: '小標題' }),
        },
      },
      buttons: [
        'source', '|',
        'paragraph', 'bold', 'italic', 'underline', 'strikethrough', 'brush', '|',
        'ul', 'ol', 'align', '|',
        'table', 'link',
        {
          name: 'siteImage',
          iconURL: '',
          text: '🖼 圖片',
          tooltip: '插入圖片（含圖說）',
          exec: (ed) => {
            const src = prompt('圖片網址或路徑（例：/mo_data/pic/sys/pass/通行證NPC.png）')
            if (!src) return
            const cap = prompt('圖說（可留空，例：▲ 通行證前輩 NPC 位置）') || ''
            ed.s.insertHTML(`<figure><img src="${escAttr(src)}" class="system-img" alt="${escAttr(cap.replace(/^▲\s*/, ''))}">${cap ? `<figcaption>${escAttr(cap)}</figcaption>` : ''}</figure><p><br></p>`)
          },
        },
        {
          name: 'noteBox',
          iconURL: '',
          text: '📌 注意框',
          tooltip: '插入黃色注意框（選取文字再按會把文字放進去）',
          exec: (ed) => {
            const sel = ed.s.html || '在這裡輸入說明'
            ed.s.insertHTML(`<div class="note-text">${sel}</div><p><br></p>`)
          },
        },
        'hr', '|', 'undo', 'redo', 'eraser', 'fullsize',
      ],
    })
    editor.value = proto.get.call(ta)
    editor.events.on('change', (v) => {
      if (lock) return
      proto.set.call(ta, v)
      // 按工具列（插表格、加圖片）也算有改，讓後台記得「未存檔」和草稿
      ta.dispatchEvent(new Event('input', { bubbles: true }))
    })
    // 後台填表（fillForm → el.value = …）時同步進編輯器
    Object.defineProperty(ta, 'value', {
      configurable: true,
      get() { return proto.get.call(ta) },
      set(v) {
        proto.set.call(ta, v)
        lock = true
        try { editor.value = v ?? '' } finally { lock = false }
      },
    })
    editors.push(editor)
  })
}
