// ==========================================
// 後台資料健檢、缺圖檢查
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { app, SITE, escHtml, sleep, fetchAllRows, tt } from './admin-core.js'
import { loadSuggest, checksDup, dupNames } from './admin-suggest.js'
import { polysOf } from './admin-map.js'
import { firstLoadable, shortPath } from './admin-form.js'
import { TABLE_TITLE } from './admin-rename.js'
import { renderDashTodo } from './admin-dashboard.js'

// ---------- 儀表板「今天要處理的」：健檢結果、最近修改、待救回 ----------
const HEALTH_SUMMARY_KEY = 'modata_health_summary';
export const readHealthSummary = () => { try { return JSON.parse(sessionStorage.getItem(HEALTH_SUMMARY_KEY) || 'null'); } catch { return null; } };
function setHealthSummary(G) {
    const bad = G.filter(g => g.rows && g.rows.length);
    const sum = { at: Date.now(), n: bad.length, top: bad.map(g => ({ title: g.title, count: g.rows.length })) };
    try { sessionStorage.setItem(HEALTH_SUMMARY_KEY, JSON.stringify(sum)); } catch { /* 存不了沒關係 */ }
    showHealthBadge(sum);
    if (app.currentTable === 'dashboard') renderDashTodo();
}
function showHealthBadge(sum) {
    // 選單收著也看得到：「選單」按鈕和「資料健檢」都顯示數量
    [document.getElementById('navToggle'), document.querySelector('.nav-item[data-page="health"]')].forEach(el => {
        if (!el) return;
        let b = el.querySelector('.nav-badge');
        if (!sum || !sum.n) { if (b) b.remove(); return; }
        if (!b) { b = document.createElement('span'); b.className = 'nav-badge'; el.appendChild(b); }
        b.textContent = sum.n;
        b.title = `資料健檢有 ${sum.n} 類要看看`;
    });
}
// 登入後在背景跑一次健檢（同一個分頁 10 分鐘內不重跑），選單顯示問題數量
export async function autoHealthCheck() {
    const old = readHealthSummary();
    if (old && Date.now() - old.at < 10 * 60 * 1000) { showHealthBadge(old); return; }
    try { setHealthSummary(await computeHealthGroups()); } catch (e) { console.warn('背景健檢失敗', e); }
}

// ---------- 6. 資料健檢 ----------
let healthHtml = '';
export function renderHealthView() {
    const box = document.getElementById('healthView');
    box.innerHTML = `
            <div class="table-card health-card">
                <p style="margin-top:0; color:#475569; line-height:1.7;">一鍵找出「名稱對不上」「重複的資料」「同一格重複輸入」「掉落名稱打錯」「座標跑出地圖外」「缺圖」的資料。每一筆旁邊的「修改」會直接打開那筆資料。只會讀資料，不會改任何東西。</p>
                <button type="button" class="btn btn-primary" id="runHealthBtn"><i class="fas fa-stethoscope"></i> 檢查名稱與座標</button>
                <button type="button" class="btn" style="background:#fef3c7; color:#92400e;" id="runImgHealthBtn"><i class="fas fa-image"></i> 檢查缺圖（比較久，約 1～2 分鐘）</button>
                <div id="healthResult" style="margin-top:20px;">${healthHtml}</div>
            </div>`;
    document.getElementById('runHealthBtn').onclick = runHealthCheck;
    document.getElementById('runImgHealthBtn').onclick = runImageCheck;
}
function renderHealthGroups(groups, title) {
    const bad = groups.filter(g => g.rows.length);
    const good = groups.filter(g => !g.rows.length);
    let html = `<h3 style="margin:0 0 10px;">${escHtml(title)}：${bad.length ? `有 ${bad.length} 類要看看` : '全部沒問題 🎉'}</h3>`;
    html += bad.map(g => `
            <details class="health-group" ${g.rows.length <= 30 ? 'open' : ''}>
                <summary><b>${escHtml(g.title)}</b> <span class="health-count">${g.rows.length} 筆</span>${g.desc ? `<div class="field-hint">${escHtml(g.desc)}</div>` : ''}</summary>
                <ul>${g.rows.slice(0, 300).map(r => `<li>${escHtml(r.text)} ${r.id != null ? `<button type="button" class="btn btn-edit health-fix" onclick="goEdit('${r.page || g.page}','${escHtml(r.id)}')"><i class="fas fa-edit"></i> 修改</button>` : ''}</li>`).join('')}${g.rows.length > 300 ? `<li>…還有 ${g.rows.length - 300} 筆</li>` : ''}</ul>
            </details>`).join('');
    if (good.length) html += `<p class="field-hint" style="margin-top:12px;">✓ 沒問題：${good.map(g => escHtml(g.title)).join('、')}</p>`;
    return html;
}
export async function runHealthCheck() {
    const res = document.getElementById('healthResult');
    res.innerHTML = '<p>檢查中…</p>';
    try {
        const G = await computeHealthGroups();
        healthHtml = renderHealthGroups(G, '名稱與座標');
        res.innerHTML = healthHtml;
        setHealthSummary(G);
    } catch (e) {
        res.innerHTML = `<p style="color:#dc2626;">檢查失敗：${escHtml(e.message)}</p>`;
    }
}
// 名稱與座標檢查：回傳每一類的結果（選單紅點、儀表板也用這個）
async function computeHealthGroups() {
    {
        const [maps, monsters, zones, spawns, zspawns, portals, npcs, resources, drops] = await Promise.all([
            fetchAllRows('detailed_map', 'id,mapid,game_max_x,game_max_y,approach_a'),
            fetchAllRows('monsters', 'id,name'),
            fetchAllRows('map_polygon_zones', 'id,map_name,zone_name,points'),
            fetchAllRows('monster_spawns', 'id,map_name,monster_name'),
            fetchAllRows('monster_zone_spawns', 'id,map_name,zone_name,monster_name'),
            fetchAllRows('map_portals', 'id,map_name,to_map,x,y'),
            fetchAllRows('map_npcs', 'id,map_name,npc_name,x,y'),
            fetchAllRows('map_resources', 'id,map_id,resource_name,x,y'),
            fetchAllRows('map_zone_drops', 'id,map_id,zone_name,drop_heroes,drop_equidcard,drop_skillcard,drop_rubbish'),
        ]);
        // 名稱清單（掉落名稱比對用）；某張表讀不到就跳過那項檢查
        const optional = async (fn) => { try { return await fn(); } catch (e) { console.warn(e); return null; } };
        const [worldDrops, quests, starQuests, heroNames, equipNames, skillNames, activeNames, passiveNames, garbageNames] = await Promise.all([
            optional(() => fetchAllRows('world_drop_tiers', 'id,min_lv,max_lv,drop_card_equip,drop_card_active,drop_card_passive,drop_card_hero')),
            optional(() => fetchAllRows('quests', 'id,quest_id,start')),
            optional(() => fetchAllRows('quest_star', 'id,quest_name,start')),
            optional(() => loadSuggest('heroes')), optional(() => loadSuggest('equipCard')), optional(() => loadSuggest('skillCard')),
            optional(() => loadSuggest('activeCard')), optional(() => loadSuggest('passiveCard')), optional(() => loadSuggest('garbage')),
        ]);
        const t = (v) => String(v ?? '').trim();
        const mapInfo = new Map(maps.filter(m => t(m.mapid)).map(m => [t(m.mapid), m]));
        const monSet = new Set(monsters.map(m => t(m.name)));
        const zoneSet = new Set(zones.map(z => t(z.map_name) + '｜' + t(z.zone_name)));
        const spawnMon = new Set(spawns.map(s => t(s.monster_name)));
        const outOfMap = (map, x, y) => {
            const m = mapInfo.get(t(map));
            if (!m || x == null || y == null) return false;
            const mx = Number(m.game_max_x), my = Number(m.game_max_y);
            if (!(mx > 1 && my > 1)) return false;
            return x < 0 || y < 0 || x > mx || y > my;
        };
        const G = [];
        const add = (title, page, rows, desc) => G.push({ title, page, rows, desc });
        add('地圖出沒怪物：地圖名稱對不上', 'monster_spawns', spawns.filter(s => !mapInfo.has(t(s.map_name))).map(s => ({ id: s.id, text: `${s.map_name}／${s.monster_name}` })));
        add('地圖出沒怪物：怪物圖鑑沒有這隻', 'monster_spawns', spawns.filter(s => !monSet.has(t(s.monster_name))).map(s => ({ id: s.id, text: `${s.map_name}／${s.monster_name}` })));
        add('分區出沒怪物：地圖或分區對不上', 'monster_zone_spawns', zspawns.filter(s => !zoneSet.has(t(s.map_name) + '｜' + t(s.zone_name))).map(s => ({ id: s.id, text: `${s.map_name}／${s.zone_name}／${s.monster_name}` })), '地圖名稱＋區域名稱要和「地圖區域管理」一樣');
        add('分區出沒怪物：怪物圖鑑沒有這隻', 'monster_zone_spawns', zspawns.filter(s => !monSet.has(t(s.monster_name))).map(s => ({ id: s.id, text: `${s.map_name}／${s.zone_name}／${s.monster_name}` })));
        add('地圖傳點：所在地圖對不上', 'map_portals', portals.filter(p => !mapInfo.has(t(p.map_name))).map(p => ({ id: p.id, text: `${p.map_name} → ${p.to_map || '（空白）'}` })));
        add('地圖傳點：通往的地圖不存在（點了跳不過去）', 'map_portals', portals.filter(p => t(p.to_map) && !mapInfo.has(t(p.to_map))).map(p => ({ id: p.id, text: `${p.map_name} → ${p.to_map}` })));
        add('地圖傳點：座標超出地圖範圍', 'map_portals', portals.filter(p => outOfMap(p.map_name, p.x, p.y)).map(p => ({ id: p.id, text: `${p.map_name} → ${p.to_map}（${p.x}, ${p.y}）` })));
        add('地圖 NPC：地圖名稱對不上', 'map_npcs', npcs.filter(n => !mapInfo.has(t(n.map_name))).map(n => ({ id: n.id, text: `${n.map_name}／${n.npc_name}` })));
        add('地圖 NPC：座標超出地圖範圍', 'map_npcs', npcs.filter(n => outOfMap(n.map_name, n.x, n.y)).map(n => ({ id: n.id, text: `${n.map_name}／${n.npc_name}（${n.x}, ${n.y}）` })));
        add('採集點：地圖名稱對不上', 'map_resources', resources.filter(r => !mapInfo.has(t(r.map_id))).map(r => ({ id: r.id, text: `${r.map_id}／${r.resource_name}` })));
        add('採集點：座標超出地圖範圍', 'map_resources', resources.filter(r => outOfMap(r.map_id, r.x, r.y)).map(r => ({ id: r.id, text: `${r.map_id}／${r.resource_name}（${r.x}, ${r.y}）` })));
        add('地圖分區：地圖名稱對不上', 'map_polygon_zones', zones.filter(z => !mapInfo.has(t(z.map_name))).map(z => ({ id: z.id, text: `${z.map_name}／${z.zone_name}` })));
        // 副本地圖（地圖資訊勾「副本」）的分區只是關卡名稱（1-1、1-2…），本來就不用畫範圍，不檢查點位
        const isDungeon = (map) => String(mapInfo.get(t(map))?.approach_a ?? '').split('、').includes('副本');
        add('地圖分區：點位不到 3 個或格式錯', 'map_polygon_zones', zones.filter(z => { if (isDungeon(z.map_name)) return false; const ps = polysOf(z.points); return !ps.length || ps.some(p => p.length < 3); }).map(z => ({ id: z.id, text: `${z.map_name}／${z.zone_name}` })), '地圖資訊勾了「副本」的地圖不檢查（關卡不用畫範圍）');
        add('區域掉落：地圖名稱對不上', 'map_zone_drops', drops.filter(d => !mapInfo.has(t(d.map_id))).map(d => ({ id: d.id, text: `${d.map_id}／${d.zone_name || '（空白）'}` })));
        // 整張地圖都沒畫分區（例如寒冰洞第一層～第十五層）或是副本：網站直接用掉落表的名稱當按鈕，不用分區，不算錯
        const mapsWithZones = new Set(zones.map(z => t(z.map_name)));
        add('區域掉落：區域名稱和這張地圖的分區對不上', 'map_zone_drops', drops.filter(d => t(d.zone_name) && t(d.zone_name) !== '全區' && mapsWithZones.has(t(d.map_id)) && !isDungeon(d.map_id) && !zoneSet.has(t(d.map_id) + '｜' + t(d.zone_name))).map(d => ({ id: d.id, text: `${d.map_id}／${d.zone_name}` })), '這張地圖有畫分區，但這筆掉落的區域名稱跟分區名稱不一樣（可能打錯或分區改過名）。網站還是會多一顆按鈕顯示掉落，只是地圖上不會框出範圍。整張地圖都沒畫分區、或勾了副本的地圖不檢查');
        const spawnPair = new Set(spawns.map(s => t(s.map_name) + '｜' + t(s.monster_name)));
        add('分區出沒怪物：「地圖出沒怪物」沒有這隻', 'monster_zone_spawns', zspawns.filter(s => !spawnPair.has(t(s.map_name) + '｜' + t(s.monster_name))).map(s => ({ id: s.id, text: `${s.map_name}／${s.zone_name}／${s.monster_name}` })), '分區有這隻怪，但整張地圖的出沒清單沒有，地圖等級和怪物圖鑑會漏掉。打開這筆按一次儲存就會自動補上');
        add('怪物圖鑑：沒有任何出沒地圖的怪', 'monsters', monsters.filter(m => !spawnMon.has(t(m.name))).map(m => ({ id: m.id, text: m.name })), '可能是活動怪或還沒補「地圖出沒怪物」，不一定是錯的');
        add('地圖資訊：沒填最大X／最大Y', 'detailed_map', maps.filter(m => !(Number(m.game_max_x) > 1 && Number(m.game_max_y) > 1)).map(m => ({ id: m.id, text: m.mapid })), '沒填時會改用圖片大小換算，通常沒關係');
        // 重複的資料
        const dupRows = (rows, keyFn, textFn) => {
            const seen = new Map();
            rows.forEach(r => { const k = keyFn(r); if (!k) return; if (!seen.has(k)) seen.set(k, []); seen.get(k).push(r); });
            return [...seen.values()].filter(g => g.length > 1).flatMap(g => g.slice(1).map(r => ({ id: r.id, text: textFn(r) + `（同樣的有 ${g.length} 筆）` })));
        };
        add('重複：地圖資訊同名地圖', 'detailed_map', dupRows(maps, m => t(m.mapid), m => m.mapid), '同名地圖會讓網站抓到其中一筆，另一筆的設定等於沒用');
        add('重複：怪物圖鑑同名怪物', 'monsters', dupRows(monsters, m => t(m.name), m => m.name));
        add('重複：地圖出沒怪物', 'monster_spawns', dupRows(spawns, s => t(s.map_name) + '｜' + t(s.monster_name), s => `${s.map_name}／${s.monster_name}`));
        add('重複：分區出沒怪物', 'monster_zone_spawns', dupRows(zspawns, s => [s.map_name, s.zone_name, s.monster_name].map(t).join('｜'), s => `${s.map_name}／${s.zone_name}／${s.monster_name}`));
        // 同名分區是正常用法：一個區分成好幾塊畫（例如琉球仙島 2區），網站會當成同一區一起框起來。只抓「範圍也一模一樣」的真重複
        add('重複：地圖分區（同名而且範圍一模一樣）', 'map_polygon_zones', dupRows(zones, z => [t(z.map_name), t(z.zone_name), JSON.stringify(z.points ?? null)].join('｜'), z => `${z.map_name}／${z.zone_name}`), '同一區分成好幾塊畫是可以的；這裡只列出連範圍都一樣、多存了一次的');
        add('重複：同一個位置的 NPC', 'map_npcs', dupRows(npcs, n => [n.map_name, n.npc_name, n.x, n.y].map(t).join('｜'), n => `${n.map_name}／${n.npc_name}（${n.x}, ${n.y}）`));
        add('重複：同一個位置的傳點', 'map_portals', dupRows(portals, p => [p.map_name, p.to_map, p.x, p.y].map(t).join('｜'), p => `${p.map_name} → ${p.to_map}（${p.x}, ${p.y}）`));
        add('重複：同一格裡輸入了兩次以上', null, await checkCellDups(), '和編輯表單的黃字提示是同一套規則。按「修改」打開那筆，點黃字的名字、按 Delete，再存檔');
        // 掉落欄位裡打錯的名稱
        const SEP = /[、,，\n]/;
        const unknownIn = (v, list) => { if (!list) return []; const set = new Set(list); return String(v ?? '').split(SEP).map(x => x.trim()).filter(x => x && !set.has(x)); };
        const dropProblems = (rows, cols, ctx) => rows.flatMap(r => cols.flatMap(([col, list, label]) => {
            const bad = unknownIn(r[col], list);
            return bad.length ? [{ id: r.id, text: `${ctx(r)}：${label}「${bad.join('、')}」` }] : [];
        }));
        add('區域掉落：名稱在清單裡找不到', 'map_zone_drops', dropProblems(drops, [['drop_heroes', heroNames, '英雄卡'], ['drop_equidcard', equipNames, '裝備卡'], ['drop_skillcard', skillNames, '技能卡'], ['drop_rubbish', garbageNames, '垃圾']], d => `${d.map_id}／${d.zone_name || '全區'}`), '可能是打錯字、寫法不同（多了括號或數量），或那張卡、那個英雄還沒建資料；網站上就不會變成連結');
        if (worldDrops) add('世界掉落：名稱在清單裡找不到', 'world_drop_tiers', dropProblems(worldDrops, [['drop_card_equip', equipNames, '裝備卡'], ['drop_card_active', activeNames, '主動技能卡'], ['drop_card_passive', passiveNames, '被動技能卡'], ['drop_card_hero', heroNames, '英雄卡']], w => `${w.min_lv}～${w.max_lv} 級`), '可能是打錯字或寫法不同');
        // 任務起點 NPC
        // 比對時去掉空白：地圖 NPC 寫「副將 柳無涯」，任務起點常寫「北門關副將柳無涯」；只寫名字（柳無涯）也算對上
        const noSpace = (v) => t(v).replace(/[\s　]/g, '');
        const npcNames = [...new Set(npcs.flatMap(n => [noSpace(n.npc_name), noSpace(String(n.npc_name || '').trim().split(/[\s　]+/).pop())]).filter(x => x.length >= 2))];
        const noNpc = (rows, nameCol) => (rows || []).filter(q => t(q.start) && !npcNames.some(n => noSpace(q.start).includes(n))).map(q => ({ id: q.id, text: `${q[nameCol]}：${q.start}` }));
        const npcDesc = '起點裡找不到任何「地圖 NPC」的名稱。可能是 NPC 還沒建、名字寫法不同，或起點本來就不是 NPC，不一定是錯的';
        if (quests) add('一般任務：起點 NPC 對不上', 'quests', noNpc(quests, 'quest_id'), npcDesc);
        if (starQuests) add('星曜任務：起點 NPC 對不上', 'quest_star', noNpc(starQuests, 'quest_name'), npcDesc);
        (await optional(checkPageFiles) || []).forEach(g => G.push(g));
        return G;
    }
}
export async function runImageCheck() {
    const res = document.getElementById('healthResult');
    const pages = Object.entries(TABLE_CONFIGS).filter(([, c]) => c.image);
    const G = [];
    try {
        for (const [page, c] of pages) {
            res.innerHTML = `<p>檢查缺圖中：${escHtml(c.title)}…</p>`;
            const rows = await fetchAllRows(c.tableName, '*');
            const jobs = [];
            rows.forEach(r => {
                const vals = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? '').trim()]));
                (c.image(vals) || []).forEach(e => {
                    const list = Array.isArray(e) ? e.filter(Boolean) : (e ? [e] : []);
                    if (list.length) jobs.push({ r, list });
                });
            });
            const missing = [];
            for (let i = 0; i < jobs.length; i += 16) {
                const part = jobs.slice(i, i + 16);
                const ok = await Promise.all(part.map(j => firstLoadable(j.list)));
                part.forEach((j, k) => { if (!ok[k]) missing.push({ id: j.r.id, text: shortPath(j.list[j.list.length - 1]) }); });
                res.innerHTML = `<p>檢查缺圖中：${escHtml(c.title)}（${Math.min(i + 16, jobs.length)}／${jobs.length}）…</p>`;
            }
            G.push({ title: c.title.replace('管理', '') + '：缺圖', page, rows: missing });
        }
        healthHtml = renderHealthGroups(G, '缺圖');
        res.innerHTML = healthHtml;
    } catch (e) {
        res.innerHTML = `<p style="color:#dc2626;">檢查失敗：${escHtml(e.message)}</p>`;
    }
}
window.goEdit = async (page, id) => {
    const nav = document.querySelector(`.nav-item[data-page="${page}"]`);
    if (!nav) return;
    nav.click();
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
        if (app.currentTable !== page) return;
        if (app.allData.some(d => String(d.id) === String(id))) break;
        await sleep(200);
    }
    window.openEditModal(id);
};

// ---------- 健檢：同一格重複輸入（所有頁面有提示重複的欄位都檢查）----------
async function checkCellDups() {
    const pages = Object.entries(TABLE_CONFIGS).map(([page, c]) => ({ page, c, fields: (c.fields || []).filter(checksDup) })).filter(p => p.fields.length && p.c.tableName);
    const results = await Promise.all(pages.map(async ({ page, c, fields }) => {
        const title = c.title.replace(/管理$/, '');
        const nameCols = (c.displayFields || []).filter(k => k !== 'sort_id').slice(0, 2);
        const cols = [...new Set(['id', ...nameCols, ...fields.map(f => f.id)])].join(',');
        let rows;
        try { rows = await fetchAllRows(c.tableName, cols); }
        catch (e) { console.warn(e); return [{ text: `${title}：讀不到資料，這頁沒檢查到` }]; }
        return rows.flatMap(r => {
            const bad = fields.map(f => ({ f, names: dupNames(f, r[f.id]) })).filter(x => x.names.length);
            if (!bad.length) return [];
            const name = nameCols.map(k => tt(r[k])).filter(Boolean).join('／').slice(0, 40);
            return [{ id: r.id, page, text: `${title}｜${name}：${bad.map(x => `${x.f.label}「${x.names.join('、')}」`).join('；')}` }];
        });
    }));
    return results.flat();
}

// ---------- 健檢：遊戲系統／洞窟走法的頁面檔案在不在 ----------
async function checkPageFiles() {
    const out = [];
    for (const [table, page, dir] of [['game_systems', 'game_systems', 'sys/備援/'], ['mapdescription', 'mapdescription', 'map/description/']]) {
        let rows;
        try { rows = await fetchAllRows(table, 'id,title,file_name,is_active' + (table === 'game_systems' ? ',content' : '')); }
        catch (e) { try { rows = await fetchAllRows(table, 'id,title,file_name,is_active'); } catch (e2) { continue; } }
        rows = rows.filter(r => !tt(r.content)); // 後台已經有文章內容的不需要檔案
        const bad = [];
        await Promise.all(rows.filter(r => String(r.is_active).toLowerCase() === 'true').map(async r => {
            const f = tt(r.file_name);
            if (!f) { bad.push({ id: r.id, text: `${r.title}：沒填檔名` }); return; }
            try { const res = await fetch(SITE + dir + encodeURIComponent(f), { method: 'HEAD', cache: 'no-store' }); if (!res.ok) bad.push({ id: r.id, text: `${r.title}：找不到 ${dir}${f}` }); }
            catch { bad.push({ id: r.id, text: `${r.title}：讀不到 ${dir}${f}` }); }
        }));
        out.push({ title: `${TABLE_TITLE(table)}：頁面檔案不存在`, page, rows: bad, desc: '有開啟但網站資料夾裡沒有這個檔案，點進去會是空白頁。檔案要放進資料夾推上 GitHub，或檢查檔名有沒有打錯' });
    }
    return out;
}
