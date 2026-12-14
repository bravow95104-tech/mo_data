// home-utils.js — 首頁與更新日誌頁共用的小工具

// 自定義語法：^&文字&^ → 變色文字
export function parseCustomSyntax(text) {
  if (!text) return "";
  return String(text).trim().replace(/\^&([^\^&]+)&\^/g, (match, p1) => `<span class="colored-text">${p1}</span>`);
}

// 去掉自定義語法，給 title 屬性等純文字場合用
export function stripCustomSyntax(text) {
  return text ? String(text).replace(/\^&|&\^/g, "") : "";
}

export function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// 只允許 http(s) 連結，避免 javascript: 之類的網址
export function safeUrl(url) {
  return /^https?:\/\//i.test(url || "") ? url : "";
}
