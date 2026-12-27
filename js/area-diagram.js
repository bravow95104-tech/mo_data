// area-diagram.js － 區域地圖連接圖（用資料畫 SVG，取代 Excel 截圖）
// 用法：<div class="area-diagram" data-area="jingcheng"></div>
// 點地圖名稱 → openMapDetail(名稱)；滑鼠移到地圖上 → 標出相連的地圖。
//
// class 開頭用 zd-，不要用 ad-：廣告阻擋器會把 .ad-scroll 之類的藏起來，玩家會看到空白地圖。
//
// 版面用「格子」：c = 第幾欄、r = 第幾列（可以填 0.5 這種半格）。
// type：town 主城 / town2 新手村 / field 野外 / dungeon 洞窟·地城 / special 需破邪護符
// exits（通往其他區域的虛線）：to = 地圖名，點了開地圖資料；area = AREAS 的代號，點了切換到那個區域的分頁。
// 連線：預設自動畫直線；要轉彎就寫 via（經過的點，格子座標或 {dx,dy} 像素微調）。

const AREAS = {
  jingcheng: {
    title: '京城區域',
    nodes: [
      { name: '齊山密穴', c: 3, r: 0, type: 'dungeon' },
      { name: '北門關', c: 4, r: 0, type: 'field', exits: [{ area: 'changding', side: 'top' }] },
      { name: '回春谷入口', c: 5, r: 0, type: 'field' },
      { name: '回春谷', c: 6, r: 0, type: 'field' },
      { name: '北都道', c: 4, r: 1, type: 'field' },
      { name: '七星壇', c: 0, r: 2, type: 'field' },
      { name: '杏花谷', c: 1, r: 2, type: 'field' },
      { name: '末日京城', c: 3, r: 2, type: 'dungeon' },
      { name: '匯星高原', c: 0, r: 3, type: 'field', exits: [{ area: 'chuandu', side: 'left' }] },
      { name: '西都道', c: 1, r: 3, type: 'field' },
      { name: '京城', c: 4, r: 3, type: 'town' },
      { name: '東都道', c: 6, r: 3, type: 'field' },
      { name: '東門關', c: 7, r: 3, type: 'field', exits: [{ area: 'liangshan', side: 'right' }] },
      { name: '地牢', c: 2, r: 4.2, type: 'dungeon' },
      { name: '水牢', c: 2, r: 5.2, type: 'dungeon' },
      { name: '火牢', c: 2, r: 6.2, type: 'dungeon' },
      { name: '死牢', c: 2, r: 7.2, type: 'dungeon' },
      { id: 'dihuang', names: ['帝皇殿地下', '明鏡堂地牢'], c: 3, r: 4.45, type: 'dungeon' },
      { name: '青葉礦坑', label: '青葉村礦坑', c: 5, r: 4.2, type: 'dungeon' },
      { name: '青葉村', c: 6, r: 4.2, type: 'town2' },
      { name: '飛煞洞', label: '飛煞洞窟', c: 6, r: 5.2, type: 'special' },
      { name: '地煞洞第1層', c: 7, r: 4.2, type: 'dungeon' },
      { name: '地煞洞第2層', c: 7, r: 5.2, type: 'dungeon' },
      { name: '伏龍洞', c: 0, r: 8.4, type: 'dungeon' },
      { name: '碧沙湖', c: 1, r: 8.4, type: 'field' },
      { name: '南都道', c: 4, r: 8.4, type: 'field' },
      { name: '天煞洞第1層', c: 3, r: 9.6, type: 'dungeon' },
      { name: '天煞洞第2層', c: 3, r: 10.6, type: 'dungeon' },
      { name: '南門關', c: 4, r: 10.6, type: 'field', exits: [{ area: 'junye', side: 'bottom' }] },
    ],
    edges: [
      ['齊山密穴', '北門關'], ['北門關', '回春谷入口'], ['回春谷入口', '回春谷'],
      ['北門關', '北都道'], ['北都道', '京城'],
      // 北都道 往左繞到 西都道（從杏花谷右邊下來）
      { a: '北都道', b: '西都道', from: 'left', to: 'right', toDy: -8,
        via: [{ c: 1, r: 1, dx: 84 }, { c: 1, r: 3, dx: 84, dy: -8 }] },
      // 北都道 往右繞到 東都道上方
      { a: '北都道', b: '東都道', from: 'right', to: 'top', via: [{ c: 6, r: 1 }] },
      ['七星壇', '匯星高原'], ['匯星高原', '西都道'], ['杏花谷', '西都道'],
      ['西都道', '京城'], ['京城', '東都道'], ['東都道', '東門關'],
      // 末日京城 → 京城上方
      { a: '末日京城', b: '京城', from: 'right', to: 'top', toDx: -30, via: [{ c: 4, r: 2, dx: -30 }] },
      // 京城 → 地牢、帝皇殿地下/明鏡堂地牢（同一條支線）
      { a: '京城', b: '地牢', from: 'bottom', fromDx: -30, to: 'top',
        via: [{ c: 4, r: 3.6, dx: -30 }, { c: 2, r: 3.6 }] },
      { a: '京城', b: 'dihuang', from: 'bottom', fromDx: -30, to: 'top', junction: true,
        via: [{ c: 4, r: 3.6, dx: -30 }, { c: 3, r: 3.6 }] },
      ['地牢', '水牢'], ['水牢', '火牢'], ['火牢', '死牢'],
      ['東都道', '青葉村'], ['青葉礦坑', '青葉村'], ['青葉村', '飛煞洞'],
      // 東都道 → 地煞洞第1層
      { a: '東都道', b: '地煞洞第1層', from: 'bottom', fromDx: 32, to: 'top',
        via: [{ c: 6, r: 3.6, dx: 32 }, { c: 7, r: 3.6 }] },
      ['地煞洞第1層', '地煞洞第2層'],
      ['西都道', '碧沙湖'], ['京城', '南都道'],
      ['伏龍洞', '碧沙湖'], ['碧沙湖', '南都道'],
      // 南都道 → 東都道（從京城右下繞上去）
      { a: '南都道', b: '東都道', from: 'right', to: 'left', toDy: 9,
        via: [{ c: 4, r: 8.4, dx: 70 }, { c: 4, r: 3, dx: 70, dy: 9 }] },
      // 南都道 → 天煞洞
      { a: '南都道', b: '天煞洞第1層', from: 'bottom', fromDx: -30, to: 'top',
        via: [{ c: 4, r: 9, dx: -30 }, { c: 3, r: 9 }] },
      ['天煞洞第1層', '天煞洞第2層'], ['南都道', '南門關'],
    ],
  },
  junye: {
    title: '郡業區域',
    nodes: [
      { name: '南門關', c: 1, r: 0, type: 'field', exits: [{ area: 'jingcheng', side: 'top' }] },
      { name: '蒼龍洞', c: 2, r: 1, type: 'dungeon' },
      { name: '迷蹤列島', c: 3, r: 1, type: 'field' },
      { name: '月鏡湖', c: 1, r: 2, type: 'field' },
      { name: '潛龍潭', c: 2, r: 2, type: 'field' },
      { name: '虎臂隱藏地圖', c: 3, r: 3, type: 'dungeon' },
      { name: '郡業', c: 1, r: 4, type: 'town' },
      { name: '南揚湖', c: 2, r: 4, type: 'field' },
      { name: '虎臂水洞1', c: 3, r: 4, type: 'dungeon' },
      { name: '沰水道', c: 1, r: 5, type: 'field' },
      { name: '地下水道第1層', c: 2, r: 5, type: 'dungeon' },
      { name: '虎臂水洞2', c: 3, r: 5, type: 'dungeon' },
      { name: '地下通道', c: 0, r: 6, type: 'dungeon' },
      { name: '銀沙河', c: 1, r: 6, type: 'field' },
      { name: '地下水道第2層', c: 2, r: 6, type: 'dungeon' },
      { name: '寧虎林', c: 0, r: 7, type: 'field' },
      { name: '濯足澗1', c: 1, r: 7, type: 'dungeon' },
      { name: '地下水道第3層', c: 2, r: 7, type: 'dungeon' },
      { name: '濯足澗2', c: 1, r: 8, type: 'dungeon' },
      { name: '地下水道第4層', c: 2, r: 8, type: 'dungeon' },
      { name: '江河鎮', c: 1, r: 9, type: 'town' },
      { name: '瑤琳仙境1', c: 1, r: 10, type: 'dungeon' },
      { name: '瑤琳仙境2', c: 2, r: 10, type: 'dungeon' },
      { name: '瑤琳仙境3', c: 3, r: 10, type: 'dungeon' },
    ],
    edges: [
      ['南門關', '月鏡湖'], ['月鏡湖', '郡業'], ['月鏡湖', '潛龍潭'], ['蒼龍洞', '潛龍潭'],
      { a: '迷蹤列島', b: '郡業', from: 'left', to: 'top', toDx: 30,
        via: [{ c: 2, r: 1, dx: 70 }, { c: 2, r: 3.5, dx: 70 }, { c: 1, r: 3.5, dx: 30 }] },
      ['郡業', '南揚湖'], ['南揚湖', '虎臂水洞1'], ['虎臂隱藏地圖', '虎臂水洞1'], ['虎臂水洞1', '虎臂水洞2'],
      ['郡業', '沰水道'], ['沰水道', '地下水道第1層'], ['地下水道第1層', '地下水道第2層'],
      ['地下水道第2層', '地下水道第3層'], ['地下水道第3層', '地下水道第4層'],
      ['沰水道', '銀沙河'], ['銀沙河', '地下通道'], ['地下通道', '寧虎林'],
      ['銀沙河', '濯足澗1'], ['濯足澗1', '濯足澗2'], ['濯足澗2', '江河鎮'], ['江河鎮', '瑤琳仙境1'],
      ['瑤琳仙境1', '瑤琳仙境2'], ['瑤琳仙境2', '瑤琳仙境3'],
    ],
  },

  chuandu: {
    title: '川都區域',
    nodes: [
      { name: '妖邪洞鎖殿', label: '妖邪洞鎖殿(14)', c: 3, r: 0, type: 'dungeon' },
      { name: '妖邪洞犧殿', c: 4, r: 0, type: 'dungeon' },
      { name: '妖邪洞拜妖壇', c: 2, r: 1, type: 'dungeon' },
      { name: '妖邪洞迷殿', label: '妖邪洞迷殿(13)', c: 3, r: 1, type: 'dungeon' },
      { name: '烈焰秘境2', c: 0, r: 2, type: 'field' },
      { name: '地下墳場', c: 1, r: 2, type: 'special' },
      { name: '妖邪洞曲腸道', c: 2, r: 2, type: 'dungeon' },
      { name: '妖邪洞惑殿', label: '妖邪洞惑殿(12)', c: 3, r: 2, type: 'dungeon' },
      { name: '烈焰秘境1', c: 0, r: 3, type: 'field' },
      { name: '陽燧山第一層', c: 1, r: 3, type: 'dungeon' },
      { name: '陽燧山第二層', c: 2, r: 3, type: 'dungeon' },
      { name: '妖邪洞初殿', label: '妖邪洞初殿(11)', c: 3, r: 3, type: 'dungeon' },
      { name: '峨嵋山', c: 4, r: 3, type: 'field' },
      { name: '烈焰山峰', c: 0, r: 4, type: 'field' },
      { name: '陽燧山', c: 1, r: 4, type: 'dungeon' },
      { name: '臥虎高原', c: 3, r: 4, type: 'field' },
      { name: '雲海村', c: 4, r: 4, type: 'town', exits: [{ area: 'xianjie', side: 'right' }] },
      { name: '烈焰山谷3', c: 0, r: 5, type: 'field' },
      { name: '可汗沙漠', c: 1, r: 5, type: 'field' },
      { name: '巨門關', c: 2, r: 5, type: 'field' },
      { name: '川都', c: 3, r: 5, type: 'town' },
      { name: '西門關', c: 4, r: 5, type: 'field', exits: [{ area: 'jingcheng', side: 'right' }] },
      { name: '烈焰山谷2', c: 0, r: 6, type: 'field' },
      { name: '荒骨高原', c: 3, r: 6, type: 'field' },
      { name: '古道小徑', c: 4, r: 6, type: 'field' },
      { name: '烈焰山谷1', c: 0, r: 7, type: 'field' },
      { name: '烈焰山腳', c: 1, r: 7, type: 'field' },
      { name: '烈焰山徑', c: 2, r: 7, type: 'field' },
      { name: '迷茫古墳', c: 4, r: 7, type: 'dungeon' },
      { name: '東桑耶沙漠', c: 3, r: 8, type: 'field', exits: [{ area: 'sangye', side: 'bottom' }] },
    ],
    edges: [
      ['烈焰秘境2', '烈焰秘境1'], ['烈焰秘境1', '烈焰山峰'], ['烈焰山峰', '烈焰山谷3'],
      ['烈焰山谷3', '烈焰山谷2'], ['烈焰山谷2', '烈焰山谷1'], ['烈焰山谷1', '烈焰山腳'], ['烈焰山腳', '烈焰山徑'],
      { a: '烈焰山徑', b: '荒骨高原', toDx: -30 },
      ['地下墳場', '妖邪洞曲腸道'], ['妖邪洞拜妖壇', '妖邪洞曲腸道'], ['妖邪洞曲腸道', '妖邪洞惑殿'],
      ['陽燧山第一層', '陽燧山第二層'], ['陽燧山第一層', '陽燧山'], ['陽燧山', '可汗沙漠'],
      ['可汗沙漠', '巨門關'], ['巨門關', '川都'],
      ['妖邪洞鎖殿', '妖邪洞犧殿'], ['妖邪洞鎖殿', '妖邪洞迷殿'], ['妖邪洞迷殿', '妖邪洞惑殿'],
      ['妖邪洞惑殿', '妖邪洞初殿'], ['妖邪洞初殿', '臥虎高原'], ['臥虎高原', '川都'],
      ['川都', '荒骨高原'], ['荒骨高原', '東桑耶沙漠'], ['川都', '西門關'],
      { a: '川都', b: '雲海村', from: 'right', fromDy: -8, to: 'left', via: [{ c: 3, r: 5, dx: 70, dy: -8 }, { c: 3, r: 4, dx: 70 }] },
      ['峨嵋山', '雲海村'], ['西門關', '古道小徑'], ['古道小徑', '迷茫古墳'],
    ],
  },

  liangshan: {
    title: '梁山區域',
    nodes: [
      { name: '修羅洞_深淵', c: 2, r: 0, type: 'dungeon' },
      { name: '修羅洞_煉獄', c: 3, r: 0, type: 'dungeon' },
      { name: '修羅洞_狂亂', c: 3, r: 1, type: 'dungeon' },
      { name: '修羅洞_迷惘', c: 3, r: 2, type: 'dungeon' },
      { name: '赤松林', c: 2, r: 3, type: 'field' },
      { name: '修羅洞_入口', c: 3, r: 3, type: 'dungeon' },
      { name: '翠竹林', c: 2, r: 4, type: 'field' },
      { name: '琉球仙島', c: 3, r: 4, type: 'field' },
      { name: '蕈菇林', c: 2, r: 5, type: 'field' },
      { name: '東門關', c: 0, r: 6, type: 'field', exits: [{ area: 'jingcheng', side: 'left' }] },
      { name: '梁山', c: 1, r: 6, type: 'town' },
      { name: '迷蹤列島', c: 0, r: 7, type: 'field' },
    ],
    edges: [
      ['東門關', '梁山'],
      { a: '梁山', b: '迷蹤列島', bend: 'vh' },
      { a: '梁山', b: '赤松林', from: 'right', to: 'left', via: [{ c: 1, r: 6, dx: 70 }, { c: 1, r: 3, dx: 70 }] },
      { a: '梁山', b: '翠竹林', from: 'right', to: 'left', junction: 1, via: [{ c: 1, r: 6, dx: 70 }, { c: 1, r: 4, dx: 70 }] },
      { a: '梁山', b: '蕈菇林', from: 'right', to: 'left', junction: 1, via: [{ c: 1, r: 6, dx: 70 }, { c: 1, r: 5, dx: 70 }] },
      ['赤松林', '修羅洞_入口'], ['翠竹林', '琉球仙島'],
      ['修羅洞_入口', '修羅洞_迷惘'], ['修羅洞_迷惘', '修羅洞_狂亂'], ['修羅洞_狂亂', '修羅洞_煉獄'], ['修羅洞_煉獄', '修羅洞_深淵'],
    ],
  },

  changding: {
    title: '昌碇區域',
    nodes: [
      { name: '藏玄洞第七層', c: 0, r: 0, type: 'dungeon' },
      { name: '藏玄洞第六層', c: 0, r: 1, type: 'dungeon' },
      { name: '藏玄洞第五層', c: 1, r: 1, type: 'dungeon' },
      { name: '藏玄洞第四層', c: 2, r: 1, type: 'dungeon' },
      { name: '藏玄洞第三層', c: 2, r: 2, type: 'dungeon' },
      { name: '哭腸崖', c: 1, r: 3, type: 'field' },
      { name: '藏玄洞第二層', c: 2, r: 3, type: 'dungeon' },
      { name: '鬼煞洞第三層', c: 4, r: 3, type: 'dungeon' },
      { name: '同心林', c: 0, r: 4, type: 'field' },
      { name: '葬心塚', c: 1, r: 4, type: 'field' },
      { name: '藏玄洞第一層', c: 2, r: 4, type: 'dungeon' },
      { name: '玄冥煉獄', c: 3, r: 4, type: 'field' },
      { name: '鬼煞洞第二層', c: 4, r: 4, type: 'dungeon' },
      { name: '祈願湖', c: 0, r: 5, type: 'field' },
      { name: '赤羽村', c: 1, r: 5, type: 'field' },
      { name: '飛鶴山', c: 3, r: 5, type: 'field' },
      { name: '鬼煞洞第一層', c: 4, r: 5, type: 'dungeon' },
      { name: '神道', c: 0, r: 6, type: 'dungeon' },
      { name: '天朝山', c: 1, r: 6, type: 'field' },
      { name: '昌碇', c: 2, r: 6, type: 'town' },
      { name: '北邙山', c: 3, r: 6, type: 'field' },
      { name: '北山靈泉', c: 4, r: 6, type: 'field' },
      { name: '琅琊山', c: 5, r: 6, type: 'field' },
      { name: '皇陵前殿', c: 0, r: 7, type: 'dungeon' },
      { name: '北門關', c: 3, r: 7, type: 'field', exits: [{ area: 'jingcheng', side: 'bottom' }] },
      { name: '皇陵中殿', c: 0, r: 8, type: 'dungeon' },
      { name: '皇陵迴廊', c: 0, r: 9, type: 'dungeon' },
      { name: '皇陵通道', c: 1, r: 9, type: 'dungeon' },
      { name: '皇陵正殿', c: 2, r: 9, type: 'dungeon' },
    ],
    edges: [
      ['藏玄洞第七層', '藏玄洞第六層'], ['藏玄洞第六層', '藏玄洞第五層'], ['藏玄洞第五層', '藏玄洞第四層'],
      ['藏玄洞第四層', '藏玄洞第三層'], ['藏玄洞第三層', '藏玄洞第二層'], ['藏玄洞第二層', '藏玄洞第一層'],
      ['藏玄洞第一層', '葬心塚'], ['哭腸崖', '葬心塚'], ['同心林', '葬心塚'], ['同心林', '祈願湖'],
      ['葬心塚', '赤羽村'], ['祈願湖', '赤羽村'],
      { a: '赤羽村', b: '昌碇', toDx: -30 },
      ['神道', '天朝山'], ['天朝山', '昌碇'], ['神道', '皇陵前殿'], ['皇陵前殿', '皇陵中殿'], ['皇陵中殿', '皇陵迴廊'],
      ['皇陵迴廊', '皇陵通道'], ['皇陵通道', '皇陵正殿'],
      ['昌碇', '北邙山'],
      { a: '昌碇', b: '飛鶴山', bend: 'vh', fromDx: 30 },
      ['玄冥煉獄', '飛鶴山'], ['飛鶴山', '鬼煞洞第一層'], ['鬼煞洞第一層', '鬼煞洞第二層'], ['鬼煞洞第二層', '鬼煞洞第三層'],
      ['北邙山', '北山靈泉'], ['北山靈泉', '琅琊山'], ['北邙山', '北門關'],
    ],
  },

  sangye: {
    title: '桑耶市集',
    nodes: [
      { name: '羅煞洞-第五層', c: 0, r: 0, type: 'dungeon' },
      { name: '羅煞洞-第四層', c: 0, r: 1, type: 'dungeon' },
      { name: '羅煞洞-第三層', c: 0, r: 2, type: 'dungeon' },
      { name: '羅煞洞-第二層', c: 0, r: 3, type: 'dungeon' },
      { name: '荒骨高原', c: 3, r: 3, type: 'field', exits: [{ area: 'chuandu', side: 'top' }] },
      { name: '羅煞洞-第一層', c: 0, r: 4, type: 'dungeon' },
      { name: '西桑耶沙漠', c: 1, r: 4, type: 'field' },
      { name: '桑耶市集', c: 2, r: 4, type: 'town' },
      { name: '東桑耶沙漠', c: 3, r: 4, type: 'field' },
      { name: '南桑耶沙漠', c: 2, r: 5, type: 'field' },
      { name: '遺跡之泉', c: 2, r: 6, type: 'field' },
    ],
    edges: [
      ['羅煞洞-第五層', '羅煞洞-第四層'], ['羅煞洞-第四層', '羅煞洞-第三層'], ['羅煞洞-第三層', '羅煞洞-第二層'],
      ['羅煞洞-第二層', '羅煞洞-第一層'], ['羅煞洞-第一層', '西桑耶沙漠'], ['西桑耶沙漠', '桑耶市集'],
      ['桑耶市集', '東桑耶沙漠'], ['荒骨高原', '東桑耶沙漠'],
      { a: '西桑耶沙漠', b: '南桑耶沙漠', bend: 'vh' },
      ['桑耶市集', '南桑耶沙漠'], ['南桑耶沙漠', '遺跡之泉'],
    ],
  },

  juanyan: {
    title: '巨岩村(海界)',
    nodes: [
      { name: '幽納洞窟2F', c: 1, r: 0, type: 'dungeon' },
      { name: '幽納洞窟1F', c: 1, r: 1, type: 'dungeon' },
      { name: '幽納原野2', c: 1, r: 2, type: 'field' },
      { name: '幽納原野1', c: 1, r: 3, type: 'field' },
      { name: '梁山', c: 0, r: 4, type: 'town' },
      { name: '幽納古林', c: 1, r: 4, type: 'field' },
      { name: '巨岩村', c: 2, r: 4, type: 'town' },
      { name: '迷蹤列島', c: 1, r: 5, type: 'field' },
      { name: '蓬萊仙島', c: 2, r: 5, type: 'field' },
      { name: '蓬萊秘境', c: 3, r: 5, type: 'field' },
      { name: '郡業', c: 0, r: 6, type: 'town' },
      { name: '龍宮大殿', c: 2, r: 6, type: 'field' },
      { name: '東海龍宮', c: 3, r: 6, type: 'field' },
      { name: '寂靜死海', c: 4, r: 6, type: 'field' },
      { name: '寒冰洞', c: 2, r: 7, type: 'dungeon' },
      { name: '大漩渦', c: 3, r: 7, type: 'field' },
      { name: '惡龍秘窟第1層', c: 4, r: 7, type: 'dungeon' },
      { name: '惡龍秘窟第2層', c: 4, r: 8, type: 'dungeon' },
      { name: '惡龍秘窟第3層', c: 4, r: 9, type: 'dungeon' },
      { name: '惡龍秘窟第4層', c: 4, r: 10, type: 'dungeon' },
    ],
    edges: [
      ['幽納洞窟2F', '幽納洞窟1F'], ['幽納洞窟1F', '幽納原野2'], ['幽納原野2', '幽納原野1'],
      ['幽納原野1', '幽納古林'], ['幽納古林', '迷蹤列島'],
      { a: '梁山', b: '迷蹤列島', from: 'right', to: 'left', toDy: -8, via: [{ c: 0, r: 4, dx: 70 }, { c: 0, r: 5, dx: 70, dy: -8 }] },
      { a: '郡業', b: '迷蹤列島', from: 'right', to: 'left', toDy: 8, via: [{ c: 0, r: 6, dx: 70 }, { c: 0, r: 5, dx: 70, dy: 8 }] },
      ['迷蹤列島', '蓬萊仙島'], ['巨岩村', '蓬萊仙島'], ['蓬萊仙島', '蓬萊秘境'], ['蓬萊秘境', '東海龍宮'],
      ['龍宮大殿', '東海龍宮'], ['東海龍宮', '寂靜死海'],
      { a: '東海龍宮', b: '寒冰洞', from: 'left', fromDy: 8, to: 'right', via: [{ c: 2, r: 6, dx: 70, dy: 8 }, { c: 2, r: 7, dx: 70 }] },
      ['東海龍宮', '大漩渦'], ['大漩渦', '惡龍秘窟第1層'],
      ['惡龍秘窟第1層', '惡龍秘窟第2層'], ['惡龍秘窟第2層', '惡龍秘窟第3層'], ['惡龍秘窟第3層', '惡龍秘窟第4層'],
    ],
  },

  xianjie: {
    title: '仙界',
    nodes: [
      { name: '玉虛宮', c: 0, r: 0, type: 'field' },
      { name: '真修洞第六層', c: 0, r: 1, type: 'dungeon' },
      { name: '真修洞第五層', c: 0, r: 2, type: 'dungeon' },
      { name: '真修洞第四層', c: 0, r: 3, type: 'dungeon' },
      { name: '雲霄洞', c: 3, r: 3, type: 'dungeon' },
      { name: '華山', c: 4, r: 3, type: 'field' },
      { name: '真修洞第三層', c: 0, r: 4, type: 'dungeon' },
      { name: '真修洞第二層', c: 1, r: 4, type: 'dungeon' },
      { name: '真修洞第一層', c: 2, r: 4, type: 'dungeon' },
      { name: '崑崙山', c: 3, r: 4, type: 'field' },
      { name: '峨嵋山', c: 4, r: 4, type: 'field' , exits: [{ area: 'lager', side: 'right' }] },
      { name: '金光洞', c: 0, r: 5, type: 'dungeon' },
      { name: '玄日峰', c: 1, r: 5, type: 'field' },
      { name: '夕之朝雲', c: 2, r: 5, type: 'field' },
      { name: '滄之雲海', c: 3, r: 5, type: 'field' },
      { name: '雲海村', c: 4, r: 5, type: 'town' , exits: [{ area: 'chuandu', side: 'right' }] },
      { name: '玄日崖', c: 0, r: 6, type: 'field' },
      { name: '玄日洞上層', c: 1, r: 6, type: 'dungeon' },
      { name: '工作區1', c: 3, r: 6, type: 'field' },
      { name: '幻之烏雲', c: 4, r: 6, type: 'field' },
      { name: '奔雷嶺', c: 5, r: 6, type: 'dungeon' },
      { name: '玄日岩', c: 0, r: 7, type: 'field' },
      { name: '玄日洞下層', c: 1, r: 7, type: 'dungeon' },
      { name: '墨家名穴', c: 2, r: 7, type: 'dungeon' },
      { name: '工作區2', c: 3, r: 7, type: 'field' },
      { name: '幽冥深淵', c: 4, r: 7, type: 'field' },
      { name: '盤古旛陣', c: 5, r: 7, type: 'field' },
      { name: '妖邪迷宮', c: 1, r: 8, type: 'special' },
      { name: '工作區3', c: 3, r: 8, type: 'field' },
      { name: '工作區4', c: 4, r: 8, type: 'field' },
      { name: '工作區5', c: 5, r: 8, type: 'field' },
    ],
    edges: [
      ['玉虛宮', '真修洞第六層'], ['真修洞第六層', '真修洞第五層'], ['真修洞第五層', '真修洞第四層'], ['真修洞第四層', '真修洞第三層'],
      ['真修洞第三層', '真修洞第二層'], ['真修洞第二層', '真修洞第一層'], ['真修洞第一層', '崑崙山'],
      ['雲霄洞', '崑崙山'],
      { a: '崑崙山', b: '華山', from: 'right', fromDy: -8, to: 'left', via: [{ c: 3, r: 4, dx: 70, dy: -8 }, { c: 3, r: 3, dx: 70 }] },
      ['峨嵋山', '雲海村'],
      ['金光洞', '玄日峰'],
      { a: '玄日峰', b: '玄日崖', from: 'left', fromDy: 8, to: 'right', via: [{ c: 0, r: 5, dx: 70, dy: 8 }, { c: 0, r: 6, dx: 70 }] },
      ['玄日崖', '玄日岩'], ['玄日峰', '夕之朝雲'], ['夕之朝雲', '滄之雲海'], ['崑崙山', '滄之雲海'],
      ['滄之雲海', '雲海村'], ['雲海村', '川都'],
      ['玄日峰', '玄日洞上層'], ['玄日洞上層', '玄日洞下層'], ['玄日洞下層', '妖邪迷宮'],
      ['玄日洞上層', '墨家名穴'],
      ['滄之雲海', '工作區1'], ['工作區1', '工作區2'], ['工作區2', '工作區3'], ['工作區3', '工作區4'], ['工作區4', '工作區5'],
      { a: '滄之雲海', b: '幻之烏雲', from: 'right', fromDy: 8, to: 'left', via: [{ c: 3, r: 5, dx: 70, dy: 8 }, { c: 3, r: 6, dx: 70 }] },
      ['幻之烏雲', '奔雷嶺'], ['幻之烏雲', '幽冥深淵'], ['幽冥深淵', '盤古旛陣'],
    ],
  },

  lager: {
    title: '峨嵋山(雷爵村)',
    nodes: [
      { name: '池底洞窟', c: 2, r: 0, type: 'dungeon' },
      { name: '瑤池仙境', c: 3, r: 0, type: 'field' },
      { name: '天山', c: 3, r: 1, type: 'field' },
      { name: '垃圾場第二層', c: 0, r: 1.5, type: 'dungeon' },
      { name: '垃圾場第一層', c: 1, r: 1.5, type: 'dungeon' },
      { name: '雷爵村', c: 2, r: 1.5, type: 'town' },
      { name: '靈山', c: 3, r: 2, type: 'field' },
      { name: '金嗷洞三樓', c: 0, r: 3, type: 'dungeon' },
      { name: '金嗷洞二樓', c: 1, r: 3, type: 'dungeon' },
      { name: '金嗷洞一樓', c: 2, r: 3, type: 'dungeon' },
      { name: '泰山', c: 3, r: 3, type: 'field' },
      { name: '華山', c: 3, r: 4, type: 'field' },
      { name: '崑崙山', c: 2, r: 5, type: 'field' },
      { name: '峨嵋山', c: 3, r: 5, type: 'field' },
      { name: '雲海村', c: 3, r: 6, type: 'town', exits: [{ area: 'chuandu', side: 'bottom' }] },
    ],
    edges: [
      ['池底洞窟', '瑤池仙境'], ['垃圾場第二層', '垃圾場第一層'], ['垃圾場第一層', '雷爵村'],
      { a: '雷爵村', b: '天山', from: 'right', fromDy: -8, to: 'left', via: [{ c: 2, r: 1.5, dx: 70, dy: -8 }, { c: 2, r: 1, dx: 70 }] },
      { a: '雷爵村', b: '靈山', from: 'right', fromDy: 8, to: 'left', via: [{ c: 2, r: 1.5, dx: 70, dy: 8 }, { c: 2, r: 2, dx: 70 }] },
      ['金嗷洞三樓', '金嗷洞二樓'], ['金嗷洞二樓', '金嗷洞一樓'], ['金嗷洞一樓', '泰山'],
      { a: '崑崙山', b: '華山', bend: 'vh' },
      ['峨嵋山', '雲海村'],
      // 峨嵋山 右側一條線通到 瑤池仙境、天山、靈山、泰山、華山
      ...['瑤池仙境', '天山', '靈山', '泰山', '華山'].map((m, i) => ({
        a: '峨嵋山', b: m, from: 'right', to: 'right', junction: i ? 1 : undefined,
        via: [{ c: 3, r: 5, dx: 84 }, { c: 3, r: [0, 1, 2, 3, 4][i], dx: 84 }],
      })),
    ],
  },
};

const G = { colW: 140, rowH: 62, w: 112, h: 42, padL: 170, padR: 70, padT: 62, padB: 100, radius: 9 };
const SVGNS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

const px = (c) => G.padL + c * G.colW;
const py = (r) => G.padT + r * G.rowH;

// 字寬估算：中文 14px、英數 8px
const textW = (t) => [...t].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 14.5 : 8), 0);

function nodeBox(n) {
  const rows = n.names ? n.names.length : 1;
  const h = G.h * rows;
  const longest = Math.max(...(n.names || [n.label || n.name]).map(textW));
  return { x: px(n.c), y: py(n.r), w: Math.max(G.w, Math.ceil(longest + 18)), h };
}

function anchor(n, side, dx = 0, dy = 0) {
  const b = nodeBox(n);
  switch (side) {
    case 'left': return [b.x - b.w / 2, b.y + dy];
    case 'right': return [b.x + b.w / 2, b.y + dy];
    case 'top': return [b.x + dx, b.y - b.h / 2];
    case 'bottom': return [b.x + dx, b.y + b.h / 2];
  }
}

// 折線轉成圓角路徑
function roundedPath(pts) {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1);
    const r = Math.min(G.radius, l1 / 2, l2 / 2);
    const ax = x1 - ((x1 - x0) / l1) * r, ay = y1 - ((y1 - y0) / l1) * r;
    const bx = x1 + ((x2 - x1) / l2) * r, by = y1 + ((y2 - y1) / l2) * r;
    d += ` L${ax},${ay} Q${x1},${y1} ${bx},${by}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L${last[0]},${last[1]}`;
}

// 地圖等級：map.js 載完資料後提供 window.getMapLevel(地圖名)，並發出 mapdata:ready 事件
function getLevel(name) {
  try { return typeof window.getMapLevel === 'function' ? window.getMapLevel(name) || '' : ''; } catch { return ''; }
}

// 自動決定線從哪一邊出去：同一列左右接、同一欄上下接；
// 斜對角預設「先橫再直」，bend: 'vh' 改成「先直再橫」
function autoSides(A, B, bend) {
  const sameRow = Math.abs(A.r - B.r) < 0.01, sameCol = Math.abs(A.c - B.c) < 0.01;
  const h = A.c < B.c ? ['right', 'left'] : ['left', 'right'];
  const v = A.r < B.r ? ['bottom', 'top'] : ['top', 'bottom'];
  if (sameRow) return h;
  if (sameCol) return v;
  return bend === 'vh' ? [v[0], h[1]] : [h[0], v[1]];
}

// 切換到另一個區域的分頁（沿用 map.html 分頁按鈕的點擊）
function openAreaTab(key) {
  const btn = document.querySelector(`.tab-button[data-tab="tab-${key}"]`);
  if (!btn) return;
  btn.click();
  btn.focus({ preventScroll: true });
  // 分頁列捲到看得見的位置，從圖的最下面點過去時也會回到新地圖的開頭
  btn.scrollIntoView({ block: 'center', inline: 'center' });
}

function renderArea(container, area) {
  const byId = new Map();
  area.nodes.forEach((n) => byId.set(n.id || n.name, n));
  const exitSides = new Set(area.nodes.flatMap((n) => (n.exits || []).map((x) => x.side)));
  const cols = Math.max(...area.nodes.map((n) => n.c)) + 1;
  const rows = Math.max(...area.nodes.map((n) => n.r + (n.names ? n.names.length - 1 : 0) * G.h / G.rowH)) + 1;
  G.padL = exitSides.has('left') ? 170 : 84;
  G.padR = exitSides.has('right') ? 170 : 84;
  G.padT = exitSides.has('top') ? 62 : 36;
  G.padB = exitSides.has('bottom') ? 64 : 30;
  const W = G.padL + G.padR + (cols - 1) * G.colW;
  const H = G.padT + G.padB + (rows - 1) * G.rowH;

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'zd-svg', role: 'img', 'aria-label': `${area.title}地圖連接圖`,
    style: `max-width:${W}px;min-width:${Math.min(W, 760)}px` });
  const gEdges = el('g', { class: 'zd-edges' }, svg);
  const gExits = el('g', { class: 'zd-exits' }, svg);
  const gNodes = el('g', { class: 'zd-nodes' }, svg);
  const links = new Map(); // id -> Set(edge elements)
  const neighbors = new Map();
  const addLink = (id, e, other) => {
    if (!links.has(id)) { links.set(id, new Set()); neighbors.set(id, new Set()); }
    links.get(id).add(e); neighbors.get(id).add(other);
  };

  // 連線
  for (const raw of area.edges) {
    const e = Array.isArray(raw) ? { a: raw[0], b: raw[1] } : raw;
    const A = byId.get(e.a), B = byId.get(e.b);
    if (!A || !B) { console.warn('[area-diagram] 找不到地圖', e); continue; }
    const auto = autoSides(A, B, e.bend);
    const sa = e.from || auto[0], sb = e.to || auto[1];
    const p0 = anchor(A, sa, e.fromDx || 0, e.fromDy || 0);
    const p1 = anchor(B, sb, e.toDx || 0, e.toDy || 0);
    let mid = (e.via || []).map((v) => [px(v.c) + (v.dx || 0), py(v.r) + (v.dy || 0)]);
    if (!e.via && p0[0] !== p1[0] && p0[1] !== p1[1]) {
      const hA = sa === 'left' || sa === 'right', hB = sb === 'left' || sb === 'right';
      if (hA && !hB) mid = [[p1[0], p0[1]]];
      else if (!hA && hB) mid = [[p0[0], p1[1]]];
      else if (hA && hB) { const mx = (p0[0] + p1[0]) / 2; mid = [[mx, p0[1]], [mx, p1[1]]]; }
      else { const my = (p0[1] + p1[1]) / 2; mid = [[p0[0], my], [p1[0], my]]; }
    }
    const pts = [p0, ...mid, p1];
    const path = el('path', { d: roundedPath(pts), class: 'zd-edge' }, gEdges);
    if (e.junction) {
      const j = mid[e.junction === true ? 1 : e.junction];
      if (j) el('circle', { cx: j[0], cy: j[1], r: 3.5, class: 'zd-junction' }, gEdges);
    }
    addLink(e.a, path, e.b); addLink(e.b, path, e.a);
  }

  // 地圖方塊
  for (const n of area.nodes) {
    const id = n.id || n.name;
    const b = nodeBox(n);
    const g = el('g', { class: `zd-node zd-${n.type}`, 'data-id': id }, gNodes);
    el('rect', { x: b.x - b.w / 2, y: b.y - b.h / 2, width: b.w, height: b.h, rx: 7, class: 'zd-box' }, g);
    const names = n.names || [n.name];
    names.forEach((nm, i) => {
      const cy = b.y - b.h / 2 + G.h * i + G.h / 2;
      const hit = el('g', { class: 'zd-hit', tabindex: 0, role: 'button', 'aria-label': `查看${nm}地圖資料` }, g);
      el('rect', { x: b.x - b.w / 2, y: cy - G.h / 2, width: b.w, height: G.h, rx: 7, class: 'zd-hitbox' }, hit);
      const lv = getLevel(nm);
      const t = el('text', { x: b.x, y: lv ? cy - 8 : cy, class: 'zd-label' }, hit);
      t.textContent = (i === 0 && n.label) || nm;
      if (lv) {
        const l = el('text', { x: b.x, y: cy + 10, class: 'zd-lv' }, hit);
        l.textContent = `Lv ${lv}`;
      }
      if (n.type === 'special') {
        // 鎖頭：需要破邪護符才能進場
        const lx = b.x + b.w / 2 - 15, ly = cy - G.h / 2 + 9;
        const lock = el('g', { class: 'zd-lock', transform: `translate(${lx},${ly})` }, g);
        el('path', { d: 'M-3.2,-0.5 v-2.3 a3.2,3.2 0 0 1 6.4,0 v2.3', class: 'zd-lock-shackle' }, lock);
        el('rect', { x: -4.6, y: -0.8, width: 9.2, height: 7, rx: 1.5, class: 'zd-lock-body' }, lock);
      }
      const title = el('title', {}, hit); title.textContent = `${nm}${n.type === 'special' ? '（需要破邪護符才能進場）' : ''}（點擊查看地圖資料）`;
      const open = () => typeof window.openMapDetail === 'function' && window.openMapDetail(nm);
      hit.addEventListener('click', open);
      hit.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); } });
      if (i > 0) el('line', { x1: b.x - b.w / 2 + 8, x2: b.x + b.w / 2 - 8, y1: cy - G.h / 2, y2: cy - G.h / 2, class: 'zd-sep' }, g);
    });

    // 通往其他區域
    for (const x of n.exits || []) {
      const gap = 34;
      let p0, p1, tx, ty, anchorTxt = 'middle';
      if (x.side === 'top') { p0 = [b.x, b.y - b.h / 2]; p1 = [b.x, b.y - b.h / 2 - gap + 10]; tx = b.x; ty = b.y - b.h / 2 - gap; }
      if (x.side === 'bottom') { p0 = [b.x, b.y + b.h / 2]; p1 = [b.x, b.y + b.h / 2 + gap - 10]; tx = b.x; ty = b.y + b.h / 2 + gap; }
      if (x.side === 'left') { p0 = [b.x - b.w / 2, b.y]; p1 = [b.x - b.w / 2 - 34, b.y]; tx = b.x - b.w / 2 - 38; ty = b.y; anchorTxt = 'end'; }
      if (x.side === 'right') { p0 = [b.x + b.w / 2, b.y]; p1 = [b.x + b.w / 2 + 34, b.y]; tx = b.x + b.w / 2 + 38; ty = b.y; anchorTxt = 'start'; }
      const gx = el('g', { class: 'zd-exit', tabindex: 0, role: 'button' }, gExits);
      el('line', { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], class: 'zd-exit-line' }, gx);
      const t = el('text', { x: tx, y: ty, class: 'zd-exit-label', 'text-anchor': anchorTxt }, gx);
      const dest = x.area ? AREAS[x.area].title : x.to;
      t.textContent = `往 ${dest}`;
      const title = el('title', {}, gx); title.textContent = x.area ? `切換到${dest}` : `${dest}（其他區域，點擊查看地圖資料）`;
      const go = () => {
        if (x.area) openAreaTab(x.area);
        else if (typeof window.openMapDetail === 'function') window.openMapDetail(x.to);
      };
      gx.addEventListener('click', go);
      gx.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
    }

    // 滑鼠移上去：標出相連的地圖
    const on = () => {
      svg.classList.add('is-focus');
      g.classList.add('is-hot');
      (links.get(id) || []).forEach((p) => p.classList.add('is-hot'));
      (neighbors.get(id) || []).forEach((o) => gNodes.querySelector(`[data-id="${o}"]`)?.classList.add('is-near'));
    };
    const off = () => {
      svg.classList.remove('is-focus');
      svg.querySelectorAll('.is-hot, .is-near').forEach((x) => x.classList.remove('is-hot', 'is-near'));
    };
    g.addEventListener('mouseenter', on); g.addEventListener('mouseleave', off);
    g.addEventListener('focusin', on); g.addEventListener('focusout', off);
  }

  container.innerHTML = '';
  const legend = document.createElement('div');
  legend.className = 'zd-legend';
  legend.innerHTML = `
    <span><i class="zd-sw zd-sw-town"></i>主城</span>
    <span><i class="zd-sw zd-sw-town2"></i>新手村</span>
    <span><i class="zd-sw zd-sw-field"></i>野外</span>
    <span><i class="zd-sw zd-sw-dungeon"></i>洞窟／地城</span>
    <span><i class="zd-sw zd-sw-special"></i>需破邪護符</span>
    <span><i class="zd-sw zd-sw-exit"></i>通往其他區域</span>`;
  const scroller = document.createElement('div');
  scroller.className = 'zd-scroll';
  scroller.appendChild(svg);
  container.append(legend, scroller);
}

export function renderAreaDiagrams(root = document) {
  root.querySelectorAll('.area-diagram[data-area]').forEach((box) => {
    const area = AREAS[box.dataset.area];
    if (area) renderArea(box, area);
  });
}

document.addEventListener('mapdata:ready', () => renderAreaDiagrams());

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => renderAreaDiagrams());
else renderAreaDiagrams();
