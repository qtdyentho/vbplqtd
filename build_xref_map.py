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

# First pass: collect article sets and direct titles/codes
vbhn_preambles = []
for d in toc_data.get("docs", []):
    did = d["id"]
    if did == "intro" or "tom-tat" in did or d.get("effectiveMeta", {}).get("status") == "Bản tóm tắt":
        continue
    p = os.path.join(DOCS_DIR, f"{did}.js")
    if not os.path.exists(p):
        continue
    with open(p, "r", encoding="utf-8") as f:
        obj = json.loads(f.read().split("window.__EBOOK_RECEIVE_DOC(", 1)[1].rsplit(");", 1)[0])
    html_str = obj.get("html", "")
    arts = extract_article_numbers(html_str)
    if not arts:
        continue
    title = d["title"]
    short_title = title.split("–")[0].strip() if "–" in title else title
    docs_meta[did] = {
        "title": title,
        "short": short_title,
        "articles": arts,
    }

    for m in re.finditer(r"\b(\d+/\d{4}/[A-Za-z0-9Đđ\-]+|\d+/VBHN-[A-Za-z0-9Đđ\-]+|\d+/QĐ-[A-Za-z0-9Đđ\-]+)\b", title):
        code = m.group(1)
        add_alias(code, did)
        num_yr = "/".join(code.split("/")[:2])
        add_alias(num_yr, did)

    if "–" in title:
        name_part = title.split("–", 1)[1].strip()
        name_clean = re.sub(r"\s*\([^)]*\)\s*", " ", name_part).strip()
        add_alias(name_clean, did)
        m_law = re.search(r"((?:Bộ luật|Luật)\s+[^(–;]+)", name_clean, re.I)
        if m_law:
            law_name = m_law.group(1).strip()
            if not re.search(r"(hướng dẫn|sửa đổi|bổ sung|quy định chi tiết|xử phạt)", title, re.I):
                add_alias(law_name, did, overwrite=True)

    if "vbhn" in did.lower():
        head_txt = re.sub(r"<[^>]+>", " ", html_str[:20000])
        head_txt = re.sub(r"\s+", " ", head_txt)
        vbhn_preambles.append((did, head_txt))

# Second pass: split VBHN preamble codes into BASE (article numbers match the VBHN)
# and AMENDING documents (article numbers do NOT match the VBHN).
CODE_RE = re.compile(r"\b(\d+/\d{4}/(?:QH\d+|NĐ-CP|TT-NHNN|TT-BTC|TT-BTP|QĐ-NHNN|TTLT-[A-ZĐ\-]+))\b")
AMEND_MARKER_RE = re.compile(r"(?:được\s+)?sửa\s+đổi,?\s*bổ\s+sung\s+bởi|được\s+sửa\s+đổi", re.I)
base_codes = {}      # code_norm -> vbhn doc id
amender_codes = set()
for did, head_txt in vbhn_preambles:
    head_txt = head_txt.replace("&nbsp;", " ")
    m_stop = re.search(r"(?:Chương\s+I\b|Điều\s+1\.|Căn\s+cứ)", head_txt)
    preamble = head_txt[:m_stop.start()] if m_stop else head_txt[:2500]
    m_am = AMEND_MARKER_RE.search(preamble)
    before = preamble[:m_am.start()] if m_am else preamble
    after = preamble[m_am.start():] if m_am else ""
    found_base = CODE_RE.findall(before)
    if found_base:
        base_codes[strip_accents(found_base[0])] = did
    for c in CODE_RE.findall(after):
        cn = strip_accents(c)
        if cn not in base_codes:
            amender_codes.add(cn)
# Known amending documents whose VBHN preamble is not machine-detectable
amender_codes |= {"08/2025/tt-nhnn", "28/2025/tt-nhnn", "10/2026/tt-nhnn", "63/2025/tt-nhnn", "15/2026/tt-nhnn", "58/2026/tt-nhnn"}
# A code that is the base of some VBHN is never treated as an amender
amender_codes -= set(base_codes.keys())

# Standalone docs (non-VBHN) that ARE amending documents themselves keep their own alias
standalone_code_owner = {}
for did, meta in docs_meta.items():
    if "vbhn" in did.lower():
        continue
    for c in CODE_RE.findall(meta["title"]):
        standalone_code_owner[strip_accents(c)] = did
    meta["amending"] = bool(re.search(r"–\s*(?:Sửa đổi|Thay thế)", meta["title"], re.I))

for cn, did in base_codes.items():
    aliases[cn] = did
    aliases["/".join(cn.split("/")[:2])] = did

blocked_codes = []
for cn in sorted(amender_codes):
    owner = standalone_code_owner.get(cn)
    if owner:
        aliases[cn] = owner
        continue
    blocked_codes.append(cn)
    # remove any alias (full code or number/year) that wrongly points to a VBHN
    for k in (cn, "/".join(cn.split("/")[:2])):
        if k in aliases and "vbhn" in aliases[k].lower():
            del aliases[k]

CANONICAL_OVERRIDES = {
    "479/2004/qd-nhnn": "19-vbhn-nhnn-he-thong-tai-khoan-ke-toan-tctd",
    "29/2026/tt-nhnn": "86-vbhn-quy-dinh-ve-hoat-dong-cho-vay-cua-tctd-doi-voi-khach-hang",
    "10/2026/tt-nhnn": "58-2026-vbhn-hop-nhat-thong-tu-so-27-2024-28-2025-10-2026",
    "28/2025/tt-nhnn": "58-2026-vbhn-hop-nhat-thong-tu-so-27-2024-28-2025-10-2026",
    "thong tu so 29": "14-2026-vbhn-hop-nhat-thong-tu-so-29-2024-08-2025-63-2025-quy-dinh-ve-qt",
    "thong tu 29": "14-2026-vbhn-hop-nhat-thong-tu-so-29-2024-08-2025-63-2025-quy-dinh-ve-qt",
    "thong tu so 27": "58-2026-vbhn-hop-nhat-thong-tu-so-27-2024-28-2025-10-2026",
    "thong tu 27": "58-2026-vbhn-hop-nhat-thong-tu-so-27-2024-28-2025-10-2026",
    "luat thue thu nhap doanh nghiep": "113-vbhn-vpqh-luat-thue-thu-nhap-doanh-nghiep",
    "luat thue tndn": "113-vbhn-vpqh-luat-thue-thu-nhap-doanh-nghiep",
    "luat cac to chuc tin dung": "143-2026-vbhn-lq-vpqh-luat-cac-to-chuc-tin-dung",
    "luat to chuc tin dung": "143-2026-vbhn-lq-vpqh-luat-cac-to-chuc-tin-dung",
    "luat cac tctd": "143-2026-vbhn-lq-vpqh-luat-cac-to-chuc-tin-dung",
    "32/2024/qh15": "143-2026-vbhn-lq-vpqh-luat-cac-to-chuc-tin-dung",
    "96/2025/qh15": "143-2026-vbhn-lq-vpqh-luat-cac-to-chuc-tin-dung",
    "luat hop tac xa": "101-vbhn-vpqh-luat-hop-tac-xa",
    "17/2023/qh15": "101-vbhn-vpqh-luat-hop-tac-xa",
    "bo luat lao dong": "18-vbhn-vpqh-bo-luat-lao-dong",
    "45/2019/qh14": "18-vbhn-vpqh-bo-luat-lao-dong",
    "luat bao hiem xa hoi": "41-2024-qh15-luat-bao-hiem-xa-hoi",
    "41/2024/qh15": "41-2024-qh15-luat-bao-hiem-xa-hoi",
    "luat bao hiem tien gui": "111-2025-qh15-luat-bao-hiem-tien-gui",
    "111/2025/qh15": "111-2025-qh15-luat-bao-hiem-tien-gui",
    "luat phong, chong rua tien": "159-2026-vbhn-lq-vpqh-luat-phong-chong-rua-tien",
    "14/2022/qh15": "159-2026-vbhn-lq-vpqh-luat-phong-chong-rua-tien",
    "luat phong chong rua tien": "159-2026-vbhn-lq-vpqh-luat-phong-chong-rua-tien",
    "27/2025/tt-nhnn": "124-2026-vbhn-tt-nhnn-huong-dan-luat-pcrt",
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
    "08/2025/tt-nhnn": "14-2026-vbhn-hop-nhat-thong-tu-so-29-2024-08-2025-63-2025-quy-dinh-ve-qt",
    "01/2025/tt-nhnn": "64-vbhn-nhnn-cap-giay-phep-qtdnd",
    "53/2025/tt-nhnn": "65-vbhn-quy-dinh-mang-luoi-hoat-dong-tctd-la-htx",
    "27/2024/tt-nhnn": "58-2026-vbhn-hop-nhat-thong-tu-so-27-2024-28-2025-10-2026",
    "39/2016/tt-nhnn": "86-vbhn-quy-dinh-ve-hoat-dong-cho-vay-cua-tctd-doi-voi-khach-hang",
    "06/2023/tt-nhnn": "86-vbhn-quy-dinh-ve-hoat-dong-cho-vay-cua-tctd-doi-voi-khach-hang",
    "12/2024/tt-nhnn": "86-vbhn-quy-dinh-ve-hoat-dong-cho-vay-cua-tctd-doi-voi-khach-hang",
    "15/2024/tt-nhnn": "75-vbhn-nhnn-cung-ung-dich-vu-thanh-toan-khong-dung-tien-mat",
    "18/2025/tt-nhnn": "116-2026-vbhn-he-thong-thong-tin-giam-sat",
    "55/2026/tt-nhnn": "116-2026-vbhn-he-thong-thong-tin-giam-sat",
    "15/2023/tt-nhnn": "104-2026-quy-dinh-ve-cic",
    "99/2020/nd-cp": "2161-vbhn-btp-dang-ky-bien-phap-bao-dam",
    "18/2026/nd-cp": "2161-vbhn-btp-dang-ky-bien-phap-bao-dam",
    "113/2024/nd-cp": "113-2024-nd-cp-huong-dan-luat-hop-tac-xa",
    "440/2026/nd-cp": "440-2026-nd-cp-huong-dan-luat-hop-tac-xa",
    "181/2025/nd-cp": "181-2025-nd-cp-huong-dan-luat-thue-gtgt",
    "123/2020/nd-cp": "18-vbhn-btc-hoa-don-chung-tu",
    "70/2025/nd-cp": "18-vbhn-btc-hoa-don-chung-tu",
    "50/2024/tt-nhnn": "50-2024-tt-nhnn-quy-dinh-an-toan-bao-mat-viec-cung-cap-dich-vu-truc-tuye",
    "10/2014/tt-nhnn": "19-vbhn-nhnn-he-thong-tai-khoan-ke-toan-tctd",
    "22/2017/tt-nhnn": "19-vbhn-nhnn-he-thong-tai-khoan-ke-toan-tctd",
    "27/2021/tt-nhnn": "19-vbhn-nhnn-he-thong-tai-khoan-ke-toan-tctd",
    "05/2025/tt-nhnn": "07-vbhn-nhnn-giao-nhan-bao-quan-van-chuyen-tien-mat",
    "24/2026/tt-nhnn": "82-vbhn-phan-loai-tai-san-co-tctd-la-htx",
    "427/2026/nd-cp": "120-2026-vbhn-nd-nhnn-phong-chong-rua-tien",
    "432/2026/nd-cp": "121-2026-vbhn-nd-nhnn-phat-hanh-tien-bao-quan-van-chuyen",
}
for k, v in CANONICAL_OVERRIDES.items():
    if k in blocked_codes or ("/" in k and k in amender_codes and "vbhn" in v):
        continue
    if v in docs_meta:
        aliases[k] = v


# Third pass: for amending docs, detect the single document they amend (from the title),
# so bare references like "Sửa đổi khoản 3 Điều 29" link to the amended document.
for did, meta in docs_meta.items():
    if not meta.get("amending"):
        continue
    title = meta["title"]
    if "–" not in title:
        continue
    head, tail = title.split("–", 1)
    own = set(re.findall(r"\d+/\d{4}", head))
    cands = [c for c in re.findall(r"\d+/\d{4}", tail) if c not in own]
    # Only when exactly one amended document is named (avoid "sửa đổi 4 luật")
    uniq = list(dict.fromkeys(cands))
    if len(uniq) != 1:
        continue
    tgt = aliases.get(uniq[0])
    if not tgt:
        for k, v in aliases.items():
            if k.startswith(uniq[0] + "/"):
                tgt = v
                break
    if tgt and tgt != did and tgt in docs_meta:
        meta["amends"] = tgt


AMENDS_OVERRIDES = {
    "53-2026-qh16-sua-doi-luat-bhxh": "41-2024-qh15-luat-bao-hiem-xa-hoi",
    "141-2026-nd-cp-sua-doi-nd-320-2025-thue-tndn": "320-2025-nd-cp-huong-dan-luat-thue-tndn",
    "436-2026-nd-cp-sua-doi-nd-52-2024-thanh-toan-khong-dung-tien-mat": "52-2024-nd-cp-thanh-toan-khong-dung-tien-mat",
}
for src_id, tgt_id in AMENDS_OVERRIDES.items():
    if src_id in docs_meta and tgt_id in docs_meta:
        docs_meta[src_id]["amends"] = tgt_id

payload = {
    "docs": docs_meta,
    "aliases": aliases,
    "blocked": blocked_codes,
}
with open(OUT_PATH, "w", encoding="utf-8") as f:
    f.write("window.EBOOK_XREF_MAP = " + json.dumps(payload, ensure_ascii=False) + ";\n")

print(f"Generated {OUT_PATH}: {len(docs_meta)} docs, {len(aliases)} aliases, {len(blocked_codes)} blocked amenders, size={os.path.getsize(OUT_PATH)/1024:.1f} KB")
print("BASE:", sorted(base_codes.keys()))
print("BLOCKED:", blocked_codes)
