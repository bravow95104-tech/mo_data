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
// 找出要一起改的地方：同一張表的欄位一次查完，所有表同時查（以前一欄一欄排隊查，道具要查 51 次）
// onProgress(查完幾張, 共幾張)
async function planRename(tableName, oldName, newName, scopeValue, selfId, onProgress) {
    const plan = new Map(); // 'table|id' -> { table, id, old: {col: 原值}, changes: {col: 新值} }
    const skipped = [];
    const byTable = new Map();
    (RENAME_REFS[tableName] || []).forEach(([table, ...ref]) => { if (!byTable.has(table)) byTable.set(table, []); byTable.get(table).push(ref); });
    const total = byTable.size;
    let done = 0;
    onProgress?.(0, total);
    const scan = (table, refs, rows) => rows.forEach(r => refs.forEach(([col, mode, scopeCol]) => {
        if (table === tableName && String(r.id) === String(selfId)) return;
        if (scopeCol && tt(r[scopeCol]) !== tt(scopeValue)) return;
        if (r[col] == null) return;
        const nv = replaceName(r[col], oldName, newName, mode);
        if (nv === String(r[col])) return;
        const k = table + '|' + r.id;
        if (!plan.has(k)) plan.set(k, { table, id: r.id, old: {}, changes: {} });
        plan.get(k).old[col] = r[col];
        plan.get(k).changes[col] = nv;
    }));
    const colsOf = (refs) => [...new Set(['id', ...refs.flatMap(([col, , scopeCol]) => scopeCol ? [col, scopeCol] : [col])])].join(',');
    await Promise.all([...byTable].map(async ([table, refs]) => {
        try { scan(table, refs, await fetchAllRows(table, colsOf(refs))); }
        catch {
            // 整張查不到（例如少一個欄位）就一欄一欄試，查得到的還是要改
            for (const ref of refs) {
                try { scan(table, [ref], await fetchAllRows(table, colsOf([ref]))); }
                catch { skipped.push(`${TABLE_TITLE(table)}.${ref[0]}`); }
            }
        }
        onProgress?.(++done, total);
    }));
    return { list: [...plan.values()], skipped };
}
// 存檔前先查好：哪些地方用到舊名稱、圖檔要不要跟著改名（這裡只查，不改任何東西）
export async function prepareRename(config, oldName, newName, scopeValue, selfId, onProgress) {
    const [plan, images] = await Promise.all([
        planRename(config.tableName, oldName, newName, scopeValue, selfId, onProgress),
        planRenameImages(config, oldName, newName),
    ]);
    return { ...plan, images };
}
// 給確認視窗看的摘要
export function renameSummary(plan) {
    const byTable = new Map();
    plan.list.forEach(p => byTable.set(p.table, (byTable.get(p.table) || 0) + 1));
    return [...byTable].map(([t, n]) => {
        const p = plan.list.find(x => x.table === t);
        const v = String(Object.values(p.changes)[0]).replace(/\s+/g, ' ');
        return `${TABLE_TITLE(t)}：${n} 筆（例如改成「${v.length > 30 ? v.slice(0, 30) + '…' : v}」）`;
    });
}
// 主資料存好之後才呼叫；回傳真的改到的那些（給「復原」用）
export async function applyRename(plan, onProgress) {
    const ok = [], fails = [];
    for (let i = 0; i < plan.list.length; i += 10) {
        onProgress?.(i, plan.list.length);
        await Promise.all(plan.list.slice(i, i + 10).map(async p => {
            try {
                const { error } = await supabase.from(p.table).update(p.changes).eq('id', p.id);
                if (error) throw error;
                ok.push(p);
            } catch (e) { fails.push(`${TABLE_TITLE(p.table)} #${p.id}：${e.message}`); }
        }));
    }
    [...new Set(plan.list.map(p => p.table))].forEach(t => invalidateCachesFor(t));
    if (fails.length) alert(`這一筆已存好。其他地方的舊名稱改了 ${ok.length} 筆，${fails.length} 筆失敗：\n` + fails.slice(0, 10).join('\n'));
    return ok;
}
// 圖檔：找出還是舊名字、新名字又還沒有的圖
async function planRenameImages(config, oldName, newName) {
    if (!config.image) return [];
    const nf = NAME_FIELD[config.tableName];
    const values = formValues();
    const pathsOf = (name) => (config.image({ ...values, [nf]: name }) || []).map(e => Array.isArray(e) ? e.filter(Boolean) : (e ? [e] : [])).filter(e => e.length);
    const olds = pathsOf(oldName), news = pathsOf(newName);
    const out = [];
    for (let i = 0; i < olds.length; i++) {
        const oldUrl = await firstLoadable(olds[i]);
        if (!oldUrl) continue;
        const newUrl = news[i]?.[news[i].length - 1];
        if (!newUrl || await imageExists(newUrl)) continue;
        out.push({ from: shortPath(oldUrl), to: shortPath(newUrl) });
    }
    return out;
}
export const canCopyImages = () => !!ghToken();
// 有設定 GitHub 金鑰：複製一份新名字的圖（舊圖留著）。主資料存好之後才呼叫
export async function copyRenamedImages(images) {
    const fails = [];
    for (const { from, to } of images) {
        try { await ghCopyFile(from, to); }
        catch (e) { fails.push(`${from} → ${to}（${e.message}）`); }
    }
    if (fails.length) alert('資料已存好，但圖檔複製失敗，請手動改名：\n' + fails.join('\n'));
    else if (images.length) showToast(`🖼 已在 GitHub 複製新名字的圖（${images.length} 張，舊圖留著）`);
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
