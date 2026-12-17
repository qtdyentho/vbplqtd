# -*- coding: utf-8 -*-
"""
Build 100% Full-Text + Article-Level Search Index for QTDND Yen Tho Legal Portal.
Run whenever new documents are added to data/docs/ & data/toc.js.
"""
import os, re, json, html as html_mod, unicodedata

WEB_DIR = os.path.dirname(os.path.abspath(__file__))
TOC_PATH = os.path.join(WEB_DIR, "data", "toc.js")
DOCS_DIR = os.path.join(WEB_DIR, "data", "docs")
OUT_IDX = os.path.join(WEB_DIR, "data", "search-index.js")

def strip_accents(s):
    s = (s or "").replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()

def html_to_plain(h):
    # Insert newlines at block boundaries so article headings stay clearly separated
    h = re.sub(r"</(?:p|div|h[1-6]|li|tr|br|section|article)\s*>", "\n", h, flags=re.I)
    h = re.sub(r"<br\s*/?>", "\n", h, flags=re.I)
    h = re.sub(r"<style[^>]*>[\s\S]*?</style>", " ", h, flags=re.I)
    h = re.sub(r"<script[^>]*>[\s\S]*?</script>", " ", h, flags=re.I)
    h = re.sub(r"<[^>]+>", " ", h)
    h = html_mod.unescape(h)
    lines = [re.sub(r"[ \t\xa0]+", " ", ln).strip() for ln in h.splitlines()]
    lines = [ln for ln in lines if ln]
    return "\n".join(lines)

def extract_codes(title, doc_id, eff_meta):
    codes = set()
    # Extract patterns like 40/2026/TT-NHNN, 143/2026/VBHN-LQ-VPQH, 2161/VBHN-BTP, 88/2015/QH13
    for m in re.finditer(r"\b(\d{1,4}(?:/\d{4})?(?:/[A-ZĐƯƠĂÂÊÔa-z0-9\-]+)?)\b", title):
        c = m.group(1)
        if "/" in c:
            codes.add(strip_accents(c))
            # Also add short prefix like "40/2026" or "2161/vbhn"
            parts = c.split("/")
            if len(parts) >= 2:
                codes.add(strip_accents(f"{parts[0]}/{parts[1]}"))
                codes.add(parts[0])
    # Also add consolidated document codes so searching "NĐ 99/2022" finds VBHN 2161!
    if eff_meta and eff_meta.get("consolidated"):
        for item in eff_meta["consolidated"]:
            code_str = item.get("code", "")
            for m in re.finditer(r"\b(\d{1,4}/\d{4}(?:/[A-ZĐƯƠĂÂÊÔa-z0-9\-]+)?)\b", code_str):
                c = m.group(1)
                codes.add(strip_accents(c))
                parts = c.split("/")
                if len(parts) >= 2:
                    codes.add(strip_accents(f"{parts[0]}/{parts[1]}"))
    return sorted(codes)

def extract_articles(plain_text):
    """Extract [offset, label] for Điều X / Chương X / Phụ lục headings."""
    articles = []
    pos = 0
    seen_pos = set()
    for ln in plain_text.split("\n"):
        if len(ln) >= 6:
            # Match Điều 1. ..., Điều 12a. ..., Chương I ..., Phụ lục ...
            if re.match(r"^(?:Điều\s+\d+[a-z]?\.|Chương\s+[IVXLCDM]+|CHƯƠNG\s+[IVXLCDM]+|Phụ\s+lục\s+[IVXLCDM0-9]+|PHỤ\s+LỤC)", ln):
                label = ln[:130].strip()
                if pos not in seen_pos:
                    articles.append([pos, label])
                    seen_pos.add(pos)
        pos += len(ln) + 1
    return articles

def main():
    with open(TOC_PATH, "r", encoding="utf-8") as f:
        raw = f.read()
    m = re.match(r"^(\s*window\.[A-Za-z0-9_]+\s*=\s*)([\s\S]*?)(;?\s*)$", raw)
    assert m, "Cannot parse data/toc.js"
    ebook_data = json.loads(m.group(2))

    index_entries = []
    total_chars = 0
    total_articles = 0

    for doc_meta in ebook_data["docs"]:
        did = doc_meta["id"]
        doc_path = os.path.join(DOCS_DIR, f"{did}.js")
        assert os.path.exists(doc_path), f"Missing doc file: {doc_path}"
        with open(doc_path, "r", encoding="utf-8") as f:
            draw = f.read()
        dm = re.match(r"^window\.__EBOOK_RECEIVE_DOC\(([\s\S]*)\);?\s*$", draw)
        assert dm, f"Cannot parse {doc_path}"
        doc_obj = json.loads(dm.group(1))

        plain = html_to_plain(doc_obj.get("html", ""))
        # Special enrichment for PDF-embedded docs (keep searchable summary keywords)
        if did == "07-vbhn-nhnn-giao-nhan-bao-quan-van-chuyen-tien-mat":
            plain += "\nVăn bản hợp nhất số 07/VBHN-NHNN ngày 20/06/2025 quy định về giao nhận, bảo quản, vận chuyển tiền mặt, tài sản quý, giấy tờ có giá. Hợp nhất Thông tư 01/2014/TT-NHNN, Thông tư 12/2017/TT-NHNN, Thông tư 14/2019/TT-NHNN, Thông tư 19/2021/TT-NHNN, Thông tư 05/2025/TT-NHNN. Kho quỹ, kho tiền, kiểm đếm, đóng gói, niêm phong tiền mặt."
        elif "1266" in did:
            plain += "\nQuyết định số 1266/QĐ-NHNN ngày 11/06/2026 phê duyệt Đề án Cơ cấu lại tổng thể hệ thống quỹ tín dụng nhân dân và Ngân hàng Hợp tác xã Việt Nam giai đoạn 2026-2030, định hướng đến năm 2045."

        eff = doc_meta.get("effectiveMeta") or {}
        is_vbhn = bool(eff.get("consolidated")) or ("vbhn" in doc_meta["title"].lower() and "tóm tắt" not in doc_meta["title"].lower())
        is_summary = "tóm tắt" in doc_meta["title"].lower()
        is_upcoming = False
        eff_date = eff.get("effective", "")
        if eff_date and re.match(r"^\d{2}/\d{2}/202[7-9]$", eff_date):
            is_upcoming = True
        elif eff.get("status") and "sắp" in eff["status"].lower():
            is_upcoming = True

        articles = extract_articles(plain)
        codes = extract_codes(doc_meta["title"], did, eff)

        total_chars += len(plain)
        total_articles += len(articles)

        index_entries.append({
            "id": did,
            "title": doc_meta["title"],
            "group": doc_meta.get("group", ""),
            "codes": codes,
            "vbhn": is_vbhn,
            "summary": is_summary,
            "upcoming": is_upcoming,
            "eff": eff_date or eff.get("vbhnDate", ""),
            "articles": articles,
            "text": plain,
        })

    with open(OUT_IDX, "w", encoding="utf-8") as f:
        f.write("window.EBOOK_SEARCH_INDEX = " + json.dumps(index_entries, ensure_ascii=False) + ";\n")

    sz_mb = os.path.getsize(OUT_IDX) / (1024 * 1024)
    print(f"Built 100% full-text search index: {len(index_entries)} docs, {total_articles:,} articles/chapters, {total_chars:,} chars, file={sz_mb:.2f} MB")

if __name__ == "__main__":
    main()
