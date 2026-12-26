// ==========================================
// 後台上傳圖示到 GitHub
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { app, SITE, escHtml } from './admin-core.js'
import { showToast } from './admin-ui.js'
import { formValues, imgOk, shortPath } from './admin-form.js'

// ---------- 上傳圖示到 GitHub（圖會在 git 裡，約 1 分鐘後網站看得到）----------
const GH = { owner: 'bravow95104-tech', repo: 'mo_data', branch: 'main' };
const GH_TOKEN_KEY = 'modata_gh_token';
export const ghToken = () => localStorage.getItem(GH_TOKEN_KEY) || '';
function askGhToken() {
    const t = prompt('第一次上傳要先貼 GitHub 金鑰（只存在這台電腦的瀏覽器）。\n\n做法：GitHub 右上頭像 → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token\n・Repository access 選 Only select repositories → mo_data\n・Permissions → Contents 選 Read and write\n產生後把 github_pat_ 開頭那串貼在下面：', '');
    if (t && t.trim()) { localStorage.setItem(GH_TOKEN_KEY, t.trim()); return t.trim(); }
    return '';
}
window.clearGhToken = () => { localStorage.removeItem(GH_TOKEN_KEY); showToast('已清除這台電腦的 GitHub 金鑰'); };
const ghPath = (p) => p.split('/').map(encodeURIComponent).join('/');
async function ghApi(method, path, body) {
    const r = await fetch(`https://api.github.com/repos/${GH.owner}/${GH.repo}/contents/${ghPath(path)}${method === 'GET' ? `?ref=${GH.branch}` : ''}`, {
        method, headers: { Authorization: `Bearer ${ghToken()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 404 && method === 'GET') return null;
    const j = await r.json().catch(() => ({}));
    if (r.status === 401) { localStorage.removeItem(GH_TOKEN_KEY); throw new Error('GitHub 金鑰無效或過期，下次會請你重貼'); }
    if (!r.ok) throw new Error(j.message || ('GitHub 回應 ' + r.status));
    return j;
}
async function ghPutFile(path, base64, message) {
    const old = await ghApi('GET', path);
    return ghApi('PUT', path, { message, content: base64, branch: GH.branch, ...(old?.sha ? { sha: old.sha } : {}) });
}
export async function ghCopyFile(from, to) {
    const src = await ghApi('GET', from);
    if (!src?.content) throw new Error('GitHub 上找不到 ' + from);
    if (await ghApi('GET', to)) return;
    await ghApi('PUT', to, { message: `後台改名：複製圖示 ${from} → ${to}`, content: src.content.replace(/\n/g, ''), branch: GH.branch });
}
// 讀圖片檔 → 一律轉成 PNG（原尺寸）→ base64
function fileToPngBase64(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const im = new Image();
        im.onload = () => {
            const c = document.createElement('canvas');
            c.width = im.naturalWidth; c.height = im.naturalHeight;
            c.getContext('2d').drawImage(im, 0, 0);
            URL.revokeObjectURL(url);
            const dataUrl = c.toDataURL('image/png');
            resolve({ base64: dataUrl.split(',')[1], dataUrl, w: c.width, h: c.height });
        };
        im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('讀不到這個圖片檔')); };
        im.src = url;
    });
}
window.uploadIcon = (i) => {
    const config = TABLE_CONFIGS[app.currentTable];
    const entries = (config?.image?.(formValues()) || []).map(e => Array.isArray(e) ? e.filter(Boolean) : (e ? [e] : [])).filter(e => e.length);
    const entry = entries[i];
    if (!entry) { alert('先填好名稱，才知道圖要叫什麼名字。'); return; }
    const path = shortPath(entry[entry.length - 1]);
    if (!ghToken()) { if (askGhToken()) showToast('✅ 金鑰存好了，請再按一次「上傳圖示」選圖'); return; } // 跳過對話框後瀏覽器不讓直接開選檔，所以分兩次按
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*'; input.style.display = 'none';
    document.body.appendChild(input);
    input.onchange = () => { const file = input.files?.[0]; input.remove(); if (file) uploadIconFile(path, i, file); };
    input.click();
};
async function uploadIconFile(path, i, file) {
        try {
            const img = await fileToPngBase64(file);
            const exists = await ghApi('GET', path);
            if (exists && !confirm(`GitHub 上已經有 ${path}，要換成新的圖嗎？`)) return;
            const isIcon = !/(^|\/)(heroes|rune_combo|quest|random_quest|beautiful|sys|model_photos|map)\//.test(path);
            if (isIcon && (img.w !== 40 || img.h !== 40) && !confirm(`這張圖是 ${img.w}×${img.h}（其他圖示多半是 40×40），還是要上傳嗎？`)) return;
            showToast('⏫ 上傳中…');
            await ghPutFile(path, img.base64, `後台上傳圖示：${path}`);
            imgOk.delete(SITE + path);
            const fig = document.querySelectorAll('#imgPreview figure')[i];
            if (fig) { fig.className = ''; fig.innerHTML = `<img src="${img.dataUrl}" alt=""><figcaption>${escHtml(path)}（已上傳，網站約 1 分鐘後更新）</figcaption>`; }
            showToast('✅ 已上傳到 GitHub，約 1 分鐘後網站看得到');
        } catch (e) { alert('上傳失敗：' + e.message); }
}
