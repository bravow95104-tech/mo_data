// ==========================================
// 後台沒存的草稿（存在這台電腦的瀏覽器）
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { app, escHtml } from './admin-core.js'
import { showToast } from './admin-ui.js'
import { waitTableLoaded } from './admin-table.js'
import { isSubmitting, afterFormFilled, setFieldValue } from './admin-form.js'

// ---------- 沒存的草稿（存在這台電腦的瀏覽器裡）----------
// 表單有改動就每隔一下存一份；存檔成功或按取消放棄就刪掉。閒置登出、登入過期、關掉分頁都還留著
const DRAFT_KEY = 'modata_admin_drafts';
const readDrafts = () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}'); } catch { return {}; } };
const writeDrafts = (all) => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(all)); } catch (e) { console.warn('草稿存不下', e); } };
export const modalIsOpen = () => document.getElementById('editModal')?.style.display === 'block';
export function draftKeyNow() {
    return app.currentTable + '|' + (document.getElementById('current-record-id')?.value || 'new');
}
function collectDraftValues() {
    const values = {};
    (TABLE_CONFIGS[app.currentTable]?.fields || []).forEach(f => {
        const el = document.getElementById('edit-' + f.id);
        if (!el) return;
        values[f.id] = f.type === 'checkbox'
            ? Array.from(el.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value)
            : el.value;
    });
    return values;
}
// 回傳 true＝有存到
export function saveDraftNow() {
    clearTimeout(draftTimer);
    if (!modalIsOpen() || !app.isDirty || isSubmitting || !TABLE_CONFIGS[app.currentTable]) return false;
    const all = readDrafts();
    const key = draftKeyNow();
    all[key] = {
        page: app.currentTable,
        id: document.getElementById('current-record-id').value || '',
        title: TABLE_CONFIGS[app.currentTable].title.replace(/管理$/, ''),
        label: document.getElementById('modalTitle').innerText,
        at: new Date().toISOString(),
        values: collectDraftValues(),
    };
    // 最多留 30 份，舊的先丟
    const keys = Object.keys(all).sort((a, b) => String(all[b].at).localeCompare(String(all[a].at)));
    keys.slice(30).forEach(k => delete all[k]);
    writeDrafts(all);
    return true;
}
export let draftTimer = null;
export function scheduleDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraftNow, 600);
}
export function deleteDraft(key) {
    clearTimeout(draftTimer);
    const all = readDrafts();
    if (!(key in all)) return;
    delete all[key];
    writeDrafts(all);
    renderPageDrafts();
}
const draftTime = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }); };
// 表單打開時：這筆有草稿就在上面提示，可以還原或丟掉
export function renderDraftBar() {
    const bar = document.getElementById('draftBar');
    if (!bar) return;
    const d = readDrafts()[draftKeyNow()];
    if (!d) { bar.style.display = 'none'; bar.innerHTML = ''; return; }
    bar.innerHTML = `<i class="fas fa-file-pen"></i> <span>這筆有上次沒存的草稿（${escHtml(draftTime(d.at))}）</span>
            <button type="button" class="btn btn-primary" onclick="restoreDraft()"><i class="fas fa-undo"></i> 還原草稿</button>
            <button type="button" class="btn" style="background:#f1f5f9;" onclick="discardDraft()">丟掉草稿</button>`;
    bar.style.display = 'flex';
}
window.restoreDraft = () => {
    const d = readDrafts()[draftKeyNow()];
    if (!d) return;
    (TABLE_CONFIGS[app.currentTable]?.fields || []).forEach(f => {
        if (!(f.id in d.values)) return;
        const el = document.getElementById('edit-' + f.id);
        if (!el || f.readOnly) return;
        const v = d.values[f.id];
        if (f.type === 'checkbox') el.querySelectorAll('input[type="checkbox"]').forEach(cb => { cb.checked = (Array.isArray(v) ? v : []).includes(cb.value); });
        else setFieldValue(el, v);
    });
    afterFormFilled();
    app.isDirty = true;
    document.getElementById('draftBar').style.display = 'none';
    showToast('已還原草稿，確認沒問題再按儲存');
};
window.discardDraft = () => {
    if (!confirm('確定丟掉這份草稿嗎？')) return;
    deleteDraft(draftKeyNow());
    document.getElementById('draftBar').style.display = 'none';
};
// 列表上方：這頁（儀表板＝全部）有沒存的草稿
export function renderPageDrafts() {
    const box = document.getElementById('pageDrafts');
    if (!box) return;
    const all = readDrafts();
    const isDash = app.currentTable === 'dashboard';
    const list = Object.entries(all).filter(([, d]) => isDash ? !!TABLE_CONFIGS[d.page] : d.page === app.currentTable)
        .sort((a, b) => String(b[1].at).localeCompare(String(a[1].at)));
    if (!list.length || !(isDash || TABLE_CONFIGS[app.currentTable])) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.innerHTML = `<b><i class="fas fa-file-pen"></i> 有 ${list.length} 份沒存的草稿</b>（存在這台電腦）<br>` + list.map(([k, d]) =>
        `<span>${isDash ? escHtml(d.title) + '：' : ''}${escHtml(d.label)}<span style="color:#a16207; font-size:12px;">（${escHtml(draftTime(d.at))}）</span>`
        + `<button type="button" class="btn btn-primary" onclick="openDraft('${escHtml(k)}')">打開</button>`
        + `<button type="button" class="btn" style="background:#fff;" onclick="dropDraft('${escHtml(k)}')">丟掉</button></span>`).join('<br>');
    box.style.display = 'block';
}
window.openDraft = async (key) => {
    const d = readDrafts()[key];
    if (!d) return renderPageDrafts();
    if (app.currentTable !== d.page) {
        const nav = document.querySelector(`.nav-item[data-page="${CSS.escape(d.page)}"]`);
        if (!nav) return;
        app.loadedTableName = null;
        nav.click();
        if (!await waitTableLoaded(d.page)) return;
    }
    if (d.id) {
        if (!app.allData.some(r => String(r.id) === String(d.id))) { alert('這筆資料已經不在了（可能被刪掉），草稿沒辦法對回去。'); return; }
        await window.openEditModal(d.id);
    } else await window.openAddModal();
    if (modalIsOpen()) window.restoreDraft();
};
window.dropDraft = (key) => {
    if (!confirm('確定丟掉這份草稿嗎？')) return;
    deleteDraft(key);
};
