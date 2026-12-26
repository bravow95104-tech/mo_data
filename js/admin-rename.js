// ==========================================
// 後台改名連動、同名檢查
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { supabase, app, fetchAllRows, MATERIAL_COLS, tt, escRe } from './admin-core.js'
import { showToast } from './admin-ui.js'
import { invalidateCachesFor } from './admin-suggest.js'
import { formValues, imageExists, firstLoadable, shortPath } from './admin-form.js'
import { ghToken, ghCopyFile } from './admin-upload.js'

// ---------- 每張表的「名稱欄位」（改名連動、同名檢查用）----------
export const NAME_FIELD = {
    heroes: 'name', awakening: 'skill_name', garbage: 'name', works: 'name', items: 'items', medicine: 'item',
    accessories: 'item', weapons: 'item', equipment: 'item', card_equip: 'card_id', card_active: 'card_id',
    card_passive: 'card_id', card_spirit: 'card_id', monsters: 'name', detailed_map: 'mapid',
    map_polygon_zones: 'zone_name', game_systems: 'title', mapdescription: 'title', quests: 'quest_id',
    random_quest: 'quest_name', quest_job: 'quest_name', beautiful: 'beauty_id', equip_combo: 'skillname', runereset: 'item',
};
const NO_DUP_CHECK = ['map_polygon_zones']; // 同名分區（分好幾塊畫）是正常的

// ---------- 改名時要一起改的地方 ----------
// [資料表, 欄位, 比對方式, 範圍欄位]　exact＝整格一樣才換；list＝「、」分隔的名稱（可帶數量）
const MAT_REFS = Object.entries(MATERIAL_COLS).flatMap(([t, n]) => Array.from({ length: n }, (_, i) => [t, 'material' + (i + 1), 'list'])).concat([['items', 'materials', 'list']]);
const TEXT_REFS = [
    ['quests', 'award', 'list'], ['quests', 'process_item', 'list'], ['quest_star', 'award', 'list'], ['quest_star', 'material', 'list'],
    ['quest_job', 'award', 'list'], ['random_quest', 'collect_item', 'list'], ['random_quest', 'rewards', 'list'], ['random_quest', 'item_icons', 'list'],
    ['map_zone_drops', 'drop_other', 'list'], ['map_zone_drops', 'drop_product', 'list'],
    ['world_drop_tiers', 'drop_materials', 'list'], ['world_drop_tiers', 'drop_other', 'list'], ['world_drop_tiers', 'drop_recipes', 'list'],
];
const EQUIP_CARD_REFS = [['map_zone_drops', 'drop_equidcard', 'list'], ['world_drop_tiers', 'drop_card_equip', 'list'], ['heroes', 'equipment_new', 'exact'], ['heroes', 'equipment_old', 'exact']];
export const RENAME_REFS = {
    items: [...MAT_REFS, ...TEXT_REFS],
    garbage: [...MAT_REFS, ['map_zone_drops', 'drop_rubbish', 'list'], ...TEXT_REFS],
    works: [...MAT_REFS, ['map_resources', 'resource_name', 'exact'], ...TEXT_REFS],
    medicine: [...MAT_REFS, ...TEXT_REFS],
    accessories: [...MAT_REFS, ...TEXT_REFS],
    weapons: [...MAT_REFS, ...TEXT_REFS],
    equipment: [...MAT_REFS, ...TEXT_REFS],
    heroes: [['map_zone_drops', 'drop_heroes', 'list'], ['world_drop_tiers', 'drop_card_hero', 'list'], ['awakening', 'heros', 'list'],
        ['card_equip', 'hero_name', 'list'], ['card_active', 'hero_name', 'list'], ['card_passive', 'hero_name', 'list'], ['card_spirit', 'hero_name', 'list']],
    card_equip: [...EQUIP_CARD_REFS, ...TEXT_REFS],
    card_spirit: [...EQUIP_CARD_REFS, ...TEXT_REFS],
    card_active: [['map_zone_drops', 'drop_skillcard', 'list'], ['world_drop_tiers', 'drop_card_active', 'list'], ...TEXT_REFS],
    card_passive: [['map_zone_drops', 'drop_skillcard', 'list'], ['world_drop_tiers', 'drop_card_passive', 'list'], ...TEXT_REFS],
    monsters: [['monster_spawns', 'monster_name', 'exact'], ['monster_zone_spawns', 'monster_name', 'exact'], ['random_quest', 'target_monster', 'list']],
    detailed_map: [['monster_spawns', 'map_name', 'exact'], ['monster_zone_spawns', 'map_name', 'exact'], ['map_polygon_zones', 'map_name', 'exact'],
        ['map_zone_drops', 'map_id', 'exact'], ['map_npcs', 'map_name', 'exact'], ['map_portals', 'map_name', 'exact'], ['map_portals', 'to_map', 'exact'],
        ['map_resources', 'map_id', 'exact'], ['random_quest', 'map_id', 'exact'], ['random_quest', 'location', 'list'], ['quests', 'area', 'list'],
        ['monsters', 'maps', 'list'], ['glory_drop', 'area', 'list'], ['glory_drop_player', 'area', 'list']],
    // 分區：只改同一張地圖的（範圍欄位＝那張地圖）
    map_polygon_zones: [['map_polygon_zones', 'zone_name', 'exact', 'map_name'], ['map_zone_drops', 'zone_name', 'exact', 'map_id'],
        ['monster_zone_spawns', 'zone_name', 'exact', 'map_name'], ['random_quest', 'zone_name', 'exact', 'map_id']],
};
export const TABLE_TITLE = (table) => (Object.values(TABLE_CONFIGS).find(c => c.tableName === table)?.title || table).replace(/管理$/, '');
const NAME_SEP = '、,，\\n\\s+＋/／;；:：「」『』()（）\\[\\]';
function replaceName(text, oldName, newName, mode) {
    const s = String(text ?? '');
    if (mode === 'exact') return tt(s) === oldName ? newName : s;
    const re = new RegExp(`(^|[${NAME_SEP}])${escRe(oldName)}(?=$|[${NAME_SEP}\\d×xX*])`, 'g');
    return s.replace(re, (m, p) => p + newName);
}
async function planRename(tableName, oldName, newName, scopeValue, selfId) {
    const plan = new Map(); // 'table|id' -> { table, id, changes: {col: newVal} }
    const skipped = [];
    for (const [table, col, mode, scopeCol] of (RENAME_REFS[tableName] || [])) {
        let rows;
        try { rows = await fetchAllRows(table, `id,${col}${scopeCol ? ',' + scopeCol : ''}`); }
        catch (e) { skipped.push(`${TABLE_TITLE(table)}.${col}`); continue; }
        rows.forEach(r => {
            if (table === tableName && String(r.id) === String(selfId)) return;
            if (scopeCol && tt(r[scopeCol]) !== tt(scopeValue)) return;
            if (r[col] == null) return;
            const nv = replaceName(r[col], oldName, newName, mode);
            if (nv === String(r[col])) return;
            const k = table + '|' + r.id;
            if (!plan.has(k)) plan.set(k, { table, id: r.id, changes: {} });
            plan.get(k).changes[col] = nv;
        });
    }
    return { list: [...plan.values()], skipped };
}
export async function runRenameLinks(config, oldName, newName, scopeValue, selfId) {
    showToast('🔎 正在找哪些地方用到舊名稱…');
    let res;
    try { res = await planRename(config.tableName, oldName, newName, scopeValue, selfId); }
    catch (e) { alert('找舊名稱時出錯，其他資料沒有改：' + e.message); return; }
    const imgMsg = await renameImageHint(config, oldName, newName);
    if (!res.list.length) {
        if (imgMsg) alert(`其他資料沒有用到「${oldName}」。\n\n${imgMsg}`);
        return;
    }
    const byTable = new Map();
    res.list.forEach(p => byTable.set(p.table, (byTable.get(p.table) || 0) + 1));
    const lines = [...byTable].map(([t, n]) => `・${TABLE_TITLE(t)}：${n} 筆`);
    const sample = res.list.slice(0, 3).map(p => Object.entries(p.changes).map(([c, v]) => `  ${TABLE_TITLE(p.table)}：${String(v).slice(0, 40)}`).join('\n')).join('\n');
    const ok = confirm(`「${oldName}」改成「${newName}」了。\n其他地方還有用到舊名稱，要一起改嗎？\n\n${lines.join('\n')}\n\n改完的樣子（前幾筆）：\n${sample}\n\n按「確定」一起改；按「取消」只改這一筆。${imgMsg ? '\n\n' + imgMsg : ''}`);
    if (!ok) return;
    let done = 0; const fails = [];
    for (let i = 0; i < res.list.length; i += 10) {
        await Promise.all(res.list.slice(i, i + 10).map(async p => {
            const { error } = await supabase.from(p.table).update(p.changes).eq('id', p.id);
            if (error) fails.push(`${TABLE_TITLE(p.table)} #${p.id}：${error.message}`); else done++;
        }));
    }
    [...byTable.keys()].forEach(invalidateCachesFor);
    if (fails.length) alert(`已改 ${done} 筆，${fails.length} 筆失敗：\n` + fails.slice(0, 10).join('\n'));
    else showToast(`✅ 其他地方的舊名稱也改好了（${done} 筆）`);
}
// 圖檔：有設定 GitHub 金鑰就幫忙複製一份新名字的圖（舊圖留著）；沒有就提醒
async function renameImageHint(config, oldName, newName) {
    if (!config.image) return '';
    const nf = NAME_FIELD[config.tableName];
    const pathsOf = (name) => (config.image({ ...formValues(), [nf]: name }) || []).map(e => Array.isArray(e) ? e.filter(Boolean) : (e ? [e] : [])).filter(e => e.length);
    const olds = pathsOf(oldName), news = pathsOf(newName);
    const msgs = [];
    for (let i = 0; i < olds.length; i++) {
        const oldUrl = await firstLoadable(olds[i]);
        if (!oldUrl) continue;
        const newUrl = news[i]?.[news[i].length - 1];
        if (!newUrl || await imageExists(newUrl)) continue;
        const from = shortPath(oldUrl), to = shortPath(newUrl);
        if (ghToken()) {
            try { await ghCopyFile(from, to); msgs.push(`🖼 已在 GitHub 複製一份新名字的圖：${to}（舊圖 ${from} 留著）`); }
            catch (e) { msgs.push(`🖼 圖檔複製失敗（${e.message}），請手動把 ${from} 改名成 ${to}`); }
        } else msgs.push(`🖼 圖檔還是舊名：${from}，記得改名成 ${to}（或在表單用「上傳圖示」）`);
    }
    return msgs.join('\n');
}

// ---------- 同名檢查 ----------
export function duplicateWarning(config, updates, id) {
    const nf = NAME_FIELD[config.tableName];
    if (!nf || NO_DUP_CHECK.includes(config.tableName) || !(nf in updates)) return null;
    const name = tt(updates[nf]);
    if (!name) return null;
    const same = app.allData.filter(d => String(d.id) !== String(id) && tt(d[nf]) === name);
    return same.length ? `已經有 ${same.length} 筆叫「${name}」了（顯示順序 ${same.map(d => d.sort_id ?? '-').join('、')}）。` : null;
}
