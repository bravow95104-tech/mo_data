// js/model-photos.js － 「實穿外觀」分頁共用（防具／武器／飾品）
//
// 照片放進 pic/model_photos/ 就會自動出現，不用改程式：
//   先問伺服器哪些照片檔存在，只列出真的有照片的職業；整件都沒有照片時不顯示「實穿外觀」分頁。

const DIR = '/mo_data/pic/model_photos/';
const enc = (v) => encodeURIComponent(String(v || '').trim());
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const photoUrl = {
  equipment: (setKey, job, gender, side) => `${DIR}equipment/${enc(setKey)}_${enc(job)}_${enc(gender)}_${enc(side)}.png`,
  weapon: (item) => `${DIR}weapons/${enc(item)}_${enc('實穿')}.png`,
  accessory: (item, index) => `${DIR}accessories/${enc(item)}_${enc('實穿')}_${index}.png`,
};

// 照片檔在不在（同一頁問過就記住；連線失敗不記，下次再問）
const known = new Map();
export function photoExists(url) {
  if (!known.has(url)) {
    known.set(url, fetch(url, { method: 'HEAD' }).then((r) => r.ok).catch(() => { known.delete(url); return false; }));
  }
  return known.get(url);
}

const card = (url, caption, alt) => `
  <figure class="equipment-photo-card">
    ${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}
    <img src="${url}" alt="${esc(alt)}">
  </figure>`;

/**
 * 把「實穿外觀」分頁填好；沒有照片就把分頁拿掉。
 * @param {Element} shell  .equipment-detail-shell
 * @param {Element} tab    「實穿外觀」分頁鈕
 * @param {Element} panel  「實穿外觀」內容
 * @param {(panel: Element) => Promise<boolean>} fill  填內容，回傳有沒有照片
 */
export async function setupPhotoTab(shell, tab, panel, fill) {
  tab.classList.add('is-checking'); // 確認有照片前先佔位、不顯示
  const has = await fill(panel);
  if (has) {
    tab.classList.remove('is-checking');
  } else {
    // 只剩「基本資訊」一個分頁，就不用分頁列了
    shell.classList.add('is-single');
    panel.remove();
  }
}

// 一張或多張照片（武器、飾品）；photos: [{ url, caption }]
export async function fillPhotoList(panel, photos, itemName) {
  const ok = await Promise.all(photos.map((p) => photoExists(p.url)));
  const list = photos.filter((_, i) => ok[i]);
  if (!list.length) return false;
  panel.innerHTML = `<div class="equipment-photo-list">${list.map((p, i) =>
    card(p.url, p.caption || (list.length > 1 ? `照片 ${i + 1}` : ''), `${itemName} 角色實穿`)).join('')}</div>`;
  return true;
}

// 記住上次看的職業、性別，換看別件防具時直接停在同一個職業
const PICK_KEY = 'mo_photo_pick';
function readPick() {
  try { return JSON.parse(localStorage.getItem(PICK_KEY)) || {}; } catch (e) { return {}; }
}
function savePick(pick) {
  try { localStorage.setItem(PICK_KEY, JSON.stringify(pick)); } catch (e) { /* 無痕模式等情況 */ }
}

const GENDERS = ['男', '女'];
const genderText = (g) => ({ male: '男', female: '女' }[String(g || '').trim().toLowerCase()] || String(g || '').trim());

// 防具：職業、性別分開選；rows 是 equipment_model_photos 裡這一套的資料（已排序）
export async function fillEquipmentPhotos(panel, rows, itemName) {
  const all = rows.map((r) => {
    const job = String(r.job || '').trim();
    const gender = genderText(r.gender);
    return { job, gender, front: photoUrl.equipment(r.set_key, job, gender, '正'), back: photoUrl.equipment(r.set_key, job, gender, '反') };
  });
  await Promise.all(all.map(async (p) => {
    [p.hasFront, p.hasBack] = await Promise.all([photoExists(p.front), photoExists(p.back)]);
  }));
  const photos = all.filter((p) => p.hasFront || p.hasBack);
  if (!photos.length) return false;

  const jobs = [...new Set(photos.map((p) => p.job))];
  const find = (job, gender) => photos.find((p) => p.job === job && p.gender === gender);
  const missing = photos.length < all.length;

  panel.innerHTML = `
    <div class="equipment-photo-picker">
      <div class="equipment-photo-jobs" role="group" aria-label="職業">
        ${jobs.map((j) => `<button type="button" class="equipment-photo-option" data-job="${esc(j)}">${esc(j)}</button>`).join('')}
      </div>
      <div class="equipment-photo-genders" role="group" aria-label="性別">
        ${GENDERS.map((g) => `<button type="button" data-gender="${g}">${g}</button>`).join('')}
      </div>
    </div>
    <div class="equipment-photo-list"></div>
    ${missing ? '<p class="equipment-photo-note">只列出已經有照片的職業</p>' : ''}`;

  const box = panel.querySelector('.equipment-photo-list');
  let cur;
  const show = (p) => {
    cur = p;
    panel.querySelectorAll('[data-job]').forEach((b) => {
      const on = b.dataset.job === p.job;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    panel.querySelectorAll('[data-gender]').forEach((b) => {
      const on = b.dataset.gender === p.gender;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      b.disabled = !find(p.job, b.dataset.gender);
      b.title = b.disabled ? '還沒有照片' : '';
    });
    const alt = `${itemName} ${p.job}・${p.gender} 實穿`;
    box.innerHTML = (p.hasFront ? card(p.front, '正面', alt + '正面') : '') + (p.hasBack ? card(p.back, '反面', alt + '反面') : '');
  };

  // 換職業時盡量維持原本的性別，沒有才換另一個
  const byJob = (job, gender) => find(job, gender) || photos.find((p) => p.job === job);
  panel.querySelector('.equipment-photo-picker').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const wanted = b.dataset.gender || readPick().gender || cur.gender;
    const next = b.dataset.job ? byJob(b.dataset.job, wanted) : find(cur.job, b.dataset.gender);
    if (!next) return;
    show(next);
    savePick({ job: next.job, gender: wanted });
  });

  const last = readPick();
  show(byJob(last.job, last.gender) || photos.find((p) => p.gender === last.gender) || photos[0]);
  return true;
}
