// home-utils.js — 首頁與更新日誌頁共用的小工具

import { renderMarkup } from "/mo_data/js/markup.js";
import { stripMarkup } from "/mo_data/js/markup-text.js";

// 特殊標記：^&文字&^ → 變色文字；也可以寫 ^&七寶琉璃塔|系統&^ 之類的連結（見 markup.js）
export function parseCustomSyntax(text) {
  if (!text) return "";
  return renderMarkup(String(text).trim(), { defaultKind: "色" });
}

// 去掉特殊標記，給 title 屬性等純文字場合用
export function stripCustomSyntax(text) {
  return text ? stripMarkup(text) : "";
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
