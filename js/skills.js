import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'


// 提示訊息：用全站的 MoToast，沒有的話退回 alert
const notify = (msg) => (window.MoToast ? window.MoToast.show(msg, 'warn') : window.alert(msg))

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

// 狀態管理
let allSkills = []
let allocatedPoints = {}
let maxPoints = 200        // 動態計算出來的總點數上限 (預設 200)
let remainingPoints = 200  // 剩餘可點點數
let currentJob = '' 
let currentParentJobId = ''
let currentTab = ''
let currentTabSkills = []
let currentBranches = []   // 目前頁籤裡要畫成分岔的技能組

// DOM 快取
const tabsContainer = document.getElementById('tabsContainer')
const jobSelect = document.getElementById('jobSelect')
const treeContainer = document.getElementById('treeContainer')
const remainingPointsEl = document.getElementById('remainingPoints')
const resetBtn = document.getElementById('resetBtn')
const tooltip = document.getElementById('tooltip')
const usedPointsEl = document.getElementById('usedPoints')
const baseJobPointsTextEl = document.getElementById('baseJobPointsText') // 若有加子標籤的話

async function init() {
  await fetchJobs()
  await fetchSkills(currentJob)
  calculateMaxPoints() // 👈 補上這行，讓初始化時自動計算轉生/極限點數
  bindEvents()
}

// 1. 撈取下拉選單 (排除 _adv_common 這些內部用的共用類別)
async function fetchJobs() {
  const { data } = await supabase
    .from('job_classes')
    .select('*')
    .order('sort_id', { ascending: true })
    .order('job_tier', { ascending: true })

  if (!data || data.length === 0) return

  // 過濾掉 id 結尾包含 _adv_common 的項目，只留真正能選的職業
  const selectableJobs = data.filter(j => !j.id.endsWith('_adv_common'))

  jobSelect.innerHTML = selectableJobs
    .map(j => `<option value="${j.id}">${j.job_tier === 1 ? '[基礎] ' : '[轉職] '}${j.name}</option>`)
    .join('')

  currentJob = selectableJobs[0].id
  jobSelect.value = currentJob
}

// 2. 撈取技能 (動態對應 parent_id 的共用技能)
async function fetchSkills(jobId) {
  if (!jobId) return

  // 1. 撈取當前選擇職業的詳細資訊
  const { data: jobData } = await supabase
    .from('job_classes')
    .select('*')
    .eq('id', jobId)
    .single()

  if (!jobData) return

  let targetJobIds = []

  // 2. 判斷是否為轉職後 (job_tier === 2)
  if (jobData.job_tier === 2) {
    // 取得基礎職 ID (例如 sorcerer)
    const parentJobId = jobData.parent_id 
    currentParentJobId = parentJobId
    
    // 動態拼出對應的進階共用 ID (例如 sorcerer_adv_common)
    const commonJobId = `${parentJobId}_adv_common`
    
    // 撈取：[基礎職, 當前轉職, 對應的進階共用]
    targetJobIds = [parentJobId, jobId, commonJobId, 'global_adv_common']
  } else {
    // 基礎職 (job_tier === 1，例如 sorcerer)：只撈取自己！
    currentParentJobId = jobId
    targetJobIds = [jobId]
  }


  // 3. 查詢 Supabase 技能表
  const { data } = await supabase
    .from('skills')
    .select(`*,skill_levels (*)`)
    .in('job_id', targetJobIds)

  if (data) {
    allSkills = data
    currentTab = '' // 重置頁籤
    renderTabs()
    renderTabTree()
  }
}

// 🆕 計算當前最大點數上限
function calculateMaxPoints() {
  const rebirthSelect = document.getElementById('rebirthSelect')
  const limitLevelCheck = document.getElementById('limitLevelCheck')
  const limitExtraPointsInput = document.getElementById('limitExtraPoints')
  const skipBaseJobCheck = document.getElementById('skipBaseJobCheck')

  // 🚀 新增：取得極限突破額外點數 (限制在 0~25 之間，防呆處理)
  let extraPoints = 0
  if (limitExtraPointsInput) {
    extraPoints = parseInt(limitExtraPointsInput.value, 10) || 0
    if (extraPoints < 0) extraPoints = 0
    if (extraPoints > 25) {
      extraPoints = 25
      limitExtraPointsInput.value = 25
    }
  }

  // 🔥 關鍵新增：只要「勾選極限等級」或「輸入突破點數 > 0」，自動強制將轉生選單切換為 3 次
  if (rebirthSelect) {
    const isLimitChecked = limitLevelCheck && limitLevelCheck.checked
    const hasExtraPoints = extraPoints > 0

    if (isLimitChecked || hasExtraPoints) {
      rebirthSelect.value = "3"
    }
  }

  const rebirthPoints = rebirthSelect ? parseInt(rebirthSelect.value, 10) * 10 : 0
  const limitPoints = (limitLevelCheck && limitLevelCheck.checked) ? 10 : 0

  // 基礎 200 + 轉生點數 (0~30) + 極限點數 (0 或 10) + 極限突破額外點數 (0~25)
  maxPoints = 200 + rebirthPoints + limitPoints + extraPoints

  // 計算目前已經投資了多少點
  const usedPoints = Object.values(allocatedPoints).reduce((sum, pts) => sum + pts, 0)

  // 如果勾選了「自動扣除 120 點」，扣除點數需加上 120
  const autoDeductPoints = (skipBaseJobCheck && skipBaseJobCheck.checked) ? 120 : 0

  // 更新剩餘點數
  remainingPoints = maxPoints - usedPoints - autoDeductPoints

  // 防呆：如果調低點數導致剩餘點數變成負數
  if (remainingPoints < 0) {
    notify('剩餘點數不足（可能點數上限降低或點數不足 120 點），請調整配點！')
  }

  // 更新 DOM 總點數顯示
  const totalMaxPointsEl = document.getElementById('totalMaxPoints')
  if (totalMaxPointsEl) totalMaxPointsEl.innerText = maxPoints

  // 重新渲染介面與按鈕狀態
  renderTabTree()
}

// 動態渲染技能頁籤 (Tabs)
function renderTabs() {
  if (!tabsContainer || !allSkills || allSkills.length === 0) return

  // 1. 從當前職業的所有技能中，收集出不重複的 skill_type 列表
  const rawTypes = [...new Set(allSkills.map(s => s.skill_type || '通用'))]

  // 2. 頁籤排序邏輯 (可依遊戲習慣自訂順序)
  const typeOrder = [
  // 基礎職系
  '武技', '強化技', '五行', '咒術', '恢復技', '霧擊技', '箭技', '體技',
  
  // 五行細分
  '金', '木', '水', '火', '土',

  // 轉職二轉進階系 (戰士/刺客/弓手/巧匠系)
  '御武術', '神武術', '斬刀技', '兵法學', '霸槍法', 
  '神射術', '機關術', '裝甲術', '影體術', '暗殺術',

  // 轉職二轉進階系 (術士/策士/風水/藥師系)
  '靈行術', '活祭', '血魔術', '法寶', '仙靈術', 
  '符打術', '天壇術', '遁甲學', '元武術', '真道學', 
  '天醫術', '秘藥學', '經絡學', '蠱毒術', '毒霧術',

  // 共用 / 合體
  '合體技'
]
  const categories = rawTypes.sort((a, b) => {
    const idxA = typeOrder.indexOf(a)
    const idxB = typeOrder.indexOf(b)
    if (idxA !== -1 && idxB !== -1) return idxA - idxB
    if (idxA !== -1) return -1
    if (idxB !== -1) return 1
    return a.localeCompare(b, 'zh-TW')
  })

  // 3. 如果預設當前頁籤為空，或是當前頁籤不在該職業的分類裡，預設選第一個
  if (!currentTab || !categories.includes(currentTab)) {
    currentTab = categories[0]
  }

  // 4. 渲染 HTML 頁籤按鈕
  tabsContainer.innerHTML = categories
    .map(type => `
      <button class="tab-btn ${type === currentTab ? 'active' : ''}" data-type="${type}">
        ${type}
      </button>
    `)
    .join('')
}

// 渲染技能樹 (含 DOM 實體座標精準算線)
function renderTabTree() {
    // 1. 計算點數
  const totalUsed = maxPoints - remainingPoints // 總已點點數

  // 抓取「自動扣除 120 點」的 Checkbox 狀態
  const skipBaseJobCheck = document.getElementById('skipBaseJobCheck')
  const isSkipped = skipBaseJobCheck && skipBaseJobCheck.checked

  // 計算「基礎職業」實際分配的點數
  let rawBaseJobUsed = 0
  allSkills.forEach(s => {
    if (s.job_id === currentParentJobId) {
      rawBaseJobUsed += (allocatedPoints[s.id] || 0)
    }
  })

  // 🔥 若勾選「自動扣除 120 點」，顯示數值直接採 120 點算；否則呈現實際配點數
  const baseJobUsed = isSkipped ? 120 : rawBaseJobUsed

  // 2. 更新 DOM 顯示
  if (remainingPointsEl) remainingPointsEl.innerText = remainingPoints
  if (usedPointsEl) usedPointsEl.innerText = totalUsed
  
  if (baseJobPointsTextEl) {
    baseJobPointsTextEl.innerText = `(基礎: ${baseJobUsed}/120)`
    
    // 只要滿 120 點（包含自動扣除達標），即轉為高亮綠色
    // 顏色交給 CSS（深色、淺色主題各自設定），這裡只標記是否達標
    baseJobPointsTextEl.classList.toggle('is-met', baseJobUsed >= 120)
  }

  if (remainingPointsEl) remainingPointsEl.innerText = remainingPoints

currentTabSkills = allSkills.filter(s => (s.skill_type || '通用') === currentTab)
  
  const defaultIcon = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='54' height='54'><rect width='45' height='45' fill='%23ffd369'/><text x='50%' y='55%' dominant-baseline='middle' text-anchor='middle' font-size='10' font-weight='bold'>SKILL</text></svg>"
  // 這個頁籤的技能樹有幾欄：手機版依欄數縮小，整棵樹才放得進外框（樣式在 skills.css）
  const treeCols = Math.max(2, ...currentTabSkills.map(s => Number(s.grid_x ?? s.x ?? 1) || 1))
  const treeColsClass = treeCols >= 4 ? 'is-multi is-wide' : treeCols === 3 ? 'is-multi' : ''

  // 同一個前置技能、排在旁邊同一欄的多個技能（例如合體技右邊的五個專精）：用分岔線連
  currentBranches = findBranches(currentTabSkills)
  const branchIds = new Set(currentBranches.flatMap(b => b.children.map(s => s.id)))

  // 1. 先繪製 HTML 結構
  treeContainer.innerHTML = `
    <div class="skill-tree-wrapper" style="position: relative;">
      <!-- 🔥 將 SVG ID 統一改為 skillLinesSvg -->
      <svg class="tree-svg-layer" id="skillLinesSvg" style="position: absolute; top:0; left:0; width:100%; height:100%; pointer-events:none; z-index:1;">
      </svg>

      <!-- 技能網格層 -->
      <div class="skill-tree-grid ${treeColsClass}" id="skillGrid" style="position: relative; z-index: 2; --tree-cols: ${treeCols};">
        ${currentTabSkills.map(skill => {
          const level = allocatedPoints[skill.id] || 0
          const maxLevel = skill.max_level || 10
          
          // 判斷前置技能是否未達標 (僅作為樣式輔助，不再鎖死按鈕)
          let isReqNotMet = false
          if (skill.req_skill_id) {
            const reqLevel = allocatedPoints[skill.req_skill_id] || 0
            if (reqLevel < skill.req_skill_level) isReqNotMet = true
          }

          const x = skill.grid_x ?? skill.x ?? 1
          const y = skill.grid_y ?? skill.y ?? 1

          return `
            <div class="grid-skill-node ${isReqNotMet ? 'not-met' : ''} ${branchIds.has(skill.id) ? 'is-branch' : ''}" 
                 id="node-${skill.id}"
                 data-x="${x}" data-y="${y}"
                 style="grid-column: ${x}; grid-row: ${y};">
              
              <div class="node-icon-box" data-id="${skill.id}">
                <img src="/mo_data/pic/skills/${skill.name}.png" 
       alt="${skill.name}" 
       onerror="this.onerror=null; this.src='${defaultIcon}';">
              </div>

              <div class="node-status-line">
                <button class="btn-step btn-minus ${level <= 0 ? 'disabled' : ''}" 
                        data-action="minus" data-id="${skill.id}">-</button>
                        
                <span class="level-text">${level}/${maxLevel}</span>

                <!-- 🔥 這裡把 isLocked 拿掉！只要滿級或點數為 0 才禁用 -->
                <button class="btn-step btn-add ${level >= maxLevel || remainingPoints <= 0 ? 'disabled' : ''}" 
                        data-action="plus" data-id="${skill.id}">+</button>
              </div>
              
            </div>
          `
        }).join('')}
      </div>
    </div>
  `

  // 2. 渲染完成後，動態量測 DOM 節點的真實座標並繪製 SVG
  requestAnimationFrame(() => {
  requestAnimationFrame(drawLines)
})
}

// 找出分岔的技能組：同一個前置技能、不在它正下方、排在同一欄的有兩個以上
// （一個一個畫直角線會疊成一直線，看起來像要一個接一個點）
function findBranches(skills) {
  const colOf = s => Number(s.grid_x ?? s.x ?? 1)
  const groups = new Map()
  skills.forEach(child => {
    const parent = skills.find(s => s.id === child.req_skill_id)
    if (!parent || colOf(parent) === colOf(child)) return
    const key = `${parent.id}|${colOf(child)}`
    if (!groups.has(key)) groups.set(key, { parent, children: [] })
    groups.get(key).children.push(child)
  })
  return [...groups.values()].filter(g => g.children.length >= 2)
}

// 畫分岔線：從前置技能往下的線分出來，經過中間的直線，再用箭頭指到每個技能的旁邊
function drawBranch(svg, { parent, children }) {
  const boxOf = s => document.querySelector(`.node-icon-box[data-id="${s.id}"]`)
  const parentBox = boxOf(parent)
  const boxes = children.map(boxOf).filter(Boolean)
  if (!parentBox || !boxes.length) return

  const base = svg.getBoundingClientRect()
  const pRect = parentBox.getBoundingClientRect()
  const pill = parentBox.parentElement.querySelector('.node-status-line').getBoundingClientRect()
  const rects = boxes.map(b => b.getBoundingClientRect())
  const toRight = rects[0].left > pRect.left

  const px = pRect.left + pRect.width / 2 - base.left
  const joinY = pill.bottom + 20 - base.top
  const ends = rects.map(r => ({ x: (toRight ? r.left - 3 : r.right + 3) - base.left, y: r.top + r.height / 2 - base.top }))
  const trunkX = (px + rects[0].left + rects[0].width / 2 - base.left) / 2
  const ys = [joinY, ...ends.map(e => e.y)]

  createPath(svg, `M ${px} ${pRect.bottom - base.top} V ${joinY} H ${trunkX}`)
  createPath(svg, `M ${trunkX} ${Math.min(...ys)} V ${Math.max(...ys)}`)
  ends.forEach(e => createPath(svg, `M ${trunkX} ${e.y} H ${e.x}`, true))
}

// 動態繪製 SVG 畫線函數 (嚴格依據資料庫 req_skill_id 精準連線 + Console 除錯)
function drawLines() {
  const svg = document.getElementById('skillLinesSvg')
  if (!svg) return
  svg.innerHTML = '' // 清空舊線

  // 1. 抓取當前頁籤渲染的所有技能
  const activeSkills = currentTabSkills || []
  if (activeSkills.length === 0) return


  // 有分岔的技能樹（合體技）跟遊戲一樣加上箭頭
  const hasBranch = currentBranches.length > 0
  const branchIds = new Set(currentBranches.flatMap(b => b.children.map(s => s.id)))
  if (hasBranch) {
    svg.innerHTML = '<defs><marker id="skillArrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M 0 0 L 8 4 L 0 8 z" fill="#d4af37"/></marker></defs>'
    currentBranches.forEach(b => drawBranch(svg, b))
  }

  activeSkills.forEach(childSkill => {
    if (branchIds.has(childSkill.id)) return // 已經用分岔線畫了

    // 🔥 優先抓取資料庫的 req_skill_id，若無則降級抓 parent_id
    const parentId = childSkill.req_skill_id || childSkill.parent_id

    // 如果沒有前置技能 (例如健身術)，直接跳過不畫線
    if (!parentId) return

    // 尋找子技能與父技能在 DOM 上的圖示方塊 (.node-icon-box)
    const childBox = document.querySelector(`.node-icon-box[data-id="${childSkill.id}"]`)
    const parentBox = document.querySelector(`.node-icon-box[data-id="${parentId}"]`)

    // 🛑 除錯檢查：如果找不到父技能 DOM 節點 (可能是跨頁籤了，或是 ID 拼錯)
    if (!parentBox) {
      console.warn(`⚠️ 技能【${childSkill.name}】(ID: ${childSkill.id}) 的前置技能 ID 為【${parentId}】，但畫面上找不到該父技能！(可能在不同頁籤)`)
      return
    }

    if (!childBox) return

    const containerRect = svg.getBoundingClientRect()
    const cRect = childBox.getBoundingClientRect()
    const pRect = parentBox.getBoundingClientRect()

    // 子技能：圖片正上方中央 (終點)
    const cx = cRect.left + cRect.width / 2 - containerRect.left
    const cy = cRect.top - containerRect.top

    // 父技能：圖片正下方中央 (起點)
    const px = pRect.left + pRect.width / 2 - containerRect.left
    const py = pRect.bottom - containerRect.top


    // --- 根據座標繪製天外原版 L 型/直線 ---
    
    // A. 上下垂直對齊 (X 軸幾乎重合) -> 繪製直線
    if (Math.abs(px - cx) < 8) {
      createLine(svg, px, py, cx, hasBranch ? cy - 3 : cy, hasBranch)
    } 
    // B. X 軸錯開 -> 從父技能直角橫拉 (H)，再垂直直衝子技能頭頂 (V)
    else {
      const pathD = `M ${px} ${py} H ${cx} V ${cy}`
      createPath(svg, pathD)
    }
  })
}

// 輔助函式：創建 SVG Path
function createPath(svg, d, arrow = false) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  path.setAttribute('stroke', '#d4af37') // 金色線條
  path.setAttribute('stroke-width', '2')
  path.setAttribute('fill', 'none')
  if (arrow) path.setAttribute('marker-end', 'url(#skillArrow)')
  svg.appendChild(path)
}

// 輔助函式：創建直線
function createLine(svg, x1, y1, x2, y2, arrow = false) {
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
  line.setAttribute('x1', x1)
  line.setAttribute('y1', y1)
  line.setAttribute('x2', x2)
  line.setAttribute('y2', y2)
  line.setAttribute('stroke', '#d4af37')
  line.setAttribute('stroke-width', '2')
  if (arrow) line.setAttribute('marker-end', 'url(#skillArrow)')
  svg.appendChild(line)
}

// 是否勾選「自動扣除 120 點」
function isBaseJobSkipped() {
  const el = document.getElementById('skipBaseJobCheck')
  return !!(el && el.checked)
}

// 基礎職業目前點了幾點
function baseJobPoints() {
  return allSkills.reduce((sum, s) => sum + (s.job_id === currentParentJobId ? (allocatedPoints[s.id] || 0) : 0), 0)
}

// 是否已經點了轉職技能 (含轉職通用)
function hasAdvPoints() {
  return allSkills.some(s => s.job_id !== currentParentJobId && (allocatedPoints[s.id] || 0) > 0)
}

// 退點前檢查：退了會讓已點的技能不符合條件時，回傳提示文字；可以退就回傳空字串
function refundBlockReason(skill, newLevel) {
  // A. 後面的技能還需要這個技能的等級
  const dependents = allSkills.filter(s =>
    s.req_skill_id === skill.id &&
    (allocatedPoints[s.id] || 0) > 0 &&
    newLevel < (s.req_skill_level || 1)
  )
  if (dependents.length) {
    const needs = dependents.map(s => `「${s.name}」需要「${skill.name}」${s.req_skill_level || 1} 級`).join('、')
    return `不能退點！${needs}，請先退掉${dependents.map(s => `「${s.name}」`).join('、')}。`
  }

  // B. 轉職技能需要基礎職業滿 120 點
  if (skill.job_id === currentParentJobId && !isBaseJobSkipped() && hasAdvPoints() && baseJobPoints() - 1 < 120) {
    return '不能退點！已經點了轉職技能，基礎職業技能要保持滿 120 點。請先退掉轉職技能，或勾選「自動扣除 120 點技能點」。'
  }
  return ''
}

// 點數加減邏輯 (含跨職業自動前置補點)
function updatePoint(skillId, delta) {
  const skill = allSkills.find(s => s.id === skillId)
  if (!skill) return

  const currentLevel = allocatedPoints[skillId] || 0
  const maxLevel = skill.max_level || 10
  const newLevel = currentLevel + delta

  // 1. 退點限制
  if (newLevel < 0) return
  if (delta < 0) {
    const reason = refundBlockReason(skill, newLevel)
    if (reason) {
      notify(reason)
      return
    }
  }

  // 2. 單技能上限
  if (delta > 0 && newLevel > maxLevel) return

  // 3. 🔥 加點時的「自動前置補點」與「轉職門檻」檢查
  if (delta > 0) {
    const requiredAdds = {}

    // 遞迴收集所有未達標的前置技能 (可跨基礎/轉職)
    function collectPrereqs(targetSkillId) {
      const target = allSkills.find(s => s.id === targetSkillId)
      if (!target || !target.req_skill_id) return

      const parentId = target.req_skill_id
      const minReqLevel = target.req_skill_level || 1
      const currentParentLevel = (allocatedPoints[parentId] || 0) + (requiredAdds[parentId] || 0)

      if (currentParentLevel < minReqLevel) {
        const needed = minReqLevel - currentParentLevel
        requiredAdds[parentId] = (requiredAdds[parentId] || 0) + needed
      }

      collectPrereqs(parentId)
    }

    collectPrereqs(skillId)

    // 計算完成此技能與所有前置補點共需幾點
    let totalNeededPoints = delta
    Object.values(requiredAdds).forEach(pts => totalNeededPoints += pts)

    // A. 剩餘總點數檢查
    if (remainingPoints < totalNeededPoints) {
      notify(`點數不足！完成此技能及其前置需求共需要 ${totalNeededPoints} 點（目前剩餘 ${remainingPoints} 點）。`)
      return
    }

    // B. 🔥 檢查點擊的是否為轉職技能 (含轉職通用)
    const isAdvSkill = skill.job_id !== currentParentJobId

    if (isAdvSkill) {
      // 檢查是否有勾選自動扣除 120 點
      const skipBaseJobCheck = document.getElementById('skipBaseJobCheck')
      const isSkipped = skipBaseJobCheck && skipBaseJobCheck.checked

      // 計算「基礎職業技能」在補完點後累積消耗了多少點
      let baseJobAllocated = 0
      allSkills.forEach(s => {
        if (s.job_id === currentParentJobId) {
          const currentPts = allocatedPoints[s.id] || 0
          const addPts = requiredAdds[s.id] || 0
          baseJobAllocated += (currentPts + addPts)
        }
      })

      // 🔥 既沒有點滿 120 點基礎技能，也沒有勾選「自動扣除 120 點」時才檔下！
      if (baseJobAllocated < 120 && !isSkipped) {
        notify(`無法點擊轉職技能！基礎職業技能累積需滿 120 點（目前僅 ${baseJobAllocated}/120 點），或請勾選「自動扣除 120 點技能點」。`)
        return
      }
    }

    // C. 執行自動補點
    for (const [reqId, pts] of Object.entries(requiredAdds)) {
      allocatedPoints[reqId] = (allocatedPoints[reqId] || 0) + pts
      remainingPoints -= pts
    }
  }

  // 4. 更新目標技能點數
  allocatedPoints[skillId] = newLevel
  remainingPoints -= delta

  // 5. 重新渲染
  renderTabTree()
}

function bindEvents() {
  // 1. 頁籤點擊事件[cite: 5]
  tabsContainer.addEventListener('click', e => {
    if (e.target.classList.contains('tab-btn')) {
      currentTab = e.target.dataset.type
      renderTabs()
      renderTabTree()
    }
  })

  // 2. 職業下拉選單改變[cite: 5]
  jobSelect.addEventListener('change', e => {
    currentJob = e.target.value
    allocatedPoints = {}
    calculateMaxPoints()
    fetchSkills(currentJob)
  })

  // 3. 重置按鈕[cite: 5]
  resetBtn.addEventListener('click', () => {
    allocatedPoints = {}
    calculateMaxPoints()
    renderTabTree()
  })

  // 4. 技能樹點擊 (+/-)[cite: 5]
  treeContainer.addEventListener('click', e => {
    const btn = e.target.closest('.btn-step')
    if (!btn || btn.classList.contains('disabled')) return
    
    const { action, id } = btn.dataset
    if (action === 'plus') updatePoint(id, 1)
    if (action === 'minus') updatePoint(id, -1)
  })

  // 5. Tooltip 滑鼠事件 (調整順序 + 當前級與下一級對比)
treeContainer.addEventListener('mouseover', e => {
  const iconBox = e.target.closest('.node-icon-box')
  if (!iconBox) return

  const skill = allSkills.find(s => s.id === iconBox.dataset.id)
  if (!skill || !tooltip) return

  // 1. 基本資訊 (名稱, 類型, 需求等級)
  document.getElementById('ttName').innerText = skill.name
  document.getElementById('ttType').innerText = `${skill.skill_type || '技能'} (${skill.activation_type || '主動'})`
  document.getElementById('ttReq').innerText = skill.req_character_level ? `需求角色等級: Lv.${skill.req_character_level}` : ''
  
  // 2. 取得等級狀態
  const currentLevel = allocatedPoints[skill.id] || 0
  const maxLevel = skill.max_level || 10
  
  // 3. 判斷輔助函式 (排除 null, undefined, '', 以及 0)
  const hasValue = (val) => {
    if (val === null || val === undefined || val === '') return false;
    // 轉成數字檢查，如果大於 0 才算有資料
    const num = Number(val);
    return !isNaN(num) && num > 0;
  }
  
  // 格式化數值的內部函式
  const formatStats = (lvlData) => {
    if (!lvlData) return ''
    const stats = []
    if (hasValue(lvlData.cooldown)) stats.push(`CD: ${lvlData.cooldown}秒`)
    if (hasValue(lvlData.mp_cost)) stats.push(`MP: ${lvlData.mp_cost}`)
    if (hasValue(lvlData.hp_cost)) stats.push(`HP: ${lvlData.hp_cost}`)
    if (hasValue(lvlData.power_rate)) stats.push(`威力: ${lvlData.power_rate}%`)
    return stats.join(' | ')
  }

  // --- A. 組合文字說明 ---
  const descText = skill.description || '暫無說明'

  // --- B. 組合當前等級效果 (亮藍色) ---
  let currentStatsHtml = ''
  if (currentLevel > 0) {
    const curInfo = skill.skill_levels?.find(l => l.level === currentLevel)
    const curStatsStr = formatStats(curInfo)
    if (curStatsStr) {
      currentStatsHtml = `<div style="color: #5cbeff; font-weight: bold; margin-top: 4px; font-size: 0.82rem;">[Lv.${currentLevel} 效果] ${curStatsStr}</div>`
    }
  }

  // --- C. 組合下一級效果預覽 (淡藍色/半透明) ---
  let nextStatsHtml = ''
  if (currentLevel < maxLevel) {
    const nextLevel = currentLevel + 1
    const nextInfo = skill.skill_levels?.find(l => l.level === nextLevel)
    const nextStatsStr = formatStats(nextInfo)
    
    if (nextStatsStr) {
      const labelText = currentLevel === 0 ? `[Lv.1 效果]` : `[下一級 Lv.${nextLevel}]`
      nextStatsHtml = `<div style="color: #8acaff; opacity: 0.8; font-size: 0.8rem; margin-top: 3px;">${labelText} ${nextStatsStr}</div>`
    }
  }

  // --- D. 緊湊串接 ---
  const hasAnyLevelData = currentStatsHtml || nextStatsHtml
  const bottomDivider = hasAnyLevelData ? '<hr class="tt-divider" style="margin: 6px 0; border: none; border-top: 1px solid #5c3a21;">' : ''

  document.getElementById('ttDesc').innerHTML = descText + bottomDivider + currentStatsHtml + nextStatsHtml

  tooltip.classList.remove('hidden')
  placeTooltip(e.clientX, e.clientY)
})

  // 說明框放在游標／手指旁邊，但不超出螢幕（手機螢幕窄，右邊放不下就往左放）
  function placeTooltip(x, y) {
    if (!tooltip) return
    const pad = 8
    const w = tooltip.offsetWidth
    const h = tooltip.offsetHeight
    let left = x + 15
    let top = y + 15
    if (left + w > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - w - pad)
    if (top + h > window.innerHeight - pad) top = Math.max(pad, y - h - 15)
    tooltip.style.left = `${left}px`
    tooltip.style.top = `${top}px`
  }

  treeContainer.addEventListener('mousemove', e => {
    if (tooltip && !tooltip.classList.contains('hidden')) {
      placeTooltip(e.clientX, e.clientY)
    }
  })

  // 手機：點技能圖示會觸發 mouseover 顯示說明；點畫面其他地方就收起來
  document.addEventListener('click', e => {
    if (tooltip && !e.target.closest('.node-icon-box')) tooltip.classList.add('hidden')
  })

  treeContainer.addEventListener('mouseout', e => {
    if (e.target.closest('.node-icon-box') && tooltip) {
      tooltip.classList.add('hidden')
    }
  })

  // 🆕 監聽轉生次數切換
  const rebirthSelect = document.getElementById('rebirthSelect')
  if (rebirthSelect) {
    rebirthSelect.addEventListener('change', () => {
      calculateMaxPoints()
    })
  }

  // 🆕 監聽極限等級勾選
  const limitLevelCheck = document.getElementById('limitLevelCheck')
  if (limitLevelCheck) {
    limitLevelCheck.addEventListener('change', () => {
      calculateMaxPoints()
    })
  }

  // 🆕 監聯「自動扣除 120 點」切換
  const skipBaseJobCheck = document.getElementById('skipBaseJobCheck')
  if (skipBaseJobCheck) {
    skipBaseJobCheck.addEventListener('change', () => {
      // 已經點了轉職技能、基礎職業又沒滿 120 點時，不能取消勾選
      if (!skipBaseJobCheck.checked && hasAdvPoints() && baseJobPoints() < 120) {
        skipBaseJobCheck.checked = true
        notify(`不能取消勾選！已經點了轉職技能，但基礎職業技能只有 ${baseJobPoints()}/120 點。請先退掉轉職技能，或把基礎職業點滿 120 點。`)
        return
      }
      calculateMaxPoints()
    })
  }

  // 🔥 6. 視窗縮放事件 (獨立放在最外層，只綁定一次！)
  window.addEventListener('resize', () => {
    requestAnimationFrame(drawLines)
  })

  // 🆕 監聽極限突破點數 (0~25) 輸入
const limitExtraPointsInput = document.getElementById('limitExtraPoints')
if (limitExtraPointsInput) {
  limitExtraPointsInput.addEventListener('input', (e) => {
    // 防呆：避免輸入空字串時被強制轉成 0 影響輸入
    if (e.target.value === '') return
    calculateMaxPoints()
  })

  limitExtraPointsInput.addEventListener('change', () => {
    // change 事件 (失焦時) 確保空值或非法值被修正為 0~25
    calculateMaxPoints()
  })
}
}

init()