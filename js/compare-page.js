import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';
import { getCompareList, setCompareList, getCompareLabel, encodeShare, MAX_ITEMS } from './compare-service.js';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const result = document.getElementById('compareResult'); const summary = document.getElementById('compareSummary');
function parseUrlList() { const raw = new URLSearchParams(location.search).get('compare'); if (!raw) return null; return raw.split(',').map(value => { const decoded = decodeURIComponent(value); const separator = decoded.indexOf(':'); return separator > 0 ? { type: decoded.slice(0, separator), name: decoded.slice(separator + 1) } : null; }).filter(item => item?.type && item.name).slice(0, MAX_ITEMS); }
function imagePath(item) { const folder = item.type === 'weapons' ? 'weapons' : item.type === 'accessories' ? 'accessories' : 'equipment'; return `/mo_data/pic/${folder}/${encodeURIComponent(item.item)}.png`; }
function safe(value) { return String(value ?? '-').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char])); }
async function loadItems(list) { const groups = await Promise.all(['weapons','equipment','accessories'].map(async type => { const names = list.filter(item => item.type === type).map(item => item.name); if (!names.length) return []; const { data, error } = await supabase.from(type).select('*').in('item', names); if (error) throw error; return (data || []).map(item => ({ ...item, type })); })); return list.map(selected => groups.flat().find(item => item.type === selected.type && String(item.item) === selected.name) || { type:selected.type, item:selected.name }); }
function render(items) {
  summary.textContent = items.length ? `已選 ${items.length}/${MAX_ITEMS} 件，數值與完整說明並排呈現` : '尚未選擇裝備';
  if (!items.length) { result.innerHTML = '<div class="compare-empty">請從武器、防具或飾品列表加入至少一件裝備。</div>'; return; }
  const rows = [['類別', item => getCompareLabel(item.type)],['等級', item => item.lv],['攻擊／防禦', item => item.property1],['命中／閃避', item => item.property2],['耐用度', item => item.durability],['說明', item => String(item.illustrate || '').replace(/\^&|&\^/g, '')],['詳細效果', item => item.gain],['製作材料', item => Array.from({length:11},(_,i)=>item[`material${i+1}`]).filter(Boolean).join('\n')]];
  result.innerHTML = `<div class="compare-table-wrap"><table class="compare-table"><thead><tr><th>比較項目</th>${items.map(item => `<th><div class="compare-item-head"><img src="${imagePath(item)}" alt=""><div><span class="compare-item-type">${safe(getCompareLabel(item.type))}</span><strong>${safe(item.item)}</strong></div><button class="compare-remove" type="button" data-remove="${safe(item.type)}:${safe(item.item)}" aria-label="移除 ${safe(item.item)}">×</button></div></th>`).join('')}</tr></thead><tbody>${rows.map(([label,getter]) => `<tr><th>${label}</th>${items.map(item => `<td class="compare-value">${safe(getter(item) || '-')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  result.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', () => { const [type,...name] = button.dataset.remove.split(':'); setCompareList(getCompareList().filter(item => !(item.type === type && item.name === name.join(':')))); renderPage(); }));
}
async function renderPage() { try { render(await loadItems(getCompareList())); } catch (error) { console.error(error); summary.textContent = '資料載入失敗'; result.innerHTML = '<div class="compare-empty">目前無法載入比較資料，請稍後再試。</div>'; } }
const fromUrl = parseUrlList(); if (fromUrl) setCompareList(fromUrl);
document.getElementById('clearCompare').addEventListener('click', () => { setCompareList([]); renderPage(); });
document.getElementById('copyCompareUrl').addEventListener('click', async () => { const url = `${location.origin}${location.pathname}?compare=${encodeShare(getCompareList())}`; try { await navigator.clipboard.writeText(url); document.getElementById('copyCompareUrl').textContent = '已複製網址'; } catch { window.prompt('請複製比較網址', url); } });
renderPage();
