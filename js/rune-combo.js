import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const IMAGE_BASE_PATH = '/mo_data/pic/rune_combo/';
const SHOWN_ROWS = 5; // 先顯示幾筆，其他的按「顯示全部」
const VALUE_COLS = [['phys', '物強'], ['magic', '法強'], ['def', '防禦'], ['dodge', '閃避'], ['hp', 'HP']]; // [欄位, 手機版短名]
let activeReferences = [];
let activeReferenceIndex = 0;

const escapeHtml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;');

function renderReferences(references) {
  document.querySelectorAll('[data-combo-key]').forEach((card) => {
    const comboKey = card.dataset.comboKey;
    const section = card.querySelector('.player-reference-section');
    if (!section) return;

    const emptyState = section.querySelector('.player-reference-empty');
    const comboReferences = references.filter(item => item.combo_key === comboKey);

    if (comboReferences.length === 0) {
      if (emptyState) emptyState.hidden = false;
      return;
    }

    if (emptyState) emptyState.hidden = true;

    const title = section.querySelector('.player-reference-title');
    title.querySelector('small')?.remove();
    title.insertAdjacentHTML('beforeend', `<small>${comboReferences.length} 筆・點一列看截圖</small>`);

    const list = document.createElement('div');
    list.className = 'player-reference-list';
    list.innerHTML = `
      <table class="player-reference-table">
        <thead><tr><th>英雄</th><th>類型</th><th>物理強度</th><th>法術強度</th><th>防禦</th><th>閃避</th><th>HP</th><th>提供者</th><th>截圖</th></tr></thead>
        <tbody>${comboReferences.map(referenceRow).join('')}</tbody>
      </table>
      ${comboReferences.length > SHOWN_ROWS ? `<button type="button" class="player-reference-more">顯示全部 ${comboReferences.length} 筆</button>` : ''}`;

    section.querySelector('.player-reference-list')?.remove();
    section.appendChild(list);

    list.addEventListener('click', (event) => {
      if (event.target.closest('.player-reference-more')) {
        list.querySelectorAll('tr[hidden]').forEach((row) => { row.hidden = false; });
        event.target.closest('.player-reference-more').remove();
        return;
      }
      const row = event.target.closest('tr[data-reference-index]');
      if (row) openLightbox(comboReferences, Number(row.dataset.referenceIndex));
    });
  });
}

// 使用條件「曹操91+滿頂專+運滿」：第一個 + 前面是英雄，後面用小字
function referenceRow(item, index) {
  const [hero, ...conditions] = String(item.condition_text || '').split('+').map((v) => v.trim());
  const detail = [conditions.join('+'), item.note].filter(Boolean).join('｜');
  const values = VALUE_COLS.map(([key, label]) => `<td data-label="${label}">${escapeHtml(item[key] || '-')}</td>`).join('');
  return `
    <tr data-reference-index="${index}"${index >= SHOWN_ROWS ? ' hidden' : ''}>
      <td class="player-reference-hero">${escapeHtml(hero || '-')}${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</td>
      <td>${escapeHtml(item.image_title || '-')}</td>
      ${values}
      <td class="player-reference-provider" data-label="提供">${escapeHtml(item.provider_name || '-')}</td>
      <td><button type="button" class="player-reference-trigger">看截圖</button></td>
    </tr>`;
}

function getImageUrl(item) {
  return item.image_url || `${IMAGE_BASE_PATH}${encodeURIComponent(item.image_name || '')}`;
}

function updateLightbox() {
  const overlay = document.getElementById('rune-reference-overlay');
  const image = document.getElementById('rune-reference-modal-image');
  const caption = document.getElementById('rune-reference-modal-caption');
  const counter = document.getElementById('rune-reference-modal-counter');
  if (!overlay || !image || !caption || !counter || !activeReferences.length) return;

  const item = activeReferences[activeReferenceIndex];
  const title = item.image_title || item.image_name || '玩家數值參考';
  const meta = [item.provider_name, item.condition_text]
    .filter(Boolean)
    .map(escapeHtml)
    .join('｜');

  image.src = getImageUrl(item);
  image.alt = title;
  caption.innerHTML = `<strong>${escapeHtml(title)}</strong>${meta ? `<span>${meta}</span>` : ''}`;
  counter.textContent = `${activeReferenceIndex + 1} / ${activeReferences.length}`;
}

function openLightbox(references, index) {
  activeReferences = references;
  activeReferenceIndex = index;
  updateLightbox();

  const overlay = document.getElementById('rune-reference-overlay');
  if (!overlay) return;
  overlay.classList.add('is-open');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}

function closeLightbox() {
  const overlay = document.getElementById('rune-reference-overlay');
  if (!overlay) return;
  overlay.classList.remove('is-open');
  overlay.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

function moveLightbox(step) {
  if (!activeReferences.length) return;
  activeReferenceIndex = (activeReferenceIndex + step + activeReferences.length) % activeReferences.length;
  updateLightbox();
}

function initLightbox() {
  const overlay = document.getElementById('rune-reference-overlay');
  if (!overlay) return;

  overlay.querySelector('.rune-reference-close')?.addEventListener('click', closeLightbox);
  overlay.querySelector('.rune-reference-nav.prev')?.addEventListener('click', () => moveLightbox(-1));
  overlay.querySelector('.rune-reference-nav.next')?.addEventListener('click', () => moveLightbox(1));
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeLightbox();
  });
  document.addEventListener('keydown', (event) => {
    if (!overlay.classList.contains('is-open')) return;
    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'ArrowLeft') moveLightbox(-1);
    if (event.key === 'ArrowRight') moveLightbox(1);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  initLightbox();

  const { data, error } = await supabase
    .from('rune_combo_references')
    .select('*')
    .eq('status', 'approved')
    .order('sort_id', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    console.error('❌ 玩家數值參考載入失敗：', error);
    return;
  }

  renderReferences(data || []);
});
