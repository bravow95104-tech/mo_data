// js/admin-config.js

// 🧰 便利工具用的小工具：
//   ref: 'map' | 'monster' | 'zone'（zone 要加 refMap: 地圖欄位）→ 打字跳清單、打錯紅字提醒
//   suggest: 'heroes' | 'equipCard' | 'skillCard' | 'garbage' …（admin-suggest.js 的 SUGGEST_SOURCES）→ 用「、」分隔的多個名稱，打字跳清單
//   欄位 dupCheck: true → 沒有 suggest、但用「、」分隔多個名稱的欄位，同一格重複輸入時提醒（有 suggest 的會自動檢查）
//   image: (r) => [網址 或 [候選網址...]] → 表單上方圖片預覽、資料健檢檢查缺圖
//   viewUrl: (r) => 網址 → 表單左下「在網站上看」
//   PAGE_FLOWS（檔尾）：好幾頁要照順序填的流程，這些頁面的說明區塊會列出步驟、標出現在第幾步
//   filterField: 欄位 id → 列表上方「只看這個○○」下拉（地圖類的頁面會自動用地圖欄位）
//   polygonPicker: { mapField, pointsField } → 在地圖上畫分區
//   collapsedGroups: ['群組名'] → 這些群組在表單裡預設收合
//   欄位 bulkEdit: true → 必填的文字欄也可以批次修改（例如一次改整張表的名稱）
//   欄位 noToday: true → 日期欄新增時不要自動帶今天
//   欄位 listFromData: true → 文字欄附下拉清單（這張表現有的值），也可以打新的
//   rowLinks: [{ label, icon, page, set: {目標欄位: 這頁欄位}, single }] → 列表每列的直達按鈕
//   markupKind: '道具' → 說明欄寫 ^&茯苓|道具&^ 會連到這張表的那一筆（用 viewUrl 的網址）；寫法見 js/markup.js
//   derivedDrop: { col, fieldFirst } → 卡片「掉落」欄下面顯示區域掉落表查到的地圖、網站實際顯示哪個
//   colLabelsBy: { field, cols, map: { 值: [欄名...] } } → 欄位名稱跟著某一欄的值換（固定頁面表格）
const PIC = (dir, name, ext = '.png') => (name ? `/mo_data/pic/${dir}/${encodeURIComponent(String(name).trim())}${ext}` : null);
const PAGE = (path, params) => {
    const q = Object.entries(params || {}).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    return `/mo_data/${path}${q ? '?' + q : ''}`;
};
const splitNames = (v) => String(v || '').split(/[,，、\n]/).map(x => x.trim()).filter(Boolean);

export const TABLE_CONFIGS = {
    heroes: {
        title: '英雄清單',
        tableName: 'heroes',
        markupKind: '英雄', // 特殊標記 ^&名稱|英雄&^ 會連到這裡
        image: (r) => [PIC('heroes', r.name && r.name + '_正'), PIC('heroes', r.name && r.name + '_反')],
        viewUrl: (r) => r.name && PAGE('hero/heroes.html', { hero: r.name }),
        tableCols: ['英雄名稱', '對應光輝', '拜官', '屬性', '操作'],
        displayFields: ['name', 'glory', 'promotion', 'element'], // 表格顯示的欄位
        fields: [
            { id: 'name', label: '英雄名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'glory', label: '對應光輝', type: 'text', grid: 1 },
            { id: 'promotion', label: '拜官', type: 'text', grid: 1 , group: '基本數值'},
            { id: 'personality', label: '個性', type: 'text', grid: 1 , group: '基本數值'},
            { id: 'element', label: '屬性', type: 'select', options: ['火', '水', '木', '金', '土'], grid: 1 , group: '基本數值'},
            { id: 'str', label: '力量 (STR)', type: 'number', grid: 1 , group: '基本數值'},
            { id: 'int', label: '智慧 (INT)', type: 'number', grid: 1 , group: '基本數值'},
            { id: 'vit', label: '體質 (VIT)', type: 'number', grid: 1 , group: '基本數值'},
            { id: 'agi', label: '敏捷 (AGI)', type: 'number', grid: 1 , group: '基本數值'},
            { id: 'luk', label: '幸運 (LUK)', type: 'number', grid: 1 , group: '基本數值'},
            { id: 'aggression_before', label: '積極度(前)', type: 'number', grid: 1 , group: '基本數值'},
            { id: 'aggression_after', label: '積極度(後)', type: 'number', grid: 1 , group: '基本數值'},
            { id: 'equipment_new', label: '裝備卡(新專)', type: 'text', grid: 1 , group: '卡片', suggest: 'equipCard' },
            { id: 'equipment_old', label: '裝備卡(舊專)', type: 'text', grid: 1 , group: '卡片', suggest: 'equipCard' },
            { id: 'innate_skill', label: '天生技能(前)', type: 'text', grid: 1 , group: '技能'},
            { id: 'transformation_skill', label: '生變技能(後)', type: 'text', grid: 1 , group: '技能'},
            { id: 'player', label: '光輝掉落(玩家提供)', type: 'text', grid: 1 },
            { id: 'playerdata', label: '資訊提供者', type: 'text', grid: 1 }
        ]
    },
    awakening: {
        title: '覺醒技能管理',
        tableName: 'awakening',
        markupKind: '覺醒', // 特殊標記 ^&名稱|覺醒&^ 會連到這裡
        viewUrl: (r) => PAGE('hero/awakening.html', { q: r.skill_name }),
        tableCols: ['技能名稱', '獲取機率', '對應英雄', '操作'],
        displayFields: ['skill_name', 'probability', 'heros'],
        fields: [
            { id: 'skill_name', label: '技能名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'probability', label: '獲取機率', type: 'text', grid: 1 },
            { id: 'heros', label: '對應英雄', type: 'text', grid: 2, suggest: 'heroes' }
        ]
    },
    glory_drop: {
        title: '光輝掉落(官方)管理',
        tableName: 'glory_drop',
        tableCols: ['地區', '掉落較多', '掉落較低', '操作'],
        displayFields: ['area', 'more', 'low'],
        fields: [
            { id: 'area', label: '地區', type: 'textarea', required: true, grid: 1, dupCheck: true },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'more', label: '掉落較多', type: 'textarea', grid: 3, dupCheck: true },
            { id: 'low', label: '掉落較低', type: 'textarea', grid: 3, dupCheck: true }
        ]
    },
    glory_drop_player: {
        title: '光輝掉落(玩家)管理',
        tableName: 'glory_drop_player',
        filterField: 'area',
        tableCols: ['地區', '顯示順序', '掉落名稱', '操作'],
        displayFields: ['area', 'sort_id', 'drop_content'],
        fields: [
            { id: 'area', label: '地區', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'drop_content', label: '掉落名稱', type: 'textarea', grid: 3, dupCheck: true },
        ]
    },
    'equip-combo': {
        title: '文片組合管理',
        tableName: 'equip_combo',
        markupKind: '文片組合', // 特殊標記 ^&名稱|文片組合&^ 會連到這裡
        filterField: 'class',
        viewUrl: (r) => PAGE('equipment/equip-combo.html', { q: r.skillname }),
        tableCols: ['技能名稱', '職業', '文片組合', '操作'],
        displayFields: ['skillname', 'class', 'combinationmethod'],
        fields: [
            { id: 'skillname', label: '技能名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'category', label: '類別', type: 'select', options: ['傷害', '減CD', '施法', '特殊'], grid: 1 },
            { id: 'class', label: '職業', type: 'text', grid: 1 },
            { id: 'classskill', label: '職業技能', type: 'text', grid: 1 },
            { id: 'equipmenttype1', label: '裝備類型1', type: 'select', options: ['武器', '盔甲', '共用', '坐騎', '眼睛', '嘴巴','頭盔','鞋子'], grid: 1 },
            { id: 'equipmenttype2', label: '裝備類型2', type: 'text', grid: 1 },
            { id: 'combinationmethod', label: '文片組合', type: 'text', grid: 2, suggest: 'rune', suggestWarn: false },
            { id: 'description', label: '說明', type: 'textarea', grid: 3 },
            { id: 'commonly', label: '常用', type: 'select', options: ['','TRUE'], grid: 1 }
        ]
    },
    runereset: {
        title: '文片重鑄管理',
        tableName: 'runereset',
        viewUrl: (r) => PAGE('equipment/runereset.html', { q: r.item }),
        tableCols: ['道具', '材料1', '材料2', '材料3','材料4','材料5','操作'],
        displayFields: ['item', 'material1', 'material2', 'material3', 'material4', 'material5'],
        fields: [
            { id: 'item', label: '道具', type: 'text', required: true, grid: 1, suggest: 'rune', suggestWarn: false },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'material1', label: '材料1', type: 'text', grid: 1 , group: '材料', suggest: 'rune' },
            { id: 'material2', label: '材料2', type: 'text', grid: 1 , group: '材料', suggest: 'rune' },
            { id: 'material3', label: '材料3', type: 'text', grid: 1 , group: '材料', suggest: 'rune' },
            { id: 'material4', label: '材料4', type: 'text', grid: 1 , group: '材料', suggest: 'rune' },
            { id: 'material5', label: '材料5', type: 'text', grid: 1 , group: '材料', suggest: 'rune' }
        ]
    },
    // 固定頁面表格：符石配方、鑲嵌符石、經驗需求這類一張張卡片表格（網站 js/page-tables.js 讀）
    page_tables: {
        title: '固定頁面表格',
        tableName: 'page_tables',
        filterField: 'page',
        sortScope: 'page', // 顯示順序是每一頁各自排
        insertKeep: ['section'], // 按「插入」時，表格名稱也帶過來
        viewUrl: (r) => ({ '符石配方': PAGE('equipment/specialstones.html', { hl: r.col1 }), '鑲嵌符石': PAGE('equipment/Inlaid-runestones.html', { hl: r.col1 }), '經驗需求': PAGE('other/exp.html'), '裝備加工': PAGE('equipment/processing.html', { hl: r.col1 }), '裝備打洞': PAGE('equipment/equip-slotting.html', { hl: r.col1 }), '家族科技': PAGE('other/family_tech.html', { hl: r.col1 }), '極限能力': PAGE('other/ultimate_ability.html', { hl: r.col1 }), '英雄料理': PAGE('hero/hero-meal.html', { hl: r.col1 }), '覺醒經驗': PAGE('other/awakening_exp.html', { hl: r.col1 }), '銘文組合': PAGE('equipment/rune-combo.html', { hl: r.col1 }) })[r.page] || null,
        help: ['這裡是「符石配方」「鑲嵌符石」「經驗需求」「裝備加工」「裝備打洞」「家族科技」「極限能力」「英雄料理」「覺醒經驗」「銘文組合」這幾頁的表格內容，存檔後網站重新整理就會更新，不用推 GitHub。',
            '裝備加工、裝備打洞、家族科技、極限能力、英雄料理、銘文組合：新增、改名、刪除表格，或調整顯示順序，網頁的卡片和上方導覽按鈕都會跟著變。',
            '「整張表的設定」那幾格（導覽按鈕文字、欄位名稱、說明）同一張表填任一列就好，留空就用網頁原本的。新增全新的表格時，建議填「欄位名稱」。',
            '要改整張表的名稱：把那張表的列全部勾選，用上方的批次修改「表格」。只改其中幾列會拆成兩張表。',
            '覺醒經驗：這頁只有一張表，表格名稱請維持「英雄覺醒等級」，改了網頁會對不到。',
            '符石配方、鑲嵌符石、經驗需求：「表格」＝頁面上的哪一張卡片（例如 配方Lv1、力量、角色英雄-升級經驗）。打一個新名字就會多一張卡片，卡片的先後照裡面最小的顯示順序。',
            '選了頁面後，第1欄～第5欄會換成那一頁的欄名，用不到的欄會藏起來。',
            '想插在某一列後面，按那一列的「插入」。'],
        tableCols: ['頁面', '表格', '第1欄', '第2欄', '顯示順序', '操作'],
        displayFields: ['page', 'section', 'col1', 'col2', 'sort_id'],
        colLabelsBy: { field: 'page', cols: ['col1', 'col2', 'col3', 'col4', 'col5', 'col6'], map: {
            '符石配方': ['組合名稱', '對應裝備', '洞數需求', '符石名稱', '附加能力', '說明'],
            '鑲嵌符石': ['符石名稱', '數值成長範圍'],
            '經驗需求': ['等級', '經驗'],
            // 下面這幾頁每張表欄位不同：用「頁面|表格」對欄名
            '裝備加工': ['名稱', '第一項加工材料', '第二項加工材料'], // 後台新增的表格用這組
            '裝備加工|基礎職業 - 武器加工': ['武器', '第一項加工材料', '第二項加工材料'],
            '裝備加工|基礎職業 - 裝備加工': ['裝備', '第一項加工材料', '第二項加工材料'],
            '裝備加工|進階職業 - 武器加工': ['武器', '第一項加工材料', '第二項加工材料'],
            '裝備加工|進階職業 - 裝備加工': ['裝備', '第一項加工材料', '第二項加工材料'],
            '裝備加工|飾品加工': ['飾品', '第一項加工材料', '第二項加工材料'],
            '裝備打洞|打洞費用': ['加工程度', '打洞費用'],
            '裝備打洞|打洞可能出現的最大洞數': ['裝備部位', '+1~+3', '+4~+6', '+7~+9'],
            '家族科技|家族旅行需求': ['等級', '科技點需求', '每日消耗'],
            '家族科技|家族旅行地點': ['旅行地點', '貢獻度消耗'],
            '家族科技|附加挑戰': ['等級', '科技點需求', '每日消耗', '消耗貢獻度'],
            '家族科技|黃金狩獵': ['等級', '科技點需求', '每日消耗', '消耗貢獻度', '備註'],
            '家族科技|家族增益 (經驗/歷練/冒險)': ['等級', '科技點需求', '每日消耗', '消耗貢獻度', '備註'],
            '家族科技|城寨科技': ['等級', '科技點需求', '每日消耗'],
            '極限能力|極限等級': ['極限等級', '極限經驗上限', '升級下階段費用'],
            '極限能力|屬性點(每一次極限等級提升可換一次)': ['極限等級', '需求經驗', '增加點數'],
            '極限能力|技能點': ['極限等級', '需求經驗', '增加點數', '說明'],
            '極限能力|極限能力等級上限': ['極限等級', '能力等級上限'],
            '極限能力|極限能力屬性': ['能力等級', '傷害%', '抗性%', '掉寶%', '經驗%'],
            '英雄料理|英雄料理拜官材料': ['英雄拜官', '材料一', '數量', '材料二', '數量'],
            '英雄料理|1020卡(佛跳牆)': ['無廚具 等級', '無廚具 數值'],
            '英雄料理|950卡(烏龍麵)': ['無廚具 等級', '無廚具 數值', '放入龍蝦醬汁(0蝦) 等級', '放入龍蝦醬汁(0蝦) 數值'],
            '英雄料理|870卡(什錦湯)': ['無廚具 等級', '無廚具 數值', '放入龍蝦醬汁(1蝦) 等級', '放入龍蝦醬汁(1蝦) 數值'],
            '英雄料理|770卡(茶碗蒸)': ['無廚具 等級', '無廚具 數值', '放入龍蝦醬汁(2蝦) 等級', '放入龍蝦醬汁(2蝦) 數值'],
            '英雄料理|750卡(陽春麵)': ['無廚具 等級', '無廚具 數值', '放入龍蝦醬汁(3蝦) 等級', '放入龍蝦醬汁(3蝦) 數值'],
            '覺醒經驗|英雄覺醒等級': ['覺醒等級', '強化值'],
            '銘文組合|A 組合': ['第1格', '第2格', '第3格', '第4格', '第5格', '第6格'],
            '銘文組合|B 組合': ['第1格', '第2格', '第3格', '第4格', '第5格', '第6格'],
            '銘文組合|20000+ HP 組合(UShow提供)': ['第1格', '第2格', '第3格', '第4格', '第5格', '第6格'],
            '銘文組合|高 HP 組合': ['第1格', '第2格', '第3格', '第4格', '第5格', '第6格'],
        }, subField: 'section' },
        fields: [
            { id: 'page', label: '頁面', type: 'select', options: ['符石配方', '鑲嵌符石', '經驗需求', '裝備加工', '裝備打洞', '家族科技', '極限能力', '英雄料理', '覺醒經驗', '銘文組合'], required: true, grid: 1 },
            { id: 'section', label: '表格（卡片標題）', type: 'text', required: true, grid: 1, listFromData: true, bulkEdit: true },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'col1', label: '第1欄', type: 'text', grid: 1 },
            { id: 'col2', label: '第2欄', type: 'text', grid: 1 },
            { id: 'col3', label: '第3欄', type: 'text', grid: 1 },
            { id: 'col4', label: '第4欄', type: 'text', grid: 1 },
            { id: 'col5', label: '第5欄', type: 'text', grid: 1 },
            { id: 'col6', label: '第6欄', type: 'textarea', grid: 3 },
            { id: 'nav_label', label: '導覽按鈕文字', type: 'text', grid: 1, group: '整張表的設定（同一張表填任一列就好）', emptyNull: true, hint: '留空＝自動取短名稱' },
            { id: 'col_labels', label: '欄位名稱', type: 'text', grid: 2, group: '整張表的設定（同一張表填任一列就好）', emptyNull: true, placeholder: '例如：等級、科技點需求、每日消耗', hint: '用「、」分開。留空＝用網頁原本的欄名' },
            { id: 'table_desc', label: '表格上方的說明', type: 'textarea', grid: 3, group: '整張表的設定（同一張表填任一列就好）', emptyNull: true, hint: '留空＝用網頁原本的說明' },
        ]
    },
    'rune-combo-references': {
        title: '銘文數值參考管理',
        tableName: 'rune_combo_references',
        image: (r) => [r.image_name && '/mo_data/pic/rune_combo/' + encodeURIComponent(r.image_name)],
        tableCols: ['組合', '使用條件', '類型', '提供者', '狀態', '排序', '操作'],
        displayFields: ['combo_key', 'condition_text', 'image_title', 'provider_name', 'status', 'sort_id'],
        fields: [
            {
                id: 'combo_key',
                label: '對應組合',
                type: 'select',
                options: ['combo-a', 'combo-b', 'combo-hp', 'combo-hp-high'],
                required: true,
                grid: 1,
                group: '基本資料'
            },
            {
                id: 'image_name',
                label: '圖片檔名（放在 pic/rune_combo）',
                type: 'text',
                placeholder: '例如：b-01.png',
                required: true,
                grid: 2,
                group: '基本資料'
            },
            {
                id: 'image_title',
                label: '類型（圖片標題）',
                type: 'text',
                placeholder: '例如：HP+雙強、物強',
                grid: 2,
                group: '基本資料'
            },
            {
                id: 'provider_name',
                label: '資料提供者',
                type: 'text',
                grid: 1,
                group: '玩家資料'
            },
            {
                id: 'condition_text',
                label: '使用條件',
                type: 'textarea',
                placeholder: '例如：曹操91+滿頂專+運滿',
                hint: '第一個 + 前面會當成英雄名稱，後面用小字顯示',
                grid: 3,
                group: '玩家資料'
            },
            { id: 'phys', label: '物理強度', type: 'text', placeholder: '例如：60~165', grid: 1, group: '數值（照截圖填，可留空）', emptyNull: true },
            { id: 'magic', label: '法術強度', type: 'text', placeholder: '例如：10~114', grid: 1, group: '數值（照截圖填，可留空）', emptyNull: true },
            { id: 'def', label: '防禦', type: 'text', placeholder: '例如：6~7', grid: 1, group: '數值（照截圖填，可留空）', emptyNull: true },
            { id: 'dodge', label: '閃避', type: 'text', placeholder: '例如：20~22', grid: 1, group: '數值（照截圖填，可留空）', emptyNull: true },
            { id: 'hp', label: 'HP', type: 'text', placeholder: '例如：719~795', grid: 1, group: '數值（照截圖填，可留空）', emptyNull: true },
            {
                id: 'note',
                label: '備註',
                type: 'textarea',
                grid: 3,
                group: '玩家資料'
            },
            {
                id: 'status',
                label: '發布狀態',
                type: 'select',
                options: ['pending', 'approved', 'rejected'],
                required: true,
                grid: 1,
                group: '發布設定'
            },
            {
                id: 'sort_id',
                label: '顯示順序',
                type: 'number',
                required: true,
                grid: 1,
                group: '發布設定'
            }
        ]
    },
    'card-equip': {
        title: '裝備卡管理',
        tableName: 'card_equip',
        markupKind: '裝備卡', // 特殊標記 ^&名稱|裝備卡&^ 會連到這裡
        filterField: 'card_class',
        image: (r) => [[r.card_property && PIC('card-equip', r.card_id && r.card_id + '_' + r.card_property), PIC('card-equip', r.card_id)]],
        viewUrl: (r) => r.card_id && PAGE('card/card-equip.html', { card: r.card_id }),
        derivedDrop: { col: 'drop_equidcard', fieldFirst: true }, // 「掉落」欄下方顯示網站實際會顯示什麼
        tableCols: ['類型','卡片ID', '卡片屬性','卡片數據', '操作'],
        displayFields: [ 'type','card_id', 'card_property','card_data'],
        fields: [
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 , group: '基礎'},
            { id: 'type', label: '類型', type: 'select', options: ['裝備卡'], grid: 1 , group: '基礎'},
            { id: 'check_use', label: '確認用', type: 'text', grid: 1 , group: '基礎'},
            { id: 'new_old', label: '新舊', type: 'select', options: ['','新專','舊專','馬卡'], grid: 1 , group: '基礎'},
            { id: 'card_id', label: '卡片名稱', type: 'text', grid: 1 , group: '基礎'},
            { id: 'card_class', label: '拜官', type: 'select', options: ['全職','武者','響馬','仙士','策士','工匠',''], grid: 1 , group: '基礎'},
            { id: 'card_property', label: '卡片屬性', type: 'select', options: ['','力量','智慧','體質','敏捷','運氣','HP','MP','攻擊力','防禦力','閃避值','命中值'], grid: 1 , group: '能力'},
            { id: 'card_data', label: '卡片數據', type: 'text', grid: 1 , group: '能力'},
            { id: 'card_lv', label: '卡片等級', type: 'text', grid: 1 , group: '能力'},
            { id: 'nemultiplier', label: '倍率', type: 'select', options: ['','2.5倍','2倍'], grid: 1 , group: '能力'},
            { id: 'directions', label: '說明', type: 'textarea', grid: 3 },
            { id: 'hero_name', label: '英雄名稱(專卡)', type: 'text', grid: 1, suggest: 'heroes' },
            { id: 'drop', label: '掉落', type: 'text', grid: 1, dupCheck: true },
            { id: 'player', label: '玩家', type: 'text', grid: 1 }
        ]
    },
    'card-active': {
        title: '主動技能卡管理',
        tableName: 'card_active',
        markupKind: '主動卡', // 特殊標記 ^&名稱|主動卡&^ 會連到這裡
        filterField: 'card_class',
        image: (r) => [PIC('card-active', r.card_id)],
        viewUrl: (r) => r.card_id && PAGE('card/card-active.html', { card: r.card_id }),
        derivedDrop: { col: 'drop_skillcard', fieldFirst: false },
        tableCols: ['類型','卡片ID', '卡片屬性','卡片MP', '操作'],
        displayFields: [ 'type','card_id', 'card_property','card_mp'],
        fields: [
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'type', label: '類型', type: 'select', options: ['主動技能卡'], grid: 1 },
            { id: 'check_use', label: '確認用', type: 'text', grid: 1 },
            { id: 'card_id', label: '卡片ID', type: 'text', grid: 1 },
            { id: 'card_property', label: '卡片屬性', type: 'select', options: ['金','木','水','火','土','無',''], grid: 1 },
            { id: 'card_lv', label: '卡片等級', type: 'text', grid: 1 },
            { id: 'card_class', label: '拜官', type: 'select', options: ['武者','響馬','仙士','策士','工匠','通用',''], grid: 1 },
            { id: 'card_mp', label: '卡片MP', type: 'text', grid: 1 },
            { id: 'directions', label: '說明', type: 'textarea', grid: 3 },
            { id: 'drop', label: '掉落', type: 'text', grid: 1, dupCheck: true },
            { id: 'player', label: '玩家', type: 'text', grid: 1 }
        ]
    },
    'card-passive': {
        title: '被動技能卡管理',
        tableName: 'card_passive',
        markupKind: '被動卡', // 特殊標記 ^&名稱|被動卡&^ 會連到這裡
        filterField: 'card_class',
        image: (r) => [PIC('card-passive', r.card_id)],
        viewUrl: (r) => r.card_id && PAGE('card/card-passive.html', { card: r.card_id }),
        derivedDrop: { col: 'drop_skillcard', fieldFirst: false },
        tableCols: ['類型','卡片ID', '卡片屬性', '操作'],
        displayFields: [ 'type','card_id', 'card_property'],
        fields: [
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'type', label: '類型', type: 'select', options: ['被動技能卡'], grid: 1 },
            { id: 'check_use', label: '確認用', type: 'text', grid: 1 },
            { id: 'card_id', label: '卡片ID', type: 'text', grid: 1 },
            { id: 'card_property', label: '卡片屬性', type: 'select', options: ['金','木','水','火','土','無',''], grid: 1 },
            { id: 'card_lv', label: '卡片等級', type: 'text', grid: 1 },
            { id: 'card_class', label: '拜官', type: 'select', options: ['','武者','響馬','仙士','策士','工匠','通用','全職'], grid: 1 },
            { id: 'directions', label: '說明', type: 'textarea', grid: 3 },
            { id: 'drop', label: '掉落', type: 'text', grid: 1, dupCheck: true },
            { id: 'player', label: '玩家', type: 'text', grid: 1 }
        ]
    },
    'card-spirit': {
        title: '靈具卡管理',
        tableName: 'card_spirit',
        markupKind: '靈具卡', // 特殊標記 ^&名稱|靈具卡&^ 會連到這裡
        image: (r) => [PIC('card-spirit', r.card_id)],
        viewUrl: (r) => r.card_id && PAGE('card/card-spirit.html', { card: r.card_id }),
        tableCols: ['類型','卡片ID', '卡片等級', '操作'],
        displayFields: [ 'type','card_id', 'card_lv'],
        fields: [
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'type', label: '類型', type: 'select', options: ['靈具卡'], grid: 1 },
            { id: 'check_use', label: '確認用', type: 'text', grid: 1 },
            { id: 'card_id', label: '卡片ID', type: 'text', grid: 1 },
            { id: 'card_lv', label: '卡片等級', type: 'text', grid: 1 },
            { id: 'card_class', label: '卡片階級', type: 'text', grid: 1 },
            { id: 'property_first', label: '第一屬性', type: 'text', grid: 1 },
            { id: 'property_second', label: '第二屬性', type: 'text', grid: 1 },
            { id: 'property_third', label: '第三屬性', type: 'text', grid: 1 },
            { id: 'directions', label: '說明', type: 'textarea', grid: 3 },
            { id: 'drop', label: '掉落', type: 'text', grid: 1, dupCheck: true },
            { id: 'player', label: '玩家', type: 'text', grid: 1 }
        ]
    },
    accessories: {
        title: '飾品管理',
        tableName: 'accessories',
        markupKind: '飾品', // 特殊標記 ^&名稱|飾品&^ 會連到這裡
        filterField: 'sort',
        image: (r) => [PIC('accessories', r.item)],
        viewUrl: (r) => r.item && PAGE('production/accessories.html', { q: r.item }),
        tableCols: ['名稱','部位', '等級', '說明','材料1', '操作'],
        displayFields: ['item','sort', 'lv', 'illustrate','material1'],
        fields: [
            { id: 'item', label: '名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'class', label: '分類', type: 'select', options: ['飾品'], grid: 1 },
            { id: 'sort', label: '部位', type: 'select', options: ['嘴巴','頭飾','眼鏡','座騎',''], grid: 1 },
            { id: 'type', label: '類型(暫無作用 原意分類道具)', type: 'text', grid: 1 },
            { id: 'lv', label: '等級', type: 'text', grid: 1 },
            { id: 'property1', label: '屬性1(防禦/攻擊)', type: 'text', grid: 1 },
            { id: 'property2', label: '屬性2(閃避/命中)', type: 'text', grid: 1 },
            { id: 'durability', label: '耐用', type: 'text', grid: 1 },
            { id: 'material1', label: '材料1', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material2', label: '材料2', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material3', label: '材料3', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material4', label: '材料4', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material5', label: '材料5', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'illustrate', label: '說明', type: 'textarea', grid: 3, markup: 'modelbox' },
            { id: 'gain', label: '特殊效果說明(modelbox)', type: 'textarea', grid: 1 }
        ]
    },
    beautiful: {
        title: '美容院管理',
        tableName: 'beautiful',
        image: (r) => [PIC('beautiful', r.beauty_id)],
        viewUrl: (r) => PAGE('other/beautiful.html', { q: r.beauty_id }),
        tableCols: ['ID', '類型', '材料1','材料2','材料3','材料4','材料5', '操作'],
        displayFields: ['beauty_id', 'type', 'material1','material2','material3','material4','material5'],
        fields: [
            { id: 'beauty_id', label: 'ID', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'type', label: '類型', type: 'text', grid: 1 },
            { id: 'material1', label: '材料1', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material2', label: '材料2', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material3', label: '材料3', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material4', label: '材料4', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material5', label: '材料5', type: 'text', grid: 1 , group: '材料', suggest: 'material' }
        ]
    },
    garbage: {
        title: '垃圾名聲管理',
        tableName: 'garbage',
        markupKind: '垃圾', // 特殊標記 ^&名稱|垃圾&^ 會連到這裡
        filterField: 'class',
        image: (r) => [PIC('garbage', r.name)],
        viewUrl: (r) => PAGE('other/garbage.html', { q: r.name }),
        tableCols: ['名稱', '分類', '家族', '名聲', '貢獻', '操作'],
        displayFields: ['name', 'class', 'family', 'renown', 'contribute'],
        fields: [
            { id: 'name', label: '名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'class', label: '分類', type: 'text', grid: 1 },
            { id: 'family', label: '家族', type: 'text', grid: 1 },
            { id: 'renown', label: '名聲', type: 'text', grid: 1 },
            { id: 'contribute', label: '貢獻', type: 'text', grid: 1 }
        ]
    },
    works: {
        title: '工作管理',
        tableName: 'works',
        markupKind: '材料', // 特殊標記 ^&名稱|材料&^ 會連到這裡
        image: (r) => [[PIC('works', r.name), PIC('works', r.name, '.jpg')]],
        viewUrl: (r) => PAGE('production/works.html', { q: r.name }),
        tableCols: ['名稱', '類型', '等級','地區', '操作'],
        displayFields: ['name', 'type', 'lv', 'area'],
        fields: [
            { id: 'name', label: '名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'type', label: '類型', type: 'text', grid: 1 },
            { id: 'lv', label: '等級', type: 'text', grid: 1 },
            { id: 'area', label: '地區', type: 'textarea', grid: 1, dupCheck: true }
        ]
    },
    items: {
        title: '道具管理',
        tableName: 'items',
        markupKind: '道具', // 特殊標記 ^&名稱|道具&^ 會連到這裡
        filterField: 'type',
        image: (r) => [PIC('items', r.items)],
        viewUrl: (r) => r.items && PAGE('production/items.html', { q: r.items }),
        tableCols: ['項目', '類型', '說明', '操作'],
        displayFields: ['items', 'type', 'illustrate'],
        fields: [
            { id: 'items', label: '項目', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'type', label: '類型', type: 'text', required: true, grid: 1, listFromData: true },
            { id: 'illustrate', label: '說明', type: 'textarea', grid: 3, markup: 'system' },
            { id: 'materials', label: '配方材料(一行一個，有填才會出現「配方」按鈕)', type: 'textarea', grid: 3, suggest: 'material' }
        ]
    },
    medicine: {
        title: '藥品管理',
        tableName: 'medicine',
        markupKind: '藥水', // 特殊標記 ^&名稱|藥水&^ 會連到這裡
        filterField: 'class',
        image: (r) => [PIC('medicine', r.item)],
        collapsedGroups: ['舊欄位（備用）'],
        viewUrl: (r) => r.item && PAGE('production/medicine.html', { q: r.item }),
        tableCols: ['名稱', '等級', '職業', '部位','操作'],
        displayFields: ['item', 'lv', 'job', 'sort'],
        fields: [
            { id: 'item', label: '名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'class', label: '分類', type: 'text', grid: 1 },
            { id: 'job', label: '職業', type: 'text', grid: 1 },
            { id: 'sort', label: '部位', type: 'text', grid: 1 },
            { id: 'lv', label: '等級', type: 'text', grid: 1 },
            { id: 'material1', label: '材料1', type: 'textarea', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material2', label: '材料2', type: 'textarea', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material3', label: '材料3', type: 'textarea', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material4', label: '材料4', type: 'textarea', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material5', label: '材料5', type: 'textarea', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'illustrate', label: '說明', type: 'textarea', grid: 3 },
            { id: 'obtain', label: '獲得方式（網站沒顯示）', type: 'text', grid: 1, group: '舊欄位（備用）' }
        ]
    },
    changelog: {
        title: '更新日誌管理',
        tableName: 'changelog',
        viewUrl: () => PAGE('changelog.html'),
        tableCols: ['日期', '內容', '操作'],
        displayFields: ['date', 'content'],
        fields: [
            { id: 'date', label: '日期', type: 'date', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'is_tips', label: '是否為 Tips', type: 'select', options: ['是', '否'], grid: 1 },
            { id: 'content', label: '內容', type: 'textarea', required: true, grid: 3, markup: 'color' }
        ]
    },
    thank: {
        title: '特別感謝管理',
        tableName: 'thanks',
        tableCols: ['類別', '名單', '操作'],
        displayFields: ['category', 'names'],
        fields: [
            { id: 'category', label: '類別', type: 'text', placeholder: '如：網站製作、技術指導', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'names', label: '名單', type: 'textarea', placeholder: '多個名稱請用、隔開', required: true, grid: 3, dupCheck: true }
        ]
    },
    releases: {
        title: '改版資訊管理',
        tableName: 'releases',
        tableCols: ['日期', '標題', '操作'],
        displayFields: ['date', 'title'],
        fields: [
            { id: 'date', label: '日期', type: 'date', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'title', label: '標題', type: 'text', required: true, grid: 3 },
            { id: 'url', label: '連結 URL', type: 'text', grid: 3 }
        ]
    },
    page_hints: {
        title: '頁面提示管理',
        tableName: 'page_hints',
        tableCols: ['頁面名稱', '頁面路徑', '提示文字', '說明內容', '操作'],
        displayFields: ['page_name', 'page_path', 'hint_text', 'notes_text'],
        viewUrl: (r) => r.page_path ? '/mo_data' + r.page_path : '',
        help: [
            '每個網站頁面一列。「提示文字」有填，那一頁標題旁就會出現「!」提示；留空就不顯示。',
            '「說明內容」有填，那一頁會多一個可以收合的「說明」區塊（像隨機任務那樣）；留空就不顯示。',
            '說明內容一行一點，多行會自動變成 1. 2. 3. 清單（行首的「1.」可寫可不寫）。',
            '「參數更新日期」給計算機這類頁面用：改過計算公式或倍率後填上日期，標題下方就會顯示「參數更新於 ○ 月 ○ 日」；留空就不顯示。',
            '「目標選擇器」「說明放的位置」通常不用改；沒填會自動放在搜尋條件或頁面標題下面。'
        ],
        fields: [
            { id: 'page_name', label: '頁面名稱', type: 'text', grid: 1, group: '頁面', hint: '只是給後台看的名稱，網站不會顯示' },
            { id: 'page_path', label: '頁面路徑 (如: /equipment/refine.html)', type: 'text', required: true, grid: 1, group: '頁面' },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1, group: '頁面' },
            { id: 'params_updated', label: '參數更新日期', type: 'date', grid: 1, group: '頁面', noToday: true, emptyNull: true, hint: '計算機改過公式或倍率時填；有資料表的頁面（例如技能模擬器）會自動顯示，不用填' },
            { id: 'hint_text', label: '提示文字', type: 'textarea', grid: 3, group: '「!」提示', hint: '留空＝這頁不顯示提示' },
            { id: 'target_selector', label: '目標選擇器 (可選，如: .hero-card h2 或 #my-id)', type: 'text', grid: 3, group: '「!」提示', placeholder: '留空則自動尋找標題' },
            { id: 'notes_text', label: '說明內容', type: 'textarea', grid: 3, group: '說明區塊', hint: '留空＝不顯示說明區塊；一行一點' },
            { id: 'notes_title', label: '區塊標題', type: 'text', grid: 1, group: '說明區塊', placeholder: '說明' },
            { id: 'notes_open', label: '打開頁面時', type: 'select', options: ['收合', '展開'], grid: 1, group: '說明區塊' },
            { id: 'notes_selector', label: '說明放的位置（可選，放在這個元素後面）', type: 'text', grid: 1, group: '說明區塊', placeholder: '留空＝自動' }
        ]
    },
    weapons: {
        title: '武器管理',
        tableName: 'weapons',
        markupKind: '武器', // 特殊標記 ^&名稱|武器&^ 會連到這裡
        filterField: 'job',
        image: (r) => [PIC('weapons', r.item)],
        viewUrl: (r) => r.item && PAGE('production/weapons.html', { q: r.item }),
        tableCols: ['名稱','職業類型', '等級', '說明', '操作'],
        displayFields: ['item','job', 'lv', 'illustrate'],
        fields: [
            { id: 'item', label: '名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'class', label: '分類', type: 'select', options: ['武器'], grid: 1 , group: '分類'},
            { id: 'sort', label: '部位', type: 'text', grid: 1 , group: '分類'},
            { id: 'job', label: '職業類型', type: 'select', options: ['基礎職業','進階職業','極限裝備','新城寨裝備'], grid: 1 , group: '分類'},
            { id: 'pic', label: '無作用', type: 'text', grid: 1 },
            { id: 'lv', label: '等級☆', type: 'text', grid: 1 },
            { id: 'property1', label: '屬性1(防禦/攻擊)', type: 'text', grid: 1 },
            { id: 'property2', label: '屬性2(閃避/命中)', type: 'text', grid: 1 },
            { id: 'durability', label: '耐用', type: 'text', grid: 1 },
            { id: 'material1', label: '材料1', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material2', label: '材料2', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material3', label: '材料3', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material4', label: '材料4', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material5', label: '材料5', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material6', label: '材料6', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material7', label: '材料7', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material8', label: '材料8', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material9', label: '材料9', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material10', label: '材料10', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material11', label: '材料11', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'illustrate', label: '說明', type: 'textarea', grid: 3, markup: 'modelbox' },
            { id: 'gain', label: '特殊效果說明(modelbox)', type: 'textarea', grid: 3 },
        ]
    },
    equipment: {
        title: '防具管理',
        tableName: 'equipment',
        markupKind: '防具', // 特殊標記 ^&名稱|防具&^ 會連到這裡
        filterField: 'job',
        image: (r) => [PIC('equipment', r.item)],
        viewUrl: (r) => r.item && PAGE('production/equipment.html', { q: r.item }),
        tableCols: ['名稱','職業類型', '等級', '說明', '操作'],
        displayFields: ['item','job', 'lv', 'illustrate'],
        fields: [
            { id: 'item', label: '名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'class', label: '分類', type: 'select', options: ['防具'], grid: 1 , group: '分類'},
            { id: 'sort', label: '部位', type: 'text', grid: 1 , group: '分類'},
            { id: 'job', label: '職業類型', type: 'select', options: ['基礎職業','進階職業','極限裝備','新城寨裝備'], grid: 1 , group: '分類'},
            { id: 'set_key', label: '套裝分類', type: 'text', grid: 1 , group: '分類'},
            { id: 'pic', label: '無作用', type: 'text', grid: 1 },
            { id: 'lv', label: '等級☆', type: 'text', grid: 1 },
            { id: 'property1', label: '屬性1(防禦/攻擊)', type: 'text', grid: 1 },
            { id: 'property2', label: '屬性2(閃避/命中)', type: 'text', grid: 1 },
            { id: 'durability', label: '耐用', type: 'text', grid: 1 , group: '材料'},
            { id: 'material1', label: '材料1', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material2', label: '材料2', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material3', label: '材料3', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material4', label: '材料4', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material5', label: '材料5', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material6', label: '材料6', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material7', label: '材料7', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material8', label: '材料8', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material9', label: '材料9', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material10', label: '材料10', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'material11', label: '材料11', type: 'text', grid: 1 , group: '材料', suggest: 'material' },
            { id: 'illustrate', label: '說明', type: 'textarea', grid: 3, markup: 'modelbox' },
            { id: 'gain', label: '特殊效果說明(modelbox)', type: 'textarea', grid: 3 },
        ]
    },

    equipment_model_photos: {
        title: '防具角色實穿照片對照表',
        tableName: 'equipment_model_photos',
        tableCols: ['名稱','職業類型', '男女', '操作'],
        displayFields: ['set_key','job', 'gender'],
        fields: [
            { id: 'id', label: 'UUID (自動產生)', type: 'text', readOnly: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'set_key', label: '套裝名稱', type: 'text', grid: 1 , group: '材料'},
            { id: 'job', label: '職業', type: 'text', grid: 1 , group: '材料'},
            { id: 'gender', label: '男女male / female', type: 'select', options: ['male','female'], grid: 1 , group: '材料'},
        ]
    },

    detailed_map: {
        title: '地圖資訊',
        tableName: 'detailed_map',
        markupKind: '地圖', // 特殊標記 ^&名稱|地圖&^ 會連到這裡
        image: (r) => [PIC('map', r.mapid, '.jpg')],
        viewUrl: (r) => r.mapid && PAGE('map/map.html', { map: r.mapid }),
        help: ["「地圖名稱」是整個網站的鑰匙：怪物、NPC、傳點、分區、採集點都是用名稱對到這張地圖。改名時，其他頁的地圖名稱也要一起改。", "地圖圖片放在 pic/map/地圖名稱.jpg，檔名要和地圖名稱一模一樣（圖片要推 GitHub）。", "「最大X／最大Y」是這張地圖的座標範圍，NPC、傳點、採集點、分區的位置都用它換算。大部分地圖就等於圖片的寬和高（像素）。換了不同大小的圖片，這兩個數字也要跟著改，不然點位會跑掉。", "「地圖等級」：有「地圖出沒怪物」資料的地圖，網站會自動用怪物的最低～最高等級顯示；這裡填的只在沒有怪物資料時使用。", "資料存檔後網站重新整理就會看到，不用推 GitHub。"],
        collapsedGroups: ['舊欄位（備用）'], // 預設收合：網站沒在用或只當備用的欄位
        tableCols: ['地圖名稱','特別顯示', '等級', '最大X', '最大Y', '操作'],
        displayFields: ['mapid','approach_a', 'maplv', 'game_max_x', 'game_max_y'],
        fields: [
            { id: 'mapid', label: '地圖名稱', type: 'text', required: true, grid: 1, group: '基礎資訊' },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1, group: '基礎資訊' },
            { id: 'maplv', label: '地圖等級', type: 'text', grid: 1, group: '基礎資訊' },
            { id: 'game_max_x', label: '遊戲最大X (比例尺)', type: 'number', grid: 1, group: '基礎資訊' },
            { id: 'game_max_y', label: '遊戲最大Y (比例尺)', type: 'number', grid: 1, group: '基礎資訊' },

            { id: 'approach_a', label: '特別顯示／地圖類型', type: 'checkbox', options: ['要','城鎮','說明','洞窟','副本'], grid: 3, group: '地圖導航', hint: '可以複選，都不勾＝一般野外地圖。勾選後，玩家打開地圖彈窗會這樣：<br><b>要</b>：在「地圖資訊」顯示下面「迷宮走法」的文字<br><b>洞窟</b>：同樣顯示「迷宮走法」，但會變成連到「洞窟走法」頁的連結，所以走法欄只填洞窟名稱，例如：鬼煞洞<br><b>說明</b>：在「地圖資訊」顯示下面「說明」欄的文字<br><b>城鎮</b>：只顯示 NPC，隱藏掉落、光輝、出沒怪物（有採集點、走法或說明時，那個分頁會保留）<br><b>副本</b>：分區改成「選擇關卡」，不顯示採集資源點；資料健檢也不檢查它的分區範圍' },
            { id: 'approach', label: '迷宮走法', type: 'textarea', grid: 3, group: '地圖導航', hint: '上面要勾「要」或「洞窟」才會顯示' },
            { id: 'illustrate', label: '說明', type: 'text', grid: 2, group: '地圖導航', hint: '上面要勾「說明」才會顯示' },
            { id: 'def', label: '建議防禦', type: 'number', grid: 1, group: '舊欄位（備用）', hint: '「地圖區域掉落」沒填防禦時，地圖總表才用這個' },
            { id: 'dodge', label: '建議閃避', type: 'number', grid: 1, group: '舊欄位（備用）', hint: '「地圖區域掉落」沒填閃避時，地圖總表才用這個' },
            { id: 'monster', label: '主要怪物', type: 'text', grid: 1, group: '舊欄位（備用）', hint: '網站目前沒用到，改看「地圖出沒怪物」' },
            { id: 'monster_atk', label: '怪物攻擊類型', type: 'text', grid: 1, group: '舊欄位（備用）', hint: '網站目前沒用到' },

        ]
    },
    map_resources: {
        title: '採集點位管理',
        tableName: 'map_resources',
        viewUrl: (r) => r.map_id && PAGE('map/map.html', { map: r.map_id }),
        sortScope: 'map_id', // 顯示順序是每張地圖各自排
        help: ["座標 X／Y 是標在地圖上的位置（範圍同「地圖資訊」的最大X／最大Y，左上角是 0,0）。可以用表單最下面的「在地圖上點選座標」直接點。", "「遊戲真實座標」只是顯示給玩家看的文字，不影響標記位置。", "資料存檔後網站重新整理就會看到，不用推 GitHub。"],
        coordPicker: { mapField: 'map_id' },
        tableCols: ['所屬地圖', '資源名稱', '遊戲座標', '操作'],
        displayFields: ['map_id', 'resource_name', 'game_coords'],
        fields: [
            { id: 'map_id', label: '所屬地圖 (完全對應)', type: 'text', required: true, grid: 1, ref: 'map' },
            { id: 'resource_name', label: '資源名稱', type: 'text', required: true, grid: 1 },
            { id: 'game_coords', label: '遊戲真實座標 (顯示給玩家看)', type: 'text', placeholder: '例如: 20, 36', grid: 1 },
            { id: 'x', label: '圖片像素 X (定位用)', type: 'number', required: true, grid: 1 },
            { id: 'y', label: '圖片像素 Y (定位用)', type: 'number', required: true, grid: 1 },
            { id: 'category', label: '類別', type: 'select', options: ['挖礦', '狩獵', '伐木', '紡織', '採砂', '採集', '其他'], grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 }
        ]
    },
    quests: {
        title: '任務管理',
        tableName: 'quests',
        markupKind: '任務', // 特殊標記 ^&名稱|任務&^ 會連到這裡
        filterField: 'area',
        viewUrl: (r) => PAGE('quest/quest.html', { q: r.quest_id }),
        tableCols: ['任務ID', '地區', '限制', '塞選條件', '操作'],
        displayFields: ['quest_id', 'area', 'restriction', 'star'],
        fields: [
            { id: 'quest_id', label: '任務ID (名稱)', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'area', label: '地區', type: 'text', grid: 1 },
            { id: 'star', label: '塞選條件', type: 'text', grid: 1 },
            { id: 'start', label: '開始 (NPC/地點)', type: 'text', grid: 2, suggest: 'npc', suggestWarn: false },
            { id: 'restriction', label: '限制條件', type: 'text', grid: 2 },
            { id: 'award', label: '任務流程', type: 'textarea', grid: 3, markup: 'highlight' },
            { id: 'process', label: '獎勵內容(多)', type: 'textarea', grid: 3, markup: 'highlight' },
            { id: 'process_exp', label: '經驗值', type: 'text', grid: 1, group: '獲得數值' },
            { id: 'process_renown', label: '名聲', type: 'text', grid: 1, group: '獲得數值' },
            { id: 'process_money', label: '金錢', type: 'text', grid: 1, group: '獲得數值' },
            { id: 'process_item', label: '獲得道具', type: 'textarea', grid: 2, group: '獲得數值', markup: 'highlight' },
            { id: 'remark', label: '備註', type: 'textarea', grid: 3, markup: 'highlight' },
            { id: 'image', label: '圖片連結', type: 'text', grid: 3 }
        ]
    },

    map_polygon_zones: {
        title: '地圖區域管理',
        tableName: 'map_polygon_zones',
        polygonPicker: { mapField: 'map_name', pointsField: 'points' },
        viewUrl: (r) => r.map_name && PAGE('map/map.html', { map: r.map_name, zone: r.zone_name }),
        sortScope: 'map_name', // 顯示順序是每張地圖各自排
        // 列表每列的直達按鈕：跳到那一頁、自動篩選這張地圖＋這個分區（還沒有資料就直接開新增）
        rowLinks: [
            { label: '掉落', icon: 'fa-gem', page: 'map_zone_drops', set: { map_id: 'map_name', zone_name: 'zone_name' }, single: true, title: '編輯這個分區的掉落' },
            { label: '怪物', icon: 'fa-dragon', page: 'monster_zone_spawns', set: { map_name: 'map_name', zone_name: 'zone_name' }, title: '看／新增這個分區的怪物' },
        ],
        help: ["分區是畫在地圖上的多邊形，點位格式 [[x,y],[x,y],[x,y]...]，座標範圍同「地圖資訊」的最大X／最大Y。", "區域名稱要和「地圖區域掉落」「分區出沒怪物」裡的區域名稱一模一樣，網站點分區按鈕時才會帶出該區的掉落和怪物。改名存檔時會問你要不要把另外兩個地方一起改。", "每列的「掉落」「怪物」按鈕會直接跳到那個分區的掉落／怪物（還沒有就幫你開好新增、填好地圖和分區）。", "名稱是「1區、2區…」的是自動產生的草稿分區（依怪物等級由低到高排），可以自己改點位或改名。你自己畫的分區（例如天山）沒有被動過。", "資料存檔後網站重新整理就會看到，不用推 GitHub。"],
        tableCols: ['所屬地圖', '區域名稱', '點位', '操作'],
        displayFields: ['map_name', 'zone_name', 'points'],
        fields: [
            { id: 'map_name', label: '所屬地圖 (完全對應)', type: 'text', required: true, grid: 1, ref: 'map' },
            { id: 'zone_name', label: '區域名稱', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '排序', type: 'text', required: true, grid: 1 },
            { id: 'points', label: '點位[[XY],[XY],[XY],[XY],[XY],[XY]]', type: 'textarea', placeholder: '例如: [[100,100]],', grid: 2 },
        ]
    },
    map_zone_drops: {
        title: '地圖區域掉落表',
        tableName: 'map_zone_drops',
        viewUrl: (r) => r.map_id && PAGE('map/map.html', { map: r.map_id, zone: r.zone_name !== '全區' ? r.zone_name : '' }),
        sortScope: 'map_id', // 顯示順序是每張地圖各自排
        help: ["「所屬地圖」填地圖名稱；「區域名稱」要和「地圖區域管理」的分區名稱一樣，點分區時才會顯示這區的掉落。", "資料存檔後網站重新整理就會看到，不用推 GitHub。"],
        tableCols: ['所屬地圖', '區域名稱', '排序', '操作'],
        displayFields: ['map_id', 'zone_name', 'sort_id'],
        fields: [
            { id: 'map_id', label: '所屬地圖 (完全對應)', type: 'text', required: true, grid: 1, ref: 'map' },
            { id: 'sort_id', label: '排序', type: 'text', required: true, grid: 1 },
            { id: 'zone_name', label: '區域／關卡名稱（例：全區、1-1、1-2）', type: 'text', grid: 2, ref: 'zone', refMap: 'map_id', refAllow: ['全區'] },
            { id: 'monster_level', label: '怪物等級（例：41-51）', type: 'text', grid: 1, group: '基礎' },
            { id: 'def', label: '建議防禦', type: 'text', grid: 1 , group: '基礎' },
            { id: 'dodge', label: '建議閃避', type: 'text', grid: 1 , group: '基礎' },
            { id: 'element', label: '戰場五行', type: 'text', grid: 1 , group: '基礎', dupCheck: true },
            { id: 'drop_rubbish', label: '垃圾掉落物', type: 'textarea', grid: 2, group: '掉落', suggest: 'garbage' },
            { id: 'drop_heroes', label: '英雄卡', type: 'textarea', grid: 2, group: '掉落', suggest: 'heroes' },
            { id: 'drop_product', label: '產物', type: 'textarea', grid: 1, group: '掉落', dupCheck: true },
            { id: 'drop_equidcard', label: '裝備卡', type: 'textarea', grid: 1, group: '掉落', suggest: 'equipCard' },
            { id: 'drop_skillcard', label: '技能卡', type: 'textarea', grid: 1, group: '掉落', suggest: 'skillCard' },
            { id: 'drop_combo_old', label: '舊文片', type: 'textarea', grid: 1, group: '掉落', dupCheck: true },
            { id: 'drop_combo_new', label: '新文片', type: 'textarea', grid: 1, group: '掉落', dupCheck: true },
            { id: 'drop_other', label: '其他', type: 'textarea', grid: 1, group: '掉落', dupCheck: true },
        ]
    },
    random_quest: {
        title: '隨機任務',
        tableName: 'random_quest',
        markupKind: '隨機任務', // 特殊標記 ^&名稱|隨機任務&^ 會連到這裡
        image: (r) => splitNames(r.item_icons).map(n => '/mo_data/pic/random_quest/' + encodeURIComponent(n)),
        viewUrl: (r) => PAGE('quest/random_quest.html', { q: r.quest_name }),
        tableCols: ['任務名稱', '地點', '排序', '操作'],
        displayFields: ['quest_name', 'location', 'sort_id'],
        fields: [
            { id: 'quest_name', label: '任務名稱', type: 'text', required: true, grid: 1 , group: '基本資料'},
            { id: 'sort_id', label: '排序', type: 'text', required: true, grid: 1 , group: '基本資料'},
            { id: 'quest_type', label: '任務種類', type: 'select',options: ['一般任務', '稀有任務', '菁英任務', ''], grid: 1 , group: '基本資料'},
            { id: 'quest_lv', label: '任務等級', type: 'text', grid: 1 , group: '基本資料'},
            { id: 'location', label: '地點', type: 'text', grid: 1 , group: '基本資料', suggest: 'map', suggestWarn: false },
            { id: 'target_monster', label: '任務怪物', type: 'text', grid: 1 , group: '基本資料', suggest: 'monster' },
            { id: 'collect_item', label: '掉落物品', type: 'text', grid: 1,  group: '基本資料'},
            { id: 'amount', label: '數量需求', type: 'text', grid: 1,  group: '基本資料'},
            { id: 'item_icons', label: '道具圖檔名（放在 pic/random_quest/，多張用逗號分開，例：水劍虎牙.png）', type: 'textarea', grid: 2,  group: '基本資料'},
            { id: 'exp', label: '經驗', type: 'text', grid: 1, group: '獎勵' },
            { id: 'rewards', label: '道具', type: 'textarea', grid: 1, group: '獎勵', dupCheck: true },
            { id: 'map_id', label: '對應地圖(完全對照)', type: 'text', grid: 1, group: '地圖導航', ref: 'map' },
            { id: 'zone_name', label: '區域名稱(完全對照)', type: 'text', grid: 1, group: '地圖導航', ref: 'zone', refMap: 'map_id', refAllow: ['全區'] },
        ]
    },
    quest_star: {
        title: '星曜任務',
        tableName: 'quest_star',
        markupKind: '星曜任務', // 特殊標記 ^&名稱|星曜任務&^ 會連到這裡
        filterField: 'star',
        viewUrl: (r) => PAGE('quest/quest-star.html', { q: r.quest_name }),
        tableCols: ['分組', '任務名稱', '排序', '操作'],
        displayFields: ['star', 'quest_name', 'sort_id'],
        fields: [
            { id: 'star', label: '分組（分頁名稱，例：星曜任務1）', type: 'text', required: true, grid: 1, group: '基本資料' },
            { id: 'quest_name', label: '任務名稱', type: 'text', required: true, grid: 1, group: '基本資料' },
            { id: 'sort_id', label: '排序（數字小的在前）', type: 'number', required: true, grid: 1, group: '基本資料' },
            { id: 'start', label: '任務地區（起點 NPC）', type: 'text', grid: 1, group: '基本資料', suggest: 'npc', suggestWarn: false },
            { id: 'restriction', label: '任務條件', type: 'textarea', grid: 1, group: '基本資料', markup: 'highlight' },
            { id: 'material', label: '準備道具', type: 'textarea', grid: 1, group: '基本資料', markup: 'highlight' },
            { id: 'process', label: '任務流程（換行就是換行）', type: 'textarea', grid: 2, group: '內容', markup: 'highlight' },
            { id: 'award', label: '任務獎勵', type: 'textarea', grid: 1, group: '內容', markup: 'highlight' },
            { id: 'remark', label: '備註', type: 'textarea', grid: 1, group: '內容', markup: 'highlight' },
        ]
    },
    quest_job: {
        title: '轉職任務',
        tableName: 'quest_job',
        markupKind: '轉職任務', // 特殊標記 ^&名稱|轉職任務&^ 會連到這裡
        image: (r) => [r.image && '/mo_data/pic/quest/' + encodeURIComponent(r.image)],
        viewUrl: (r) => PAGE('quest/quest-job.html', { q: r.quest_name }),
        tableCols: ['排序', '任務名稱', '操作'],
        displayFields: ['sort_id', 'quest_name'],
        fields: [
            { id: 'quest_name', label: '任務名稱', type: 'text', required: true, grid: 1, group: '基本資料' },
            { id: 'sort_id', label: '排序（也是步驟順序，數字小的在前）', type: 'number', required: true, grid: 1, group: '基本資料' },
            { id: 'restriction', label: '任務條件', type: 'text', grid: 1, group: '基本資料', markup: 'highlight' },
            { id: 'image', label: '參考圖檔名（放在 pic/quest/，例：銅鏡位置.jpg）', type: 'text', grid: 1, group: '基本資料' },
            { id: 'process', label: '任務流程（「1.」「2.」開頭的行會變成可打勾的步驟；※、● 等沒編號的行是上一步的說明）', type: 'textarea', grid: 2, group: '內容', markup: 'highlight' },
            { id: 'award', label: '任務獎勵', type: 'textarea', grid: 1, group: '內容', markup: 'highlight' },
            { id: 'remark', label: '備註', type: 'textarea', grid: 1, group: '內容', markup: 'highlight' },
        ]
    },
    quest_rebirth: {
        title: '轉生任務',
        tableName: 'quest_rebirth',
        filterField: 'section',
        viewUrl: () => PAGE('quest/quest-rebirth.html'),
        tableCols: ['排序', '區塊', '步驟', '標題', '操作'],
        displayFields: ['sort_id', 'section', 'step_label', 'title'],
        fields: [
            { id: 'section', label: '區塊（卡片標題，相同的會放在同一張卡片）', type: 'text', required: true, grid: 1, group: '基本資料' },
            { id: 'sort_id', label: '排序（數字小的在前）', type: 'number', required: true, grid: 1, group: '基本資料' },
            { id: 'step_label', label: '步驟標籤（例：步驟一；不是步驟就留空）', type: 'text', grid: 1, group: '基本資料' },
            { id: 'title', label: '步驟標題', type: 'text', grid: 1, group: '基本資料' },
            { id: 'image', label: '圖片檔名（放在 pic/quest/，例：轉生路線.jpg）', type: 'text', grid: 2, group: '基本資料' },
            { id: 'content', label: '內容：**文字**＝重點色｜@ 標籤：數值＝小資訊卡｜| 欄1 | 欄2 |＝表格（第一行是表頭）｜座標 (32，71) 自動標示', type: 'textarea', grid: 2, group: '內容', markup: 'highlight' },
        ]
    },
    game_systems: {
        title: '遊戲系統清單管理',
        tableName: 'game_systems',
        filterField: 'category',
        tableCols: ['順序', '分類', '名稱', '檔案名稱', '操作'],
        displayFields: ['sort_id', 'category', 'title', 'file_name'],
        fields: [
            { id: 'title', label: '名稱', type: 'text', required: true, grid: 1 },
            { id: 'file_name', label: '網址代號', type: 'text', required: true, grid: 1, hint: '網址 ?sys= 後面的名字，英文小寫＋.html，例：bank.html。新文章不用真的建檔案，取一個沒用過的名字就好' },
            { id: 'sort_id', label: '排序', type: 'text', grid: 1 },
            { id: 'category', label: '側欄分類', type: 'select', options: ['近期改版', '英雄養成', '卡片強化', '便利與資源', '家族與社交'], grid: 1 },
            { id: 'aliases', label: '關鍵字定義', type: 'text', grid: 2, dupCheck: true },
            { id: 'is_active', label: '開啟與否', grid: 2 ,type: 'select',options: ['true', 'false']},
            { id: 'content', label: '文章內容', type: 'richtext', grid: 3, group: '文章內容', hint: '存檔後網站馬上換成這裡的內容。留空的話，網站會改讀 sys/備援/ 資料夾裡同名的舊檔' },
        ]
    },
    mapdescription: {
        title: '洞窟走法管理',
        tableName: 'mapdescription',
        viewUrl: () => PAGE('map/mapdescription.html'),
        tableCols: ['順序', '名稱', '檔案名稱', '操作'],
        displayFields: ['sort_id', 'title', 'file_name'],
        fields: [
            { id: 'title', label: '名稱', type: 'text', required: true, grid: 1 },
            { id: 'file_name', label: '檔案名稱HTML', type: 'text', grid: 1 },
            { id: 'sort_id', label: '排序', type: 'text', grid: 1 },
            { id: 'aliases', label: '關鍵字定義', type: 'text', grid: 2 },
            { id: 'is_active', label: '開啟與否', grid: 2 ,type: 'select',options: ['true', 'false']},
        ]
    },

    events: {
        title: '官方活動管理',
        tableName: 'events',
        tableCols: ['活動名稱', '開始日期', '活動結束時間', '操作'],
        displayFields: ['title', 'start_date', 'end_date'],
        fields: [
            { id: 'title', label: '活動名稱', type: 'text', required: true, grid: 1 },
            { id: 'url', label: '活動連結', type: 'text', grid: 2 },
            { id: 'start_date', label: '開始日期', type: 'date', grid: 1 },
            { id: 'end_date', label: '活動結束日期', type: 'date', grid: 2, noToday: true },
            { id: 'is_active', label: '手動啟用/停用開關', grid: 2 ,type: 'select',options: ['true', 'false']},
        ]
    },

    // --------------------------------------------------
    // 技能與職業系統管理
    // --------------------------------------------------
    job_classes: {
        title: '職業資料管理',
        tableName: 'job_classes',
        tableCols: ['職業ID', '職業名稱', '轉職前後(1/2)', '排序', '操作'],
        displayFields: ['id', 'name', 'job_tier', 'sort_id'],
        fields: [
            { id: 'id', label: '職業ID (如 swordsman)', type: 'text', required: true, grid: 1 },
            { id: 'name', label: '職業名稱', type: 'text', required: true, grid: 1 },
            {
                id: 'parent_id', label: '轉職前職業（基礎職業選「無」）', type: 'select', grid: 1,
                relation: { targetTable: 'job_classes', idField: 'id', nameField: 'name' }
            },
            { id: 'job_tier', label: '1=轉職前,2=轉職後', type: 'text', required: true, grid: 1 },
            { id: 'req_first_job_points', label: '原先用意是技能點數(暫無使用)', type: 'text', required: true, grid: 1 },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 }
        ]
    },
    skills: {
        title: '技能主資料管理',
        tableName: 'skills',
        tableCols: ['技能ID', '技能名稱', '對應職業', '最高等級', '操作'],
        displayFields: ['id', 'name', 'job_id', 'max_level'],
        fields: [
            { id: 'id', label: '技能ID (如 sk_sw_01)', type: 'text', required: true, grid: 1, group: '基礎資訊' },
            { id: 'name', label: '技能名稱', type: 'text', required: true, grid: 1, group: '基礎資訊' },
            {
                id: 'job_id', label: '對應職業', type: 'select', required: true, grid: 1, group: '基礎資訊',
                // 下拉選單選項從職業資料（job_classes）載入
                relation: { targetTable: 'job_classes', idField: 'id', nameField: 'name' }
            },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1, group: '基礎資訊' },
            { id: 'skill_type', label: '技能種類', type: 'text', grid: 1, group: '基礎資訊' },

            { id: 'activation_type', label: '技能類型', type: 'text', grid: 1, group: '樹狀設定' },
            { id: 'max_level', label: '最高等級', type: 'number', grid: 1, group: '樹狀設定' },
            { id: 'req_character_level', label: '需求角色等級', type: 'number', grid: 1, group: '樹狀設定' },
            {
                id: 'req_skill_id', label: '前置技能需求', type: 'select', grid: 1, group: '樹狀設定',
                relation: { targetTable: 'skills', idField: 'id', nameField: 'name' }
            },
            { id: 'req_skill_level', label: '前置技能需求等級', type: 'text', placeholder: '如: sk_sw_01:3', grid: 1, group: '樹狀設定' },

            { id: 'grid_x', label: '網格 X 座標 (技能樹用)', type: 'number', grid: 1, group: '技能樹排版' },
            { id: 'grid_y', label: '網格 Y 座標 (技能樹用)', type: 'number', grid: 1, group: '技能樹排版' },
            { id: 'icon_url', label: '圖示路徑/名稱(無作用)', type: 'text', grid: 2, group: '技能樹排版' },

            { id: 'description', label: '技能簡介', type: 'textarea', grid: 3, group: '其他' }
        ]
    },
    skill_levels: {
    title: '技能各等級數據管理',
    tableName: 'skill_levels',
    // 💡 1. 將表頭名稱改成更直覺的名稱
    tableCols: ['所屬技能', '等級', '冷卻(s)', 'MP消耗', '威力%', '操作'],
    displayFields: ['skill_id', 'level', 'cooldown', 'mp_cost', 'power_rate'],
    fields: [
        { 
            id: 'skill_id', 
            label: '對應技能', 
            type: 'select', // 💡 2. 改為下拉選單類型
            required: true, 
            grid: 1, 
            group: '核心設定',
            // 💡 3. 新增關聯對照設定
            relation: {
                targetTable: 'skills', // 對照 TABLE_CONFIGS 中的 skills 設定
                idField: 'id',         // 對照的欄位 ID
                nameField: 'name'      // 要抓取顯示的技能名稱欄位
            }
        },
        { id: 'id', label: '編碼', type: 'number', required: true, grid: 1, group: '核心設定' },
        { id: 'level', label: '技能等級 (1-10)', type: 'number', required: true, grid: 1, group: '核心設定' },
        { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1, group: '核心設定' },

        { id: 'cooldown', label: '冷卻時間 (秒)', type: 'number', grid: 1, group: '消耗與冷卻' },
        { id: 'mp_cost', label: 'MP 消耗', type: 'number', grid: 1, group: '消耗與冷卻' },
        { id: 'hp_cost', label: 'HP 消耗', type: 'number', grid: 1, group: '消耗與冷卻' },
        { id: 'sp_cost', label: 'SP 消耗', type: 'number', grid: 1, group: '消耗與冷卻' },

        { id: 'cast_time', label: '吟唱/施法時間 (秒)', type: 'number', grid: 1, group: '效果數值' },
        { id: 'duration', label: '持續時間 (秒)', type: 'number', grid: 1, group: '效果數值' },
        { id: 'power_rate', label: '威力倍率/傷害 (%)', type: 'number', grid: 1, group: '效果數值' },
        { id: 'target_count', label: '影響目標數量', type: 'number', grid: 1, group: '效果數值' },

        { id: 'description', label: '該等級專屬說明', type: 'textarea', grid: 3, group: '額外說明' },
        { id: 'extra_data', label: '額外 JSON 數據', type: 'textarea', grid: 3, group: '額外說明' }
    ]
},

monsters: {
    title: '怪物圖鑑',
    tableName: 'monsters',
    markupKind: '怪物', // 特殊標記 ^&名稱|怪物&^ 會連到這裡
        viewUrl: (r) => r.name && PAGE('map/monsters.html', { name: r.name }),
        help: ["怪物名稱不能重複。「地圖出沒怪物」和「分區出沒怪物」都是用名稱對到這裡，改名時那兩頁也要一起改。", "「出沒地圖」是怪物列表上顯示的文字（用「、」分隔）。在「地圖出沒怪物」或「分區出沒怪物」存檔時會自動補上地圖名稱；刪除時不會自動拿掉，要自己回來改。", "「小隊長」選 true＝這隻怪只會以小隊長身分出現，網站會加上「小隊長」標籤。「特殊標籤」填了（例如 世界王）會改顯示金色的那個標籤，地圖的出沒怪物也會跟著標。", "「防禦／閃避」是怪物自己的數值，只顯示在怪物詳細頁，不會影響地圖。玩家去那張地圖需要的「建議防禦／建議閃避」填在「地圖區域掉落」。", "「屬性」目前網站不顯示（欄位保留）。「行為、技能、掉落、備註」有填就會顯示在怪物詳細頁，沒填就不顯示。", "資料存檔後網站重新整理就會看到，不用推 GitHub。"],
    tableCols: ['排序', '怪物名稱', '最低等級', '最高等級', '出沒地圖', '操作'],
    displayFields: ['sort_id', 'name', 'level_min', 'level_max', 'maps'],
    fields: [
        { id: 'name', label: '怪物名稱', type: 'text', required: true, grid: 1, group: '基本資料' },
        { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1, group: '基本資料' },
        { id: 'is_boss', label: '小隊長（只當小隊長的怪）', type: 'select', options: ['false', 'true'], grid: 1, group: '基本資料' },
        { id: 'boss_tag', label: '特殊標籤（例如 世界王）', type: 'text', grid: 1, group: '基本資料', hint: '有填就顯示金色標籤，取代「小隊長」；不用就留空' },
        { id: 'level_min', label: '最低等級', type: 'number', grid: 1, group: '基本資料' },
        { id: 'level_max', label: '最高等級', type: 'number', grid: 1, group: '基本資料' },
        { id: 'element', label: '屬性（網站暫不顯示）', type: 'select', options: ['', '金', '木', '水', '火', '土', '無'], grid: 1, group: '基本資料' },
        { id: 'maps', label: '出沒地圖（用、分隔，網站列表顯示用）', type: 'textarea', grid: 3, group: '基本資料', suggest: 'map', fillButton: 'mapsFromSpawns' },
        { id: 'behavior', label: '行為（主動/被動等）', type: 'text', grid: 1, group: '實測資料', dupCheck: true },
        { id: 'def', label: '防禦', type: 'number', grid: 1, group: '實測資料', hint: '怪物自己的防禦，只顯示在怪物圖鑑；玩家的建議防禦填在「地圖區域掉落」' },
        { id: 'dodge', label: '閃避', type: 'number', grid: 1, group: '實測資料', hint: '怪物自己的閃避，只顯示在怪物圖鑑；玩家的建議閃避填在「地圖區域掉落」' },
        { id: 'skills', label: '技能', type: 'textarea', grid: 3, group: '實測資料', dupCheck: true },
        { id: 'drops', label: '掉落', type: 'textarea', grid: 3, group: '實測資料', dupCheck: true },
        { id: 'note', label: '備註', type: 'textarea', grid: 3, group: '實測資料' }
    ]
},

map_npcs: {
        title: '地圖 NPC',
        tableName: 'map_npcs',
        viewUrl: (r) => r.map_name && PAGE('map/map.html', { map: r.map_name, npc: r.npc_name }),
        sortScope: 'map_name', // 顯示順序是每張地圖各自排
        help: ["網站地圖視窗的「NPC」分頁和地圖上的 NPC 標記讀這裡。地圖名稱要和「地圖資訊」一模一樣。", "座標 X／Y 是標在地圖上的位置（範圍同「地圖資訊」的最大X／最大Y，左上角是 0,0）。用表單最下面的「在地圖上點選座標」直接點最方便，也看得到同地圖其他 NPC 的位置。", "「網站顯示」選隱藏就不會出現在網站上，資料保留。之前只是聊天、和任務無關的 NPC 已經設成隱藏，之後想放出來改成顯示就好。", "「類型」：復活點會排在最前面；其他是任務、風水勘查師。「NPC 對話」網站不顯示，只是留著參考。", "NPC 在屋子裡面時：「在哪間屋子裡」填屋名（例：藥廬），座標點那間房子的門口。網站會用小房子圖示，點開寫「在藥廬裡，從這扇門進去」。", "資料存檔後網站重新整理就會看到，不用推 GitHub。"],
        coordPicker: { mapField: 'map_name' },
        orderBy: 'map_name',
        tableCols: ['地圖', 'NPC', '類型', '網站顯示', '操作'],
        displayFields: ['map_name', 'npc_name', 'kind', 'visible'],
        fields: [
            { id: 'map_name', label: '所屬地圖 (完全對應)', type: 'text', required: true, grid: 1, ref: 'map' },
            { id: 'npc_name', label: 'NPC 名稱', type: 'text', required: true, grid: 1 },
            { id: 'kind', label: '類型', type: 'select', options: ['任務', '風水勘查師', '復活點', '其他'], grid: 1 },
            { id: 'visible', label: '網站顯示', type: 'select', options: ['顯示', '隱藏'], grid: 1 },
            { id: 'room', label: '在哪間屋子裡（屋外留空）', type: 'text', grid: 1, hint: '例：藥廬。有填＝網站用小房子圖示，座標請點那間房子的門口' },
            { id: 'x', label: '地圖座標 X', type: 'number', grid: 1, hint: '可用最下面的「在地圖上點選座標」' },
            { id: 'y', label: '地圖座標 Y', type: 'number', grid: 1, hint: '左上角是 0,0，往下越大' },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'chat', label: 'NPC 對話', type: 'textarea', grid: 3 },
            { id: 'note', label: '備註', type: 'textarea', grid: 3 }
        ]
    },
map_portals: {
        title: '地圖傳點',
        tableName: 'map_portals',
        viewUrl: (r) => r.map_name && PAGE('map/map.html', { map: r.map_name }),
        sortScope: 'map_name', // 顯示順序是每張地圖各自排
        help: ["一筆＝地圖上的一個出口。網站會在地圖上畫紫色傳點、在出口清單列「往 ○○」，點了就跳到「通往地圖」，並出現「回到上一張」。", "「通往地圖」要和「地圖資訊」的地圖名稱一模一樣才點得過去；名稱對不上或留空時，只會顯示名字、不能跳。", "座標 X／Y 是出口在地圖上的位置（範圍同「地圖資訊」的最大X／最大Y，左上角是 0,0）。用表單最下面的「在地圖上點選座標」直接點最方便，也看得到同地圖已經有的傳點。", "還沒有傳點的地圖（例如瑤琳仙境、藏玄洞2～6、真修洞1～6、寒冰洞、迷蹤列島）可以自己新增。「網站顯示」選隱藏＝暫時不顯示；「備註」只有後台看得到。", "資料存檔後網站重新整理就會看到，不用推 GitHub。"],
        coordPicker: { mapField: 'map_name' },
        orderBy: 'map_name',
        tableCols: ['地圖', '通往', '網站顯示', '操作'],
        displayFields: ['map_name', 'to_map', 'visible'],
        fields: [
            { id: 'map_name', label: '傳點所在地圖 (完全對應)', type: 'text', required: true, grid: 1, ref: 'map' },
            { id: 'to_map', label: '通往地圖 (要和地圖名稱一樣才能點了跳過去)', type: 'text', grid: 1, ref: 'map' },
            { id: 'visible', label: '網站顯示', type: 'select', options: ['顯示', '隱藏'], grid: 1 },
            { id: 'x', label: '地圖座標 X', type: 'number', grid: 1, hint: '可用最下面的「在地圖上點選座標」' },
            { id: 'y', label: '地圖座標 Y', type: 'number', grid: 1, hint: '左上角是 0,0，往下越大' },
            { id: 'sort_id', label: '顯示順序', type: 'number', grid: 1 },
            { id: 'note', label: '備註', type: 'textarea', grid: 3 }
        ]
    },
monster_spawns: {
    title: '地圖出沒怪物',
    tableName: 'monster_spawns',
    batchAdd: { zone: false },
    autoLevel: { mapField: 'map_name', monsterField: 'monster_name' },
        viewUrl: (r) => r.map_name && PAGE('map/map.html', { map: r.map_name }),
        help: ["一筆＝某張地圖會出現某隻怪。地圖名稱要和「地圖資訊」一樣、怪物名稱要和「怪物圖鑑」一樣，網站才連得起來。", "網站地圖視窗的「出沒怪物」分頁、怪物詳細頁的出沒地圖都讀這裡；地圖顯示的「怪物等級」也是用這裡的最低～最高等級自動算出來的。", "同一張地圖、同一隻怪只能有一筆（資料庫有限制，重複會存不進去）。「小隊長」選 true＝在這張地圖是以小隊長出現。", "分區裡各有哪些怪，是另一頁「分區出沒怪物」。", "資料存檔後網站重新整理就會看到，不用推 GitHub。"],
    orderBy: 'map_name',
    tableCols: ['地圖', '怪物名稱', '最低等級', '最高等級', '操作'],
    displayFields: ['map_name', 'monster_name', 'level_min', 'level_max'],
    fields: [
        { id: 'map_name', label: '地圖名稱（要和地圖資訊的名稱一樣）', type: 'text', required: true, grid: 1, ref: 'map' },
        { id: 'monster_name', label: '怪物名稱（要和怪物圖鑑的名稱一樣）', type: 'text', required: true, grid: 1, ref: 'monster' },
        { id: 'level_min', label: '最低等級', type: 'number', grid: 1 },
        { id: 'level_max', label: '最高等級', type: 'number', grid: 1 },
        { id: 'is_leader', label: '小隊長', type: 'select', options: ['false', 'true'], grid: 1 },
        { id: 'element', label: '屬性（網站暫不顯示）', type: 'select', options: ['', '金', '木', '水', '火', '土', '無'], grid: 1 }
    ]
},

monster_zone_spawns: {
    title: '分區出沒怪物',
    tableName: 'monster_zone_spawns',
    batchAdd: { zone: true },
    autoLevel: { mapField: 'map_name', monsterField: 'monster_name', fromSpawns: true },
        viewUrl: (r) => r.map_name && PAGE('map/map.html', { map: r.map_name, zone: r.zone_name }),
    help: ["在網站地圖點分區按鈕時，「出沒怪物」分頁會改列這裡該區的怪物，怪物等級也會改成該區的範圍；取消選取就回到全圖。", "地圖名稱、區域名稱要和「地圖區域管理」完全一樣；怪物名稱要和「怪物圖鑑」一樣。同地圖、同分區、同一隻怪只能一筆。", "某個分區在這裡沒有資料時，網站就顯示全圖的怪物（該地圖要先有「地圖出沒怪物」資料）。", "資料存檔後網站重新整理就會看到，不用推 GitHub。"],
    orderBy: 'map_name',
    tableCols: ['地圖', '區域', '怪物名稱', '最低等級', '最高等級', '操作'],
    displayFields: ['map_name', 'zone_name', 'monster_name', 'level_min', 'level_max'],
    fields: [
        { id: 'map_name', label: '地圖名稱（要和地圖資訊一樣）', type: 'text', required: true, grid: 1, ref: 'map' },
        { id: 'zone_name', label: '區域名稱（要和地圖區域管理一樣）', type: 'text', required: true, grid: 1, ref: 'zone', refMap: 'map_name' },
        { id: 'monster_name', label: '怪物名稱（要和怪物圖鑑一樣）', type: 'text', required: true, grid: 1, ref: 'monster' },
        { id: 'level_min', label: '最低等級', type: 'number', grid: 1 },
        { id: 'level_max', label: '最高等級', type: 'number', grid: 1 },
        { id: 'is_leader', label: '小隊長', type: 'select', options: ['false', 'true'], grid: 1 }
    ]
},

world_drop_tiers: {
    title: '世界掉落(官方提供)',
    tableName: 'world_drop_tiers',
        viewUrl: () => PAGE('map/world-drops.html'),
    tableCols: ['排序', '最低等級', '最高等級', '裝備卡', '主動技能卡', '英雄卡', '操作'],
    displayFields: [ 'sort_id', 'min_lv', 'max_lv', 'drop_card_equip', 'drop_card_active', 'drop_card_hero'],
    fields: [
        { id: 'sort_id', label: '排序 (sort_id)', type: 'number', required: true, grid: 1, group: '基礎資訊' },
        { id: 'min_lv', label: '最低等級', type: 'number', required: true, grid: 1, group: '基礎資訊' },
        { id: 'max_lv', label: '最高等級', type: 'number', required: true, grid: 1, group: '基礎資訊' },
        
        { id: 'drop_transform', label: '變身劑 / 還我漂漂水', type: 'textarea', grid: 3, group: '變身類', dupCheck: true },
        
        { id: 'drop_card_equip', label: '裝備卡', type: 'textarea', grid: 3, group: '卡片類', suggest: 'equipCard' },
        { id: 'drop_card_active', label: '主動技能卡', type: 'textarea', grid: 3, group: '卡片類', suggest: 'activeCard' },
        { id: 'drop_card_passive', label: '被動技能卡', type: 'textarea', grid: 3, group: '卡片類', suggest: 'passiveCard' },
        { id: 'drop_card_hero', label: '英雄卡', type: 'textarea', grid: 3, group: '卡片類', suggest: 'heroes' },
        
        { id: 'drop_recipes', label: '配方書', type: 'textarea', grid: 3, group: '配方與文片', dupCheck: true },
        { id: 'drop_texts', label: '文片', type: 'textarea', grid: 3, group: '配方與文片', dupCheck: true },

        { id: 'drop_materials', label: '材料類 (符石/種子/珍珠粉/生變/寶石)', type: 'textarea', grid: 3, group: '材料與消耗品', dupCheck: true },
        { id: 'drop_other', label: '其他類 (電池/香/藥丸/修為丹)', type: 'textarea', grid: 3, group: '材料與消耗品', dupCheck: true },
    ]
}
};

// 操作流程：列在頁面說明區塊最上面。steps 照順序填，page 是左側選單的 data-page，tip 是走到那一步時的提示
export const PAGE_FLOWS = [
    {
        title: '新增一張地圖的順序',
        steps: [
            { page: 'detailed_map', label: '地圖資訊', tip: '先新增地圖，填「基礎資訊」和「地圖導航」。舊欄位不用理。' },
            { page: 'map_polygon_zones', label: '畫分區', tip: '在地圖上畫 1區、2區的範圍。這張圖不分區就跳過。' },
            { page: 'map_zone_drops', label: '區域掉落', tip: '每一區填一筆掉落、建議防禦／閃避、戰場五行。不分區的地圖，區域名稱填「全區」。' },
            { page: 'monsters', label: '怪物圖鑑', tip: '只補圖鑑裡還沒有的怪；已經有的不用再加。' },
            { page: 'monster_zone_spawns', label: '分區怪物', tip: '填每一區有哪些怪、在這區幾級。第 6 步沒有的怪會自動補進去。不分區就跳過。' },
            { page: 'monster_spawns', label: '地圖怪物', tip: '整張地圖有哪些怪、幾級。有做第 5 步的，這裡檢查等級就好；不分區的地圖直接在這裡填。' },
        ],
    },
];
