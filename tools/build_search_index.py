"""
build_search_index.py — 把「寫死在頁面裡」的表格內容做成全站搜尋用的索引。

用法（在專案根目錄執行）：
    python tools/build_search_index.py

產生 js/static-search.json，全站搜尋會連它一起搜。
頁面表格有改動時，重新跑一次再 commit 即可；頁面本身完全不用動。

規則：
- 每個表格格子的文字各收一筆（同一頁同一區塊同名只收一次）。
- 純數字、數量這類格子（例如「5個」「1020」「+15%」）不收。
- 太長的說明文字不當名稱，改成那一列第一格的搜尋關鍵字。
- 遊戲系統只收資料庫裡已啟用的那幾篇，內容用後台的「文章內容」，空白的才讀 sys/備援/ 的舊檔，連結開到 systems.html?sys=檔名。
"""

import json
import re
import sys
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "js" / "static-search.json"

# 這些頁面不收：純數字表，或是會跟資料庫搜尋重複
SKIP = {
    "other/exp.html",          # 經驗表，全是數字
    "other/char_growth.html",  # 試算工具的說明表
    "sys/systems.html",        # 遊戲系統外框，內容在各篇
    "other/awakening_exp.html",    # 數字表
    "other/ultimate_ability.html", # 數字表
    "hero/awakening.html",     # 資料庫頁面，表格是載入中的佔位
    "quest/quest.html",
    "quest/random_quest.html",
}

MAX_NAME = 16   # 超過這個長度、或是完整句子的格子，只當關鍵字
MAX_KEYS = 120  # 每筆關鍵字最多幾個字


def norm_space(s):
    return re.sub(r"\s+", " ", s).strip()


# 去掉數字、單位、符號後不到 2 個字，就當成數值格子
NUMERIC_JUNK = re.compile(r"[\d\s.,，、%％+\-－~～/:：xX×*()（）\[\]個次級點秒倍分鐘小時天張件隻份枚顆組格層階轉萬億]+")


def is_numeric(text):
    return len(NUMERIC_JUNK.sub("", text)) < 2


class TableParser(HTMLParser):
    """依序找出每個表格的每一列，以及它上方最近的標題。"""

    HEADINGS = {"h1", "h2", "h3", "h4"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.section = ""
        self.rows = []          # (section, [cell 文字...])
        self._heading = None    # 正在讀的標題文字
        self._title_depth = 0   # 正在讀 .card-title
        self._in_thead = False
        self._row = None
        self._cell = None
        self._cell_is_th = False
        self._skip = 0          # script/style 裡的文字不要

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = a.get("class") or ""
        if tag in ("script", "style"):
            self._skip += 1
        elif tag in self.HEADINGS:
            self._heading = ""
        elif tag == "span" and "card-title" in cls.split():
            self._heading = ""
            self._title_depth = 1
        elif tag == "span" and self._title_depth:
            self._title_depth += 1
        elif tag == "thead":
            self._in_thead = True
        elif tag == "tr":
            self._row = []
        elif tag in ("td", "th") and self._row is not None:
            self._cell = ""
            self._cell_is_th = tag == "th"
        elif tag == "br" and self._cell is not None:
            self._cell += " "
        elif tag == "img" and self._cell is not None and a.get("alt"):
            self._cell += " "

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self._skip = max(0, self._skip - 1)
        elif tag in self.HEADINGS and self._heading is not None:
            self._finish_heading()
        elif tag == "span" and self._title_depth:
            self._title_depth -= 1
            if not self._title_depth:
                self._finish_heading()
        elif tag == "thead":
            self._in_thead = False
        elif tag in ("td", "th") and self._cell is not None:
            # 表頭（thead 或整列 th）不收，只收內容格
            if not (self._in_thead or self._cell_is_th):
                self._row.append(norm_space(self._cell))
            self._cell = None
        elif tag == "tr" and self._row is not None:
            if any(self._row):
                self.rows.append((self.section, self._row))
            self._row = None

    def handle_data(self, data):
        if self._skip:
            return
        if self._cell is not None:
            self._cell += data
        elif self._heading is not None:
            self._heading += data

    def _finish_heading(self):
        text = norm_space(self._heading or "").rstrip("：:")
        if text:
            self.section = text
        self._heading = None


def page_title(html):
    m = re.search(r"<title>(.*?)</title>", html, re.S)
    t = norm_space(m.group(1)) if m else ""
    return re.sub(r"\s*[|｜]\s*(MoData|天外 Online 天外資料網)\s*$", "", t)


def active_systems():
    """資料庫裡已啟用的遊戲系統：{檔名: (標題, 文章內容)}"""
    cfg = (ROOT / "js" / "supabase-config.js").read_text(encoding="utf-8")
    url = re.search(r"SUPABASE_URL\s*=\s*[\"']([^\"']+)", cfg).group(1)
    key = re.search(r"SUPABASE_KEY\s*=\s*[\"']([^\"']+)", cfg).group(1)
    req = urllib.request.Request(
        f"{url}/rest/v1/game_systems?select=title,file_name,content&is_active=eq.true",
        headers={"apikey": key, "Authorization": f"Bearer {key}"},
    )
    with urllib.request.urlopen(req, timeout=30) as res:
        rows = json.load(res)
    return {r["file_name"]: (r["title"], r.get("content") or "") for r in rows if r.get("file_name")}


def entries_for(rel, html, title, link):
    parser = TableParser()
    parser.feed(html)
    seen = set()
    out = []
    for section, cells in parser.rows:
        names, long_parts = [], []
        for c in cells:
            if not c or "載入" in c:
                continue
            if len(c) > MAX_NAME or "。" in c:
                long_parts.append(c)
                continue
            # 「結晶粉末、結晶碎片」這種清單拆開，一個名稱一筆
            for part in re.split(r"[、，,]", c):
                part = part.strip()
                if part and not is_numeric(part):
                    names.append(part)
        long_text = " ".join(long_parts)
        for i, name in enumerate(names):
            key = (section, name)
            if key in seen:
                continue
            seen.add(key)
            item = {"t": name, "p": title, "u": link(name)}
            if section and section != title:
                item["s"] = section
            # 長說明掛在這一列的第一個名稱上，搜說明裡的字也找得到
            if i == 0 and long_text:
                item["k"] = long_text[:MAX_KEYS]
            out.append(item)
    return out


def main():
    systems = active_systems()
    entries = []
    report = []
    for path in sorted(ROOT.rglob("*.html")):
        rel = path.relative_to(ROOT).as_posix()
        if rel in SKIP or rel.startswith("sys/") or rel.split("/")[0] not in {"card", "equipment", "hero", "map", "other", "production", "quest", "skills", "sys"}:
            continue
        html = path.read_text(encoding="utf-8")
        if "<td" not in html:
            continue
        title = page_title(html)
        base = f"/mo_data/{rel}?hl="
        if not title:
            continue
        found = entries_for(rel, html, title, lambda name: base + urllib.request.quote(name))
        if found:
            entries.extend(found)
            report.append(f"{len(found):5d}  {title}  ({rel})")

    # 遊戲系統：後台的文章內容優先，空白的才讀 sys/備援/ 的舊檔
    for file, (title, content) in sorted(systems.items()):
        html = content.strip()
        if not html:
            old = ROOT / "sys" / "備援" / file
            html = old.read_text(encoding="utf-8") if old.exists() else ""
        if "<td" not in html:
            continue
        rel = f"sys/{file}"
        base = f"/mo_data/sys/systems.html?sys={urllib.request.quote(file)}&hl="
        found = entries_for(rel, html, title, lambda name: base + urllib.request.quote(name))
        if found:
            entries.extend(found)
            report.append(f"{len(found):5d}  {title}  (遊戲系統 {file})")

    OUT.write_text(json.dumps(entries, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("\n".join(report))
    print(f"共 {len(entries)} 筆，寫入 {OUT.relative_to(ROOT).as_posix()}（{OUT.stat().st_size // 1024} KB）")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
