// ==========================================
// 後台地圖工具：點選座標、畫分區
// ==========================================
import { TABLE_CONFIGS } from './admin-config.js'
import { supabase, app, SITE, escHtml } from './admin-core.js'
import { refCache, loadRefs, validateRefs } from './admin-suggest.js'
import { updateImagePreview, updateDerivedDrop } from './admin-form.js'

// 地圖點選座標：admin-config.js 有 coordPicker 的頁面，表單最下面可以直接在地圖圖片上點出 x、y
export function coordPickerHtml() {
    return `
            <div class="form-section">
                <div class="form-section-title"><i class="fas fa-crosshairs"></i> 在地圖上點選座標</div>
                <p class="field-hint" style="margin:0 0 8px;">有地圖名稱就會自動顯示地圖（沒出現可按「顯示地圖」），點一下就自動填入 X、Y（可以再點別處修改）。紅點＝目前座標，灰點＝這張地圖已有的其他資料。</p>
                <button type="button" class="btn" style="background:#e0f2fe; color:#0369a1;" onclick="openCoordPicker()"><i class="fas fa-map"></i> 顯示地圖</button>
                <div id="coord-picker-box"></div>
            </div>`;
}

window.openCoordPicker = async () => {
    const cp = TABLE_CONFIGS[app.currentTable] && TABLE_CONFIGS[app.currentTable].coordPicker;
    const box = document.getElementById('coord-picker-box');
    if (!cp || !box) return;
    const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const mapName = (document.getElementById('edit-' + cp.mapField)?.value || '').trim();
    if (!mapName) { box.innerHTML = '<p class="field-hint" style="color:#dc2626;">請先填上面的地圖名稱。</p>'; return; }
    box.innerHTML = '<p class="field-hint">地圖載入中…</p>';
    const { data: mapRow } = await supabase.from('detailed_map').select('mapid, game_max_x, game_max_y').eq('mapid', mapName).maybeSingle();
    if (!mapRow) { box.innerHTML = `<p class="field-hint" style="color:#dc2626;">找不到「${esc(mapName)}」這張地圖，名稱要和「地圖資訊」裡的地圖名稱一模一樣。</p>`; return; }

    box.innerHTML = `<div class="coord-picker-map"><img alt="${esc(mapName)}"></div><p class="field-hint" id="coord-picker-now"></p>`;
    const wrap = box.querySelector('.coord-picker-map');
    const img = wrap.querySelector('img');
    const xEl = document.getElementById('edit-x');
    const yEl = document.getElementById('edit-y');
    const editingId = document.getElementById('current-record-id')?.value;
    img.onerror = () => { box.innerHTML = `<p class="field-hint" style="color:#dc2626;">這張地圖沒有圖片（pic/map/${esc(mapName)}.jpg）。</p>`; };
    img.onload = () => {
        const maxX = Number(mapRow.game_max_x) > 1 ? Number(mapRow.game_max_x) : img.naturalWidth;
        const maxY = Number(mapRow.game_max_y) > 1 ? Number(mapRow.game_max_y) : img.naturalHeight;
        const place = (dot, x, y) => { dot.style.left = (x / maxX * 100) + '%'; dot.style.top = (y / maxY * 100) + '%'; };
        // 同一張地圖已有的其他資料（灰點）
        app.allData.filter(d => String(d[cp.mapField] ?? '').trim() === mapName && String(d.id) !== String(editingId) && d.x != null && d.y != null)
            .forEach(d => {
                const dot = document.createElement('span');
                dot.className = 'coord-dot';
                dot.title = d.npc_name || d.to_map || d.resource_name || '';
                place(dot, Number(d.x), Number(d.y));
                wrap.appendChild(dot);
            });
        const cur = document.createElement('span');
        cur.className = 'coord-dot current';
        const now = document.getElementById('coord-picker-now');
        const show = () => {
            const hasXY = xEl && yEl && xEl.value !== '' && yEl.value !== '';
            cur.style.display = hasXY ? 'block' : 'none';
            if (hasXY) place(cur, Number(xEl.value), Number(yEl.value));
            now.textContent = hasXY ? `目前座標：${xEl.value}, ${yEl.value}（地圖範圍 ${maxX} × ${maxY}）` : `還沒有座標，點地圖選一個位置（地圖範圍 ${maxX} × ${maxY}）`;
        };
        wrap.appendChild(cur);
        show();
        wrap.onclick = (e) => {
            const r = img.getBoundingClientRect();
            const x = Math.round(Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1) * maxX);
            const y = Math.round(Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1) * maxY);
            if (!xEl || !yEl) return;
            xEl.value = x; yEl.value = y;
            xEl.dispatchEvent(new Event('input', { bubbles: true }));
            show();
        };
    };
    img.src = `/mo_data/pic/map/${mapName}.jpg`;
};

// ---------- 2. 在地圖上畫分區 ----------
export function polygonPickerHtml() {
    return `
            <div class="form-section">
                <div class="form-section-title"><i class="fas fa-draw-polygon"></i> 在地圖上畫分區</div>
                <p class="field-hint" style="margin:0 0 8px;">有地圖名稱就會自動顯示地圖（沒出現可按「顯示地圖」）。在地圖上一點一點點出分區的邊，會自動連成一圈、自動填進上面的點位。<b>拖曳紅點</b>可以微調，在紅點上<b>按右鍵</b>可以刪掉那一點。灰色＝這張地圖的其他分區。畫好按儲存。</p>
                <button type="button" class="btn" style="background:#e0f2fe; color:#0369a1;" onclick="openPolygonPicker()"><i class="fas fa-map"></i> 顯示地圖</button>
                <button type="button" class="btn" style="background:#f1f5f9;" onclick="polyUndo()"><i class="fas fa-undo"></i> 復原上一點</button>
                <button type="button" class="btn" style="background:#fee2e2; color:#b91c1c;" onclick="polyClear()"><i class="fas fa-eraser"></i> 清除重畫</button>
                <div id="poly-picker-box"></div>
            </div>`;
}
let poly = null;
// 單一多邊形 [[x,y],...] 才能在地圖上編輯；格式錯或多個多邊形回傳 null
function parsePts(text) {
    try {
        const v = JSON.parse(String(text || '').trim() || '[]');
        if (!Array.isArray(v)) return null;
        if (v.some(p => !Array.isArray(p) || p.length < 2 || p.slice(0, 2).some(n => typeof n !== 'number'))) return null;
        return v.map(p => [p[0], p[1]]);
    } catch { return null; }
}
export function polysOf(p) {
    if (typeof p === 'string') { try { p = JSON.parse(p); } catch { return []; } }
    if (!Array.isArray(p) || !p.length) return [];
    if (Array.isArray(p[0]) && Array.isArray(p[0][0])) return p.filter(Array.isArray);
    return [p];
}
function writePts(pts) {
    poly.ta.value = JSON.stringify(pts.map(([x, y]) => [Math.round(x), Math.round(y)]));
    app.isDirty = true;
    drawPoly();
}
function drawPoly() {
    if (!poly) return;
    const { W, H, svg } = poly;
    const pts = parsePts(poly.ta.value);
    // 點和線的大小用「螢幕上的像素」換算，小地圖也好點
    const k = W / (svg.getBoundingClientRect().width || W);
    const r = 6 * k, sw = 1.5 * k;
    let html = '';
    poly.others.forEach(d => {
        polysOf(d.points).forEach(pg => {
            const ok = pg.filter(q => Array.isArray(q) && q.length >= 2);
            if (ok.length < 2) return;
            html += `<polygon class="poly-other" stroke-width="${sw}" points="${ok.map(q => q[0] + ',' + q[1]).join(' ')}"/>`;
            const cx = ok.reduce((s, q) => s + q[0], 0) / ok.length, cy = ok.reduce((s, q) => s + q[1], 0) / ok.length;
            html += `<text class="poly-label" x="${cx}" y="${cy}" font-size="${13 * k}" stroke-width="${3 * k}">${escHtml(d.zone_name || '')}</text>`;
        });
    });
    const now = document.getElementById('poly-now');
    if (pts === null) {
        if (now) now.textContent = '⚠ 上面的點位格式不對（或是多個多邊形），地圖上先不畫。改好文字，或按「清除重畫」重新點。';
    } else {
        if (pts.length >= 2) html += `<polygon class="poly-cur" stroke-width="${sw * 1.5}" points="${pts.map(q => q[0] + ',' + q[1]).join(' ')}"/>`;
        pts.forEach((q, i) => { html += `<circle class="poly-pt" data-i="${i}" cx="${q[0]}" cy="${q[1]}" r="${r}" stroke-width="${sw}"/>`; });
        if (now) now.textContent = `目前 ${pts.length} 個點${pts.length && pts.length < 3 ? '（至少要 3 個點才是一塊區域）' : ''}（地圖範圍 ${W} × ${H}）`;
    }
    svg.innerHTML = html;
}
window.openPolygonPicker = async () => {
    const config = TABLE_CONFIGS[app.currentTable];
    const pp = config && config.polygonPicker;
    const box = document.getElementById('poly-picker-box');
    if (!pp || !box) return;
    const mapName = (document.getElementById('edit-' + pp.mapField)?.value || '').trim();
    if (!mapName) { box.innerHTML = '<p class="field-hint" style="color:#dc2626;">請先填上面的地圖名稱。</p>'; return; }
    box.innerHTML = '<p class="field-hint">地圖載入中…</p>';
    try { await loadRefs(); } catch (e) { box.innerHTML = `<p class="field-hint" style="color:#dc2626;">地圖清單載入失敗：${escHtml(e.message)}</p>`; return; }
    const info = refCache.mapInfo.get(mapName);
    if (!info) { box.innerHTML = `<p class="field-hint" style="color:#dc2626;">找不到「${escHtml(mapName)}」這張地圖，名稱要和「地圖資訊」裡的地圖名稱一模一樣。</p>`; return; }
    box.innerHTML = `<div class="coord-picker-map poly-map"><img alt="${escHtml(mapName)}"><svg xmlns="http://www.w3.org/2000/svg"></svg></div><p class="field-hint" id="poly-now"></p>`;
    const img = box.querySelector('img');
    const svg = box.querySelector('svg');
    img.onerror = () => { box.innerHTML = `<p class="field-hint" style="color:#dc2626;">這張地圖沒有圖片（pic/map/${escHtml(mapName)}.jpg）。</p>`; };
    img.onload = () => {
        if (img.naturalWidth < 450) img.style.width = (img.naturalWidth * 2) + 'px'; // 小地圖放大兩倍比較好點
        const W = Number(info.game_max_x) > 1 ? Number(info.game_max_x) : img.naturalWidth;
        const H = Number(info.game_max_y) > 1 ? Number(info.game_max_y) : img.naturalHeight;
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.setAttribute('preserveAspectRatio', 'none');
        const ta = document.getElementById('edit-' + pp.pointsField);
        const editingId = document.getElementById('current-record-id')?.value;
        const others = app.allData.filter(d => String(d[pp.mapField] ?? '').trim() === mapName && String(d.id) !== String(editingId));
        poly = { W, H, svg, ta, others, drag: -1, dragged: false };
        ta.oninput = () => drawPoly();
        const toXY = (e) => {
            const rc = svg.getBoundingClientRect();
            return [Math.min(Math.max((e.clientX - rc.left) / rc.width, 0), 1) * W, Math.min(Math.max((e.clientY - rc.top) / rc.height, 0), 1) * H];
        };
        svg.onpointerdown = (e) => {
            const c = e.target.closest('.poly-pt');
            if (!c || e.button !== 0) return;
            poly.drag = Number(c.dataset.i); poly.dragged = false;
            svg.setPointerCapture(e.pointerId);
            e.preventDefault();
        };
        svg.onpointermove = (e) => {
            if (poly.drag < 0) return;
            const pts = parsePts(ta.value); if (!pts) return;
            pts[poly.drag] = toXY(e); poly.dragged = true;
            writePts(pts);
        };
        svg.onpointerup = () => { if (poly.drag >= 0) { poly.drag = -1; poly.skipClick = true; } };
        svg.onclick = (e) => {
            if (poly.skipClick) { poly.skipClick = false; return; }
            const pts = parsePts(ta.value);
            if (!pts) { drawPoly(); return; }
            pts.push(toXY(e));
            writePts(pts);
        };
        svg.oncontextmenu = (e) => {
            const c = e.target.closest('.poly-pt');
            if (!c) return;
            e.preventDefault();
            const pts = parsePts(ta.value); if (!pts) return;
            pts.splice(Number(c.dataset.i), 1);
            writePts(pts);
        };
        drawPoly();
    };
    img.src = `${SITE}pic/map/${encodeURIComponent(mapName)}.jpg`;
};
window.polyUndo = () => {
    const pp = TABLE_CONFIGS[app.currentTable]?.polygonPicker; if (!pp) return;
    const ta = document.getElementById('edit-' + pp.pointsField);
    const pts = parsePts(ta.value); if (!pts || !pts.length) return;
    pts.pop();
    ta.value = JSON.stringify(pts); app.isDirty = true;
    drawPoly();
};
window.polyClear = () => {
    const pp = TABLE_CONFIGS[app.currentTable]?.polygonPicker; if (!pp) return;
    const ta = document.getElementById('edit-' + pp.pointsField);
    if (ta.value.trim() && ta.value.trim() !== '[]' && !confirm('確定清掉這個分區的所有點，重新畫嗎？（還沒按儲存前都可以按取消放棄）')) return;
    ta.value = '[]'; app.isDirty = true;
    drawPoly();
};
// 有填地圖名稱就自動打開「點座標／畫分區」的地圖（按鈕留著當重新載入）
export function autoOpenPickers(changedId) {
    const cfg = TABLE_CONFIGS[app.currentTable] || {};
    const cp = cfg.coordPicker, pp = cfg.polygonPicker;
    const has = (f) => (document.getElementById('edit-' + f)?.value || '').trim();
    if (cp && (!changedId || changedId === 'edit-' + cp.mapField) && has(cp.mapField)) openCoordPicker();
    if (pp && (!changedId || changedId === 'edit-' + pp.mapField) && has(pp.mapField)) openPolygonPicker();
}
document.addEventListener('input', (e) => {
    if (e.target.closest && e.target.closest('#editForm')) { validateRefs(); updateImagePreview(); if (e.target.id === 'edit-card_id' || e.target.id === 'edit-drop') updateDerivedDrop(); }
});
document.addEventListener('change', (e) => {
    if (e.target.closest && e.target.closest('#editForm')) { validateRefs(); updateImagePreview(); if (e.target.id) autoOpenPickers(e.target.id); }
});
