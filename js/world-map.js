// 世界地圖（可點）：用格子資料畫出各地圖的相對位置，點格子開地圖，路線查詢的路線會在圖上亮起來
// 只用到 map.html 裡的 <div id="world-map"></div>；開地圖沿用 map.js 的 window.openMapDetail
// 路線由 map-route.js 用 'mo:route' 事件送過來
(function () {
  const host = document.getElementById('world-map');
  if (!host) return;
  host.classList.add('area-diagram'); // 沿用區域連接圖的配色

  // ---------- 版面資料 ----------
  // [顯示名稱, 欄, 列, 種類, 對應的地圖(省略＝同名)]；種類：n 一般、d 洞穴/迷宮、t 城鎮、s 特殊
  const range = (pre, n, post = '', from = 1) => Array.from({ length: n }, (_, i) => `${pre}${i + from}${post}`);
  const CN = ['一', '二', '三', '四', '五', '六', '七'];
  const cnRange = (pre, n, post) => CN.slice(0, n).map((c) => `${pre}${c}${post}`);
  const NODES = [
    ['藏玄洞1F-7F', 5, 0, 'd', cnRange('藏玄洞第', 7, '層')],
    ['妖邪洞鎖殿(14)', 3, 1, 'd', ['妖邪洞鎖殿']],
    ['同心林', 4, 1, 'n'], ['葬心塚', 5, 1, 'n'], ['哭腸崖', 6, 1, 'n'],
    ['玄冥煉獄(71)', 7, 1, 'n', ['玄冥煉獄']],
    ['妖邪洞犧殿', 2, 2, 'd'], ['妖邪洞迷殿(13)', 3, 2, 'd', ['妖邪洞迷殿']],
    ['祈願湖', 4, 2, 'n'], ['赤羽村', 5, 2, 't'], ['飛鶴山', 7, 2, 'n'],
    ['鬼煞洞1F-3F', 8, 2, 'd', cnRange('鬼煞洞第', 3, '層')],
    ['地下墳場', 1, 3, 's'], ['妖邪洞曲腸道', 2, 3, 'd'], ['妖邪洞惑殿(12)', 3, 3, 'd', ['妖邪洞惑殿']],
    ['皇陵', 4, 3, 'd', ['神道', '皇陵前殿', '皇陵中殿', '皇陵迴廊', '皇陵通道', '皇陵正殿']],
    ['天朝山', 5, 3, 'n'], ['昌碇', 6, 3, 't'], ['北邙山', 7, 3, 'n'], ['北山靈泉', 8, 3, 'n'], ['琅琊山', 9, 3, 'n'],
    ['赤松林', 11, 3, 'n'], ['修羅洞', 12, 3, 'd', ['修羅洞_入口', '修羅洞_迷惘', '修羅洞_狂亂', '修羅洞_煉獄', '修羅洞_深淵']],
    ['妖邪洞初殿(11)', 3, 4, 'd', ['妖邪洞初殿']], ['峨嵋山區 ↓', 4, 4, 'g', ['峨嵋山', '雷爵村', '天山', '靈山', '泰山', '瑤池仙境', '池底洞窟', '垃圾場第一層', '垃圾場第二層', '金嗷洞一樓', '金嗷洞二樓', '金嗷洞三樓']],
    ['齊山密穴', 6, 4, 'n'], ['北門關', 7, 4, 'n'], ['回春谷入口', 8, 4, 'n'], ['回春谷', 9, 4, 'n'],
    ['翠竹林', 11, 4, 'n'], ['琉球仙島(69)', 12, 4, 'n', ['琉球仙島']],
    ['陽燧山1.2', 1, 5, 'd', ['陽燧山', '陽燧山第一層', '陽燧山第二層']],
    ['臥虎高原', 3, 5, 'n'], ['雲海村', 4, 5, 't'], ['七星壇', 5, 5, 'n'], ['杏花谷', 6, 5, 'n'], ['北都道', 7, 5, 'n'], ['蕈菇林', 11, 5, 'n'],
    ['羅煞洞1F-5F', 0, 6, 'd', cnRange('羅煞洞-第', 5, '層')],
    ['可汗沙漠', 1, 6, 'n'], ['巨門關', 2, 6, 'n'], ['川都', 3, 6, 't'], ['西門關', 4, 6, 'n'], ['匯星高原', 5, 6, 'n'],
    ['西都道', 6, 6, 'n'], ['京城(地牢)', 7, 6, 't', ['京城', '地牢', '水牢', '火牢', '死牢', '末日京城']],
    ['東都道', 8, 6, 'n'], ['東門關', 9, 6, 'n'], ['梁山', 10, 6, 't'],
    ['西桑耶沙漠', 0, 7, 'n'], ['桑耶市集', 1, 7, 't'], ['東桑耶沙漠', 2, 7, 'n'], ['荒骨高原', 3, 7, 'n'],
    ['迷茫古墳', 4, 7, 'd'], ['伏龍洞', 5, 7, 'd'], ['碧沙湖', 6, 7, 'n'], ['南都道', 7, 7, 'n'], ['青葉村', 8, 7, 'n', ['青葉村', '青葉礦坑']],
    ['地煞洞1F-2F', 9, 7, 'd', range('地煞洞第', 2, '層')],
    ['南桑耶沙漠', 1, 8, 'n'], ['烈焰山徑', 3, 8, 'n'], ['天煞洞1F-2F', 6, 8, 'd', range('天煞洞第', 2, '層')],
    ['飛煞洞窟', 8, 8, 's', ['飛煞洞']], ['幽納洞窟1F-2F', 9, 8, 'd', ['幽納洞窟1F', '幽納洞窟2F']],
    ['遺跡之泉', 1, 9, 'n'], ['烈焰山腳', 3, 9, 'n'], ['幽納原野1.2', 9, 9, 'n', range('幽納原野', 2)],
    ['南門關', 7, 9.5, 'n'],
    ['烈焰山谷(1.2.3)', 3, 10, 'n', range('烈焰山谷', 3)], ['幽納古林', 9, 10, 'n'],
    ['蒼龍洞', 8, 10.5, 'd'],
    ['烈焰山峰', 3, 11, 'n'], ['迷蹤列島', 9, 11, 'n'], ['巨岩村', 10, 11, 't'],
    ['月鏡湖', 7, 11.5, 'n'], ['潛龍潭', 8, 11.5, 'n'],
    ['烈焰秘境(1.2)', 3, 12, 'n', range('烈焰秘境', 2)], ['蓬萊仙島', 10, 12, 'n'], ['蓬萊秘境', 11, 12, 'n'],
    ['東海龍宮', 11, 13, 'n', ['東海龍宮', '龍宮大殿']], ['寂靜死海', 12, 13, 'n'],
    ['郡業', 7, 13.5, 't'], ['南揚湖', 8, 13.5, 'n'], ['虎臂水洞1F-2F', 9, 13.5, 'd', ['虎臂水洞1', '虎臂水洞2', '虎臂水洞3', '虎臂隱藏地圖']],
    ['寒冰洞', 10, 14, 'd'], ['大漩渦', 11, 14, 'n'], ['惡龍秘窟1F-4F', 12, 14, 'd', range('惡龍秘窟第', 4, '層')],
    ['沰水道', 7, 14.5, 'n'], ['地下水道1F-4F', 8, 14.5, 'd', range('地下水道第', 4, '層')],
    ['地下通道', 6, 15.5, 'd'], ['銀沙河', 7, 15.5, 'n'],
    ['寧虎林', 6, 16.5, 'n'], ['濯足澗1.2', 8, 16.5, 'd', range('濯足澗', 2)],
    ['江河鎮', 8, 17.5, 't'], ['瑤琳仙境1.2.3', 8, 18.5, 'd', range('瑤琳仙境', 3)],
  ];
  // 仙界＋峨嵋山區塊（放在左下，欄 0 起、列 XR 起；瑤池仙境那排是列 -1）
  const XR = 14.6;
  const XJ = [
    // 峨嵋山一帶（排法和「峨嵋山(雷爵村)」分頁相同）
    ['池底洞窟', 3, -1, 'd'], ['瑤池仙境', 4, -1, 'n'], ['天山', 4, 0, 'n'], ['靈山', 4, 1, 'n'],
    ['垃圾場第二層', 1, 0.5, 'd'], ['垃圾場第一層', 2, 0.5, 'd'], ['雷爵村', 3, 0.5, 't'],
    ['金嗷洞三樓', 1, 2, 'd'], ['金嗷洞二樓', 2, 2, 'd'], ['金嗷洞一樓', 3, 2, 'd'], ['泰山', 4, 2, 'n'],
    ['峨嵋山', 4, 4, 'n'],
    // 仙界
    ['玉虛宮', 0, 0, 'n'], ['真修洞第六層', 0, 1, 'd'], ['真修洞第五層', 0, 2, 'd'], ['真修洞第四層', 0, 3, 'd'],
    ['雲霄洞', 3, 3, 'd'], ['華山', 4, 3, 'n'],
    ['真修洞第三層', 0, 4, 'd'], ['真修洞第二層', 1, 4, 'n'], ['真修洞第一層', 2, 4, 'd'], ['崑崙山', 3, 4, 'n'],
    ['金光洞', 0, 5, 'd'], ['玄日峰', 1, 5, 'n'], ['夕之朝雲', 2, 5, 'n'], ['滄之雲海', 3, 5, 'n'],
    ['雲海村 ↑', 4, 5, 'g', ['雲海村']],
    ['玄日崖', 0, 6, 'n'], ['玄日洞上層', 1, 6, 'd'], ['工作區1', 3, 6, 'n'], ['幻之烏雲', 4, 6, 'n'], ['奔雷嶺', 5, 6, 'd'],
    ['玄日岩', 0, 7, 'n'], ['玄日洞下層', 1, 7, 'd'], ['墨家名穴', 2, 7, 'd'], ['工作區2', 3, 7, 'n'], ['幽冥深淵', 4, 7, 'n'], ['盤古旛陣', 5, 7, 'n'],
    ['妖邪迷宮', 1, 8, 's'], ['工作區3', 3, 8, 'n'], ['工作區4', 4, 8, 'n'], ['工作區5', 5, 8, 'n'],
  ].map(([l, c, r, t, m]) => [l, c, r + XR, t, m]);

  // 連線：[A, B, 虛線?, 經過的點(像素)]
  const L = (a, b, dash, via) => ({ a, b, dash: !!dash, via });
  const EDGES = [
    // 妖邪洞、川都、烈焰山
    L('妖邪洞鎖殿(14)', '妖邪洞迷殿(13)'), L('妖邪洞迷殿(13)', '妖邪洞惑殿(12)'), L('妖邪洞惑殿(12)', '妖邪洞初殿(11)'),
    L('妖邪洞初殿(11)', '臥虎高原'), L('臥虎高原', '川都'), L('川都', '荒骨高原'), L('荒骨高原', '烈焰山徑'),
    L('烈焰山徑', '烈焰山腳'), L('烈焰山腳', '烈焰山谷(1.2.3)'), L('烈焰山谷(1.2.3)', '烈焰山峰'), L('烈焰山峰', '烈焰秘境(1.2)'),
    L('妖邪洞犧殿', '妖邪洞迷殿(13)'), L('地下墳場', '妖邪洞曲腸道'), L('妖邪洞曲腸道', '妖邪洞惑殿(12)'),
    // 昌碇一帶
    L('同心林', '葬心塚'), L('葬心塚', '哭腸崖'), L('藏玄洞1F-7F', '葬心塚'), L('葬心塚', '赤羽村'),
    L('同心林', '祈願湖'), L('祈願湖', '赤羽村'), L('赤羽村', '昌碇'),
    L('皇陵', '天朝山'), L('天朝山', '昌碇'), L('昌碇', '北邙山'), L('昌碇', '飛鶴山'),
    L('玄冥煉獄(71)', '飛鶴山'), L('飛鶴山', '鬼煞洞1F-3F'),
    L('北邙山', '北山靈泉'), L('北山靈泉', '琅琊山'), L('北邙山', '北門關'),
    L('齊山密穴', '北門關'), L('北門關', '回春谷入口'), L('回春谷入口', '回春谷'), L('北門關', '北都道'), L('北都道', '京城(地牢)'),
    // 峨嵋山、雲海村
    L('峨嵋山區 ↓', '雲海村'), L('雲海村', '川都'),
    // 京城橫線
    L('七星壇', '匯星高原'), L('杏花谷', '西都道'),
    L('可汗沙漠', '巨門關'), L('巨門關', '川都'), L('川都', '西門關'), L('西門關', '匯星高原'), L('匯星高原', '西都道'),
    L('西都道', '京城(地牢)'), L('京城(地牢)', '東都道'), L('東都道', '東門關'), L('東門關', '梁山'),
    // 桑耶
    L('陽燧山1.2', '可汗沙漠'), L('羅煞洞1F-5F', '西桑耶沙漠'), L('可汗沙漠', '東桑耶沙漠'),
    L('西桑耶沙漠', '桑耶市集'), L('桑耶市集', '東桑耶沙漠'), L('東桑耶沙漠', '荒骨高原'),
    L('桑耶市集', '南桑耶沙漠'), L('南桑耶沙漠', '遺跡之泉'), L('西桑耶沙漠', '南桑耶沙漠'),
    // 京城南邊
    L('西門關', '迷茫古墳'), L('伏龍洞', '碧沙湖'), L('西都道', '碧沙湖'), L('碧沙湖', '南都道'), L('京城(地牢)', '南都道'),
    L('北都道', '東都道'), L('西都道', '北都道'), L('南都道', '東都道'), L('東都道', '青葉村'), L('東都道', '地煞洞1F-2F'), L('青葉村', '飛煞洞窟'), L('南都道', '天煞洞1F-2F'),
    L('南都道', '南門關', 1), L('南門關', '月鏡湖', 1), L('月鏡湖', '郡業', 1),
    L('蒼龍洞', '潛龍潭'), L('月鏡湖', '潛龍潭'),
    L('郡業', '迷蹤列島', 1, [[1088, 598], [1186, 598], [1220, 575]]),
    L('郡業', '南揚湖'), L('南揚湖', '虎臂水洞1F-2F'), L('郡業', '沰水道'), L('沰水道', '地下水道1F-4F'), L('沰水道', '銀沙河'),
    L('地下通道', '銀沙河'), L('地下通道', '寧虎林'), L('銀沙河', '濯足澗1.2'), L('濯足澗1.2', '江河鎮'), L('江河鎮', '瑤琳仙境1.2.3'),
    // 幽納、海界
    L('幽納洞窟1F-2F', '幽納原野1.2'), L('幽納原野1.2', '幽納古林'), L('幽納古林', '迷蹤列島'),
    L('梁山', '迷蹤列島', 1, [[1352, 316], [1352, 495]]), L('梁山', '巨岩村', 1, [[1400, 316], [1400, 515]]),
    L('迷蹤列島', '蓬萊仙島'), L('巨岩村', '蓬萊仙島'), L('蓬萊仙島', '蓬萊秘境'), L('蓬萊秘境', '東海龍宮'),
    L('東海龍宮', '寂靜死海'), L('東海龍宮', '大漩渦'), L('大漩渦', '惡龍秘窟1F-4F'), L('寒冰洞', '東海龍宮'),
    // 梁山
    L('梁山', '赤松林', 1, [[1466, 303], [1466, 170]]), L('梁山', '翠竹林', 1, [[1466, 303], [1466, 215]]), L('梁山', '蕈菇林', 1, [[1466, 303], [1466, 259]]),
    L('赤松林', '修羅洞'), L('翠竹林', '琉球仙島(69)'),
    // 仙界
    L('玉虛宮', '真修洞第六層'), L('真修洞第六層', '真修洞第五層'), L('真修洞第五層', '真修洞第四層'), L('真修洞第四層', '真修洞第三層'),
    L('真修洞第三層', '真修洞第二層'), L('真修洞第二層', '真修洞第一層'), L('真修洞第一層', '崑崙山'),
    L('雲霄洞', '崑崙山'), L('華山', '崑崙山'), L('崑崙山', '滄之雲海'),
    L('金光洞', '玄日峰'), L('玄日峰', '夕之朝雲'), L('夕之朝雲', '滄之雲海'), L('滄之雲海', '雲海村 ↑'),
    L('玄日峰', '玄日崖'), L('玄日崖', '玄日岩'), L('玄日峰', '玄日洞上層'), L('玄日洞上層', '玄日洞下層'), L('玄日洞下層', '妖邪迷宮'),
    L('玄日洞上層', '墨家名穴'), L('滄之雲海', '工作區1'), L('工作區1', '工作區2'), L('工作區2', '工作區3'),
    L('工作區3', '工作區4'), L('工作區4', '工作區5'), L('滄之雲海', '幻之烏雲'), L('幻之烏雲', '奔雷嶺'),
    L('幻之烏雲', '幽冥深淵'), L('幽冥深淵', '盤古旛陣'),
    // 峨嵋山一帶
    L('峨嵋山', '雲海村 ↑'), L('池底洞窟', '瑤池仙境'), L('雷爵村', '天山'), L('雷爵村', '靈山'),
    L('垃圾場第二層', '垃圾場第一層'), L('垃圾場第一層', '雷爵村'),
    L('金嗷洞三樓', '金嗷洞二樓'), L('金嗷洞二樓', '金嗷洞一樓'), L('金嗷洞一樓', '泰山'),
  ];

  // ---------- 座標 ----------
  const X0 = 24, Y0 = 22, DX = 132.3, DY = 44.75, BW = 108, BH = 23;
  const W = 1731, H = Math.ceil(Y0 + DY * (XR + 8) + BH + 22);
  const nodes = new Map();
  [...NODES, ...XJ].forEach(([label, c, r, type, maps]) => {
    nodes.set(label, { label, type, maps: maps || [label], x: X0 + DX * c, y: Y0 + DY * r });
  });
  const center = (n) => [n.x + BW / 2, n.y + BH / 2];
  // 峨嵋山右側一條線，通到上面五張地圖
  const busX = nodes.get('峨嵋山').x + BW + 12;
  ['瑤池仙境', '天山', '靈山', '泰山', '華山'].forEach((m) => EDGES.push(
    { ...L('峨嵋山', m, 0, ['峨嵋山', m].map((k) => [busX, center(nodes.get(k))[1]])), bus: true }));
  // 從方框中心往 (tx,ty) 的方向，取方框邊上的點
  function edgePoint(n, tx, ty) {
    const [cx, cy] = center(n);
    const dx = tx - cx, dy = ty - cy;
    if (!dx && !dy) return [cx, cy];
    const s = Math.min(dx ? (BW / 2 + 2) / Math.abs(dx) : Infinity, dy ? (BH / 2 + 2) / Math.abs(dy) : Infinity);
    return [cx + dx * s, cy + dy * s];
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const canOpen = (n) => (typeof window.hasMapDetail === 'function' ? window.hasMapDetail(n) : true);

  // ---------- 畫圖 ----------
  function draw() {
    const lines = EDGES.map((e, i) => {
      const A = nodes.get(e.a), B = nodes.get(e.b);
      if (!A || !B) { console.warn('世界地圖連線找不到：', e.a, e.b); return ''; }
      const via = e.via || [];
      const p0 = edgePoint(A, ...(via[0] || center(B)));
      const p1 = edgePoint(B, ...(via[via.length - 1] || center(A)));
      const pts = [p0, ...via, p1].map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
      return `<polyline class="wm-line${e.dash ? ' is-dash' : ''}${e.bus ? ' is-bus' : ''}" data-i="${i}" points="${pts}"/>`;
    }).join('');
    const boxes = [...nodes.values()].map((n) => `
      <g class="wm-node wm-node--${n.type}" data-id="${esc(n.label)}" tabindex="0" role="button" aria-label="${esc(n.label)}">
        <title>${esc(n.maps.length > 1 ? `${n.label}：${n.maps.join('、')}` : n.label)}</title>
        <rect x="${n.x}" y="${n.y}" width="${BW}" height="${BH}" rx="5"/>
        <text x="${n.x + BW / 2}" y="${n.y + BH / 2 + 1}">${esc(n.label)}</text>
        <g class="wm-step" hidden><circle cx="${n.x + BW}" cy="${n.y}" r="9"/><text x="${n.x + BW}" y="${n.y + 0.5}"></text></g>
      </g>`).join('');
    const fx = X0 - 10, fy = Y0 + DY * (XR - 1) - 22, fw = DX * 5 + BW + 20, fh = DY * 9 + BH + 34;
    host.innerHTML = `
      <div class="wm-toolbar">
        <button type="button" data-act="out" aria-label="縮小" title="縮小">−</button>
        <button type="button" data-act="in" aria-label="放大" title="放大（也可用滾輪、雙擊、兩指縮放）">＋</button>
        <button type="button" data-act="reset" aria-label="看整張" title="看整張">⟲</button>
        <span class="wm-hint">滾輪縮放、按住拖曳移動</span>
      </div>
      <div class="wm-scroll">
        <svg class="wm-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="世界地圖">
          <rect class="wm-area" x="${fx}" y="${fy}" width="${fw}" height="${fh}" rx="8"/>
          <text class="wm-area-label" x="${fx + 12}" y="${fy + 15}">仙界、峨嵋山（由雲海村前往）</text>
          <g class="wm-lines">${lines}</g>
          <g class="wm-nodes">${boxes}</g>
        </svg>
      </div>
      <div class="wm-pop" hidden></div>
      <div class="wm-legend"><span><i class="zd-sw zd-sw-town"></i>城鎮</span><span><i class="zd-sw zd-sw-field"></i>野外</span><span><i class="zd-sw zd-sw-dungeon"></i>洞窟・地城</span><span><i class="zd-sw zd-sw-special"></i>特殊</span><span>點格子可以打開地圖，有好幾層的會讓你選；用上面的路線查詢，路線會畫在圖上</span></div>`;
  }

  // ---------- 點格子 ----------
  const pop = () => host.querySelector('.wm-pop');
  function closePop() { const p = pop(); if (p) { p.hidden = true; p.innerHTML = ''; } }
  function openNode(g) {
    const n = nodes.get(g.dataset.id);
    if (!n) return;
    const maps = n.maps.filter(canOpen);
    if (maps.length === 1 && n.maps.length === 1) { closePop(); window.openMapDetail && window.openMapDetail(maps[0]); return; }
    const p = pop();
    p.innerHTML = `<div class="wm-pop-title">${esc(n.label)}</div>` + n.maps.map((m) => canOpen(m)
      ? `<button type="button" class="wm-pop-btn" data-map="${esc(m)}">${esc(m)}</button>`
      : `<button type="button" class="wm-pop-btn" disabled title="網站還沒有這張地圖">${esc(m)}</button>`).join('');
    const r = g.getBoundingClientRect(), hr = host.getBoundingClientRect();
    p.hidden = false;
    p.style.left = `${Math.max(0, Math.min(r.left - hr.left, hr.width - p.offsetWidth))}px`;
    p.style.top = `${r.bottom - hr.top + 4}px`;
  }

  // ---------- 路線 ----------
  const nodeOfMap = new Map();
  nodes.forEach((n) => n.maps.forEach((m) => { if (!nodeOfMap.has(m) || n.type !== 'g') nodeOfMap.set(m, n.label); }));
  function showRoute(path) {
    host.classList.toggle('has-route', !!(path && path.length));
    host.querySelectorAll('.wm-node').forEach((g) => { g.classList.remove('is-route', 'is-start', 'is-end'); g.querySelector('.wm-step').setAttribute('hidden', ''); });
    host.querySelectorAll('.wm-line.is-route').forEach((l) => l.classList.remove('is-route'));
    if (!path || !path.length) { startView(); return; }
    // 路線上的每張地圖對到格子（同一格連續的只算一次）
    const seq = [];
    path.forEach((m) => {
      let id = nodeOfMap.get(m);
      if (!id) return;
      // 雲海村在仙界那段，用仙界裡的「雲海村 ↑」畫線比較順
      if (seq[seq.length - 1] !== id) seq.push(id);
    });
    const alt = (id) => (id === '雲海村' ? '雲海村 ↑' : id === '雲海村 ↑' ? '雲海村' : null);
    seq.forEach((id, i) => {
      [id, alt(id)].filter(Boolean).forEach((k) => {
        const g = host.querySelector(`.wm-node[data-id="${CSS.escape(k)}"]`);
        if (!g) return;
        g.classList.add('is-route');
        if (i === 0) g.classList.add('is-start');
        if (i === seq.length - 1) g.classList.add('is-end');
        const st = g.querySelector('.wm-step');
        st.removeAttribute('hidden');
        st.querySelector('text').textContent = i === 0 ? '起' : (i === seq.length - 1 ? '終' : String(i));
      });
    });
    fitBoxes(seq.map((id) => nodes.get(id)).filter(Boolean));
    const has = (a, b) => (x, y) => (x === a && y === b) || (x === b && y === a);
    for (let i = 0; i < seq.length - 1; i++) {
      const pairs = [[seq[i], seq[i + 1]], [alt(seq[i]) || seq[i], seq[i + 1]], [seq[i], alt(seq[i + 1]) || seq[i + 1]]];
      EDGES.forEach((e, k) => {
        if (pairs.some(([a, b]) => has(a, b)(e.a, e.b))) host.querySelector(`.wm-line[data-i="${k}"]`)?.classList.add('is-route');
      });
    }
  }

  // ---------- 放大縮小、拖曳 ----------
  const MAX_Z = 5;
  // 手機：整張圖縮到螢幕寬會小到看不清，改用比較高的框，一打開先放大在京城附近
  const MOBILE = window.matchMedia('(max-width: 768px)').matches;
  const R = MOBILE ? 0.85 : H / W; // 框的高/寬
  const view = { x: 0, y: 0, w: W, h: W * R };
  let dragged = false;
  const svgEl = () => host.querySelector('.wm-svg');
  function applyView() {
    const z = W / view.w;
    view.w = Math.min(W, Math.max(W / MAX_Z, view.w));
    view.h = view.w * R;
    view.x = Math.min(W - view.w, Math.max(0, view.x));
    view.y = view.h >= H ? (H - view.h) / 2 : Math.min(H - view.h, Math.max(0, view.y));
    svgEl().setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    host.classList.toggle('is-zoomed', view.w < W - 0.5);
    const reset = host.querySelector('[data-act="reset"]');
    if (reset) reset.disabled = view.w >= W - 0.5;
    return z;
  }
  // 以畫面上 (px, py)（0~1 比例）為中心，縮放成原本的 f 倍
  function zoomAt(f, px = 0.5, py = 0.5) {
    const nw = Math.min(W, Math.max(W / MAX_Z, view.w / f));
    const gx = view.x + px * view.w, gy = view.y + py * view.h;
    view.w = nw; view.h = nw * R;
    view.x = gx - px * view.w; view.y = gy - py * view.h;
    applyView();
  }
  function resetView() { Object.assign(view, { x: 0, y: 0, w: W, h: W * R }); applyView(); }
  // 手機一打開的畫面：以京城為中心放大
  function startView() {
    if (!MOBILE) { resetView(); return; }
    const c = nodes.get('京城(地牢)');
    if (!c) { resetView(); return; }
    view.w = W / 3.4; view.h = view.w * R;
    view.x = c.x + BW / 2 - view.w / 2; view.y = c.y + BH / 2 - view.h / 2;
    applyView();
  }
  // 把一組格子放進畫面（路線用）
  function fitBoxes(list) {
    if (!list.length) { resetView(); return; }
    const xs = list.flatMap((n) => [n.x, n.x + BW]), ys = list.flatMap((n) => [n.y, n.y + BH]);
    const pad = 60;
    const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    const w = Math.max(x1 - x0, (y1 - y0) / R, W / (MOBILE ? 4 : 2.5));
    view.w = w; view.h = w * R;
    view.x = (x0 + x1) / 2 - view.w / 2; view.y = (y0 + y1) / 2 - view.h / 2;
    applyView();
  }
  function bindZoom() {
    const svg = svgEl();
    const rel = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r]; };
    svg.addEventListener('wheel', (e) => {
      // 沒放大時往下滾就照常捲動頁面
      if (view.w >= W - 0.5 && e.deltaY > 0) return;
      e.preventDefault();
      const [px, py] = rel(e);
      zoomAt(e.deltaY < 0 ? 1.25 : 0.8, px, py);
    }, { passive: false });
    svg.addEventListener('dblclick', (e) => {
      if (e.target.closest('.wm-node')) return;
      const [px, py] = rel(e);
      if (view.w <= W / MAX_Z + 0.5) resetView(); else zoomAt(2, px, py);
    });
    const pts = new Map();
    let start = null, pinch = null;
    svg.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      dragged = false;
      if (pts.size === 1) start = { cx: e.clientX, cy: e.clientY, x: view.x, y: view.y };
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), w: view.w };
      }
    });
    svg.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      const r = svg.getBoundingClientRect();
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const mx = ((a[0] + b[0]) / 2 - r.left) / r.width, my = ((a[1] + b[1]) / 2 - r.top) / r.height;
        zoomAt(view.w / (pinch.w * (pinch.d / (d || 1))), mx, my);
        dragged = true;
        return;
      }
      if (!start || view.w >= W - 0.5) return;
      const dx = e.clientX - start.cx, dy = e.clientY - start.cy;
      if (!dragged && Math.hypot(dx, dy) < 4) return;
      if (!dragged) { try { svg.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ } }
      dragged = true;
      view.x = start.x - dx * view.w / r.width;
      view.y = start.y - dy * view.h / r.height;
      applyView();
    });
    const end = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!pts.size) start = null;
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    // 拖曳結束時不要觸發格子的點擊
    svg.addEventListener('click', (e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
    host.querySelector('.wm-toolbar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'in') zoomAt(1.5);
      else if (b.dataset.act === 'out') zoomAt(1 / 1.5);
      else resetView();
    });
  }

  // ---------- 啟動 ----------
  draw();
  if (MOBILE) {
    svgEl().style.aspectRatio = `1 / ${R}`;
    const hint = host.querySelector('.wm-hint');
    if (hint) hint.textContent = '兩指縮放、拖曳移動，⟲ 看整張';
  }
  bindZoom();
  startView();
  host.addEventListener('click', (e) => {
    const b = e.target.closest('.wm-pop-btn');
    if (b) { if (!b.disabled && window.openMapDetail) window.openMapDetail(b.dataset.map); closePop(); return; }
    const g = e.target.closest('.wm-node');
    if (g) { openNode(g); return; }
    closePop();
  });
  host.addEventListener('keydown', (e) => {
    const g = e.target.closest('.wm-node');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openNode(g); }
  });
  document.addEventListener('click', (e) => { if (!host.contains(e.target)) closePop(); });
  document.addEventListener('mo:route', (e) => showRoute(e.detail && e.detail.path));
  if (Array.isArray(window.__moRoute)) showRoute(window.__moRoute);
})();
