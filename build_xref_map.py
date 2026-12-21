import os, json, re, unicodedata

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TOC_PATH = os.path.join(BASE_DIR, "data", "toc.js")
DOCS_DIR = os.path.join(BASE_DIR, "data", "docs")
OUT_PATH = os.path.join(BASE_DIR, "data", "xref-map.js")

def strip_accents(s):
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = s.replace("đ", "d").replace("Đ", "D").lower()
    s = re.sub(r"\s+", " ", s).strip()
    return s

def extract_article_numbers(html_str):
    # Strip tags to lines to find Điều N. or Điều Na.
    txt = re.sub(r"</(p|h1|h2|h3|h4|div|tr|li)>", "\n", html_str, flags=re.I)
    txt = re.sub(r"<br\s*/?>", "\n", txt, flags=re.I)
    txt = re.sub(r"<[^>]+>", " ", txt)
    nums = []
    seen = set()
    for line in txt.splitlines():
        line = line.strip()
        m = re.match(r"^Điều\s+(\d+[a-zA-Z]?)(?:\.|\s|:|$)", line)
        if m:
            num = m.group(1).lower()
            if num not in seen:
                seen.add(num)
                nums.append(num)
    return nums

with open(TOC_PATH, "r", encoding="utf-8") as f:
    toc_data = json.loads(f.read().split("window.EBOOK_DATA =", 1)[1].strip().rstrip(";"))

docs_meta = {}
aliases = {}

def add_alias(key, doc_id, overwrite=False):
    k = strip_accents(key)
    k = re.sub(r"[.,;:()]+$", "", k).strip()
    if len(k) < 3:
        return
    if overwrite or k not in aliases:
        aliases[k] = doc_id

# First pass: collect article sets for every non-summary, non-intro doc
for d in toc_data.get("docs", []):
    did = d["id"]
    if did == "intro" or "tom-tat" in did or d.get("effectiveMeta", {}).get("status") == "Bản tóm tắt":
        continue
    p = os.path.join(DOCS_DIR, f"{did}.js")
    if not os.path.exists(p):
        continue
    with open(p, "r", encoding="utf-8") as f:
        obj = json.loads(f.read().split("window.__EBOOK_RECEIVE_DOC(", 1)[1].rsplit(");", 1)[0])
    arts = extract_article_numbers(obj.get("html", ""))
    if not arts:
        continue
    title = d["title"]
    # Short code/name for display
    short_title = title.split("–")[0].strip() if "–" in title else title
    docs_meta[did] = {
        "title": title,
        "short": short_title,
        "articles": arts,
    }

    # Extract document code patterns like 143/2026/VBHN-LQ-VPQH, 29/2024/TT-NHNN, 181/2025/NĐ-CP
    for m in re.finditer(r"\b(\d+/\d{4}/[A-Za-zĐđ\-]+|\d+/VBHN-[A-Za-zĐđ\-]+|\d+/QĐ-[A-Za-zĐđ\-]+)\b", title):
        code = m.group(1)
        add_alias(code, did)
        # Also number/year prefix e.g. 181/2025
        num_yr = "/".join(code.split("/")[:2])
        add_alias(num_yr, did)

    # Extract law/decree name after "–"
    if "–" in title:
        name_part = title.split("–", 1)[1].strip()
        name_clean = re.sub(r"\s*\([^)]*\)\s*", " ", name_part).strip()
        add_alias(name_clean, did)
        # Remove leading "Quy định chi tiết..." if any, keep core "Luật ..."
        m_law = re.search(r"((?:Bộ luật|Luật)\s+[^,(]+)", name_clean, re.I)
        if m_law:
            law_name = m_law.group(1).strip()
            # Only map direct law docs (not hướng dẫn/sửa đổi) as primary law alias
            if not re.search(r"(hướng dẫn|sửa đổi|bổ sung|quy định chi tiết|xử phạt)", title, re.I):
                add_alias(law_name, did, overwrite=True)

# Explicit high-priority canonical aliases & consolidated (VBHN) mappings
CANONICAL_OVERRIDES = {
    "luat cac to chuc tin dung": "143-2026-vbhn-lq-vpqh-luat-cac-to-chuc-tin-dung",
    "luat to chuc tin dung": "143-2026-vbhn-lq-vpqh-luat-cac-to-chuc-tin-dung",
    "luat cac tctd": "143-2026-vbhn-lq-vpqh-luat-cac-to-chuc-tin-dung",
    "32/2024/qh15": "143-2026-vbhn-lq-vpqh-luat-cac-to-chuc-tin-dung",
    "luat hop tac xa": "101-vbhn-vpqh-luat-hop-tac-xa",
    "17/2023/qh15": "101-vbhn-vpqh-luat-hop-tac-xa",
    "bo luat lao dong": "18-vbhn-vpqh-bo-luat-lao-dong",
    "45/2019/qh14": "18-vbhn-vpqh-bo-luat-lao-dong",
    "luat bao hiem xa hoi": "41-2024-qh15-luat-bao-hiem-xa-hoi",
    "41/2024/qh15": "41-2024-qh15-luat-bao-hiem-xa-hoi",
    "luat bao hiem tien gui": "111-2025-qh15-luat-bao-hiem-tien-gui",
    "luat phong, chong rua tien": "14-2022-qh15-luat-phong-chong-rua-tien",
    "luat phong chong rua tien": "14-2022-qh15-luat-phong-chong-rua-tien",
    "luat dat dai": "31-2024-qh15-luat-dat-dai",
    "luat cong chung": "46-2024-qh15-luat-cong-chung",
    "luat thue gia tri gia tang": "48-2024-qh15-luat-thue-gtgt",
    "luat thue gtgt": "48-2024-qh15-luat-thue-gtgt",
    "luat quan ly thue": "108-2025-qh15-luat-quan-ly-thue",
    "luat thue thu nhap ca nhan": "109-2025-qh15-luat-thue-thu-nhap-ca-nhan",
    "luat giao dich dien tu": "20-2023-qh15-luat-giao-dich-dien-tu",
    "luat du lieu": "60-2024-qh15-luat-du-lieu",
    "luat bao ve du lieu ca nhan": "91-2025-qh15-luat-bao-ve-du-lieu-ca-nhan",
    "luat an ninh mang": "116-2025-qh15-luat-an-ninh-mang",
    "luat cac cong cu chuyen nhuong": "49-2005-qh11-luat-cac-cong-cu-chuyen-nhuong",
    "luat ngan hang nha nuoc": "46-2010-qh12-luat-ngan-hang-nha-nuoc-viet-nam",
    "luat ngan hang nha nuoc viet nam": "46-2010-qh12-luat-ngan-hang-nha-nuoc-viet-nam",
    "29/2024/tt-nhnn": "14-2026-vbhn-hop-nhat-thong-tu-so-29-2024-08-2025-63-2025-quy-dinh-ve-qt",
    "01/2025/tt-nhnn": "64-vbhn-nhnn-cap-giay-phep-qtdnd",
    "53/2025/tt-nhnn": "65-vbhn-quy-dinh-mang-luoi-hoat-dong-tctd-la-htx",
    "27/2024/tt-nhnn": "58-2026-vbhn-hop-nhat-thong-tu-so-27-2024-28-2025-10-2026",
    "39/2016/tt-nhnn": "86-vbhn-quy-dinh-ve-hoat-dong-cho-vay-cua-tctd-doi-voi-khach-hang",
    "15/2024/tt-nhnn": "75-vbhn-nhnn-cung-ung-dich-vu-thanh-toan-khong-dung-tien-mat",
    "18/2025/tt-nhnn": "116-2026-vbhn-he-thong-thong-tin-giam-sat",
    "15/2023/tt-nhnn": "104-2026-quy-dinh-ve-cic",
    "99/2020/nd-cp": "2161-vbhn-btp-dang-ky-bien-phap-bao-dam",
    "113/2024/nd-cp": "113-2024-nd-cp-huong-dan-luat-hop-tac-xa",
    "440/2026/nd-cp": "440-2026-nd-cp-huong-dan-luat-hop-tac-xa",
    "181/2025/nd-cp": "181-2025-nd-cp-huong-dan-luat-thue-gtgt",
    "50/2024/tt-nhnn": "50-2024-tt-nhnn-quy-dinh-an-toan-bao-mat-viec-cung-cap-dich-vu-truc-tuye",
}
for k, v in CANONICAL_OVERRIDES.items():
    if v in docs_meta:
        aliases[k] = v

payload = {
    "docs": docs_meta,
    "aliases": aliases,
}
with open(OUT_PATH, "w", encoding="utf-8") as f:
    f.write("window.EBOOK_XREF_MAP = " + json.dumps(payload, ensure_ascii=False) + ";\n")

print(f"Generated {OUT_PATH}: {len(docs_meta)} docs, {len(aliases)} aliases, size={os.path.getsize(OUT_PATH)/1024:.1f} KB")
