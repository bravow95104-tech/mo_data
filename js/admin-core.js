// ==========================================
// 後台共用：資料庫連線、共用狀態、小工具
// ==========================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm'
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
// 好幾個檔案都會改到的狀態放在這裡（用 app.名稱 讀寫）
export const app = {
    currentTable: 'dashboard',
    allData: [],
    isDirty: false, // 🚀 追蹤資料是否被修改
    editingOriginal: null, // 正在編輯（或複製來源）的原始資料
    pendingFilterRestore: null,
    loadedTableName: null, // 最近一次載入完成的頁面（跳頁後等資料用）
    zoneDropCache: null,
    findCache: new Map(), // 「全站找資料」抓過的資料表：表名 → { at, rows }
    selectedIds: new Set(),
};

export const SITE = '/mo_data/';
export const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sortZh = (a, b) => String(a).localeCompare(String(b), 'zh-Hant');
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// 分批抓整張表（Supabase 一次最多 1000 筆）
export async function fetchAllRows(table, cols) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from(table).select(cols).order('id', { ascending: true }).range(from, from + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) break;
    }
    return rows;
}

// 各表的材料欄數（material1～N）
export const MATERIAL_COLS = { weapons: 11, equipment: 11, accessories: 5, medicine: 5, beautiful: 5 };

export const tt = (v) => String(v ?? '').trim();
export const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function isBoolField(f) { return f.type === 'select' && (f.options || []).some(o => String(o).toLowerCase() === 'true'); }
