(function () {
  "use strict";

  const DATA = window.EBOOK_DATA || { title: "Cổng Tra cứu Văn bản Pháp luật – QTDND Yên Thọ", totalDocs: 0, toc: [], docs: [] };
  const ASSET_VERSION = "20261229b";
  const STORAGE_KEY_BM = "qtdyt_ebook_bookmarks_v2";
  const STORAGE_KEY_RECENT = "qtdyt_ebook_recent_v2";
  const STORAGE_KEY_PREFS = "qtdyt_ebook_prefs_v2";
  // Dán URL Web App của Google Apps Script (tài khoản qtdyentho) vào đây sau khi Deploy:
  const CONTRIB_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbyrw_ROdyKuYT3CGj2l1Hb4WpZ5_BzQxBt9kgS0B_fcp2tcbIi9LhxtQC2JT1BwUdciaw/exec";

  const docCache = new Map();
  let currentDocId = null;
  let pendingHighlightQuery = "";
  let pendingArticleLabel = "";
  let searchNormCache = null;
  let findMatches = [];
  let findIndex = -1;

  // Search view filter state
  let lastSearchResults = [];
  let lastSearchQuery = "";
  let activeFilterType = "all"; // all | vbhn | upcoming | summary
  let activeFilterGroup = "all";
  let qjSelectedIndex = -1;
  let qjItems = [];

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const elSidebar = $("sidebar");
  const elBackdrop = $("sidebarBackdrop");
  const elOutlineSidebar = $("outlineSidebar");
  const elTocTree = $("tocTree");
  const elTocFilter = $("tocFilterInput");
  const elMainArea = $("mainArea");
  const elReaderView = $("readerView");
  const elSearchView = $("searchView");
  const elUpdatesView = $("updatesView");
  const elBtnOpenUpdates = $("btnOpenUpdates");
  let activeUpdatesFilter = "all";
  let updatesFilterQuery = "";
  const elGlobalSearch = $("globalSearchInput");
  const elClearSearch = $("btnClearSearch");
  const elQuickJump = $("quickJumpBox");
  const elSearchSummary = $("searchSummary");
  const elSearchHint = $("searchHint");
  const elSearchTypePills = $("searchTypePills");
  const elSearchGroupPills = $("searchGroupPills");
  const elSearchResults = $("searchResultsList");
  const elDocPaper = $("docPaper");
  const elDocToolbar = $("docToolbar");
  const elDocBreadcrumb = $("docBreadcrumb");
  const elDocGroupBadge = $("docGroupBadge");
  const elDocEffBadge = $("docEffBadge");
  const elDocTitle = $("docTitle");
  const elEffectiveGuideBox = $("effectiveGuideBox");
  const elDocContent = $("docContent");
  const elOutlineList = $("outlineList");
  const elBookmarkBtn = $("btnBookmark");
  const elBookmarkList = $("bookmarkList");
  const elRecentList = $("recentList");
  const elSavedCount = $("savedCount");
  const elPrevDoc = $("btnPrevDoc");
  const elNextDoc = $("btnNextDoc");
  const elPrevDocName = $("prevDocName");
  const elNextDocName = $("nextDocName");
  const elFindBar = $("findBar");
  const elFindInput = $("findInput");
  const elFindCount = $("findCount");
  const elBackToTop = $("btnBackToTop");

  // Receive callback for per-doc JS modules (100% offline via file://)
  const docWaiters = new Map();
  window.__EBOOK_RECEIVE_DOC = function (payload) {
    if (!payload || !payload.id) return;
    docCache.set(payload.id, payload);
    const waiters = docWaiters.get(payload.id);
    if (waiters) {
      waiters.forEach((resolve) => resolve(payload));
      docWaiters.delete(payload.id);
    }
  };

  function loadDocModule(docId) {
    if (docCache.has(docId)) return Promise.resolve(docCache.get(docId));
    return new Promise((resolve, reject) => {
      if (!docWaiters.has(docId)) docWaiters.set(docId, []);
      docWaiters.get(docId).push(resolve);
      const script = document.createElement("script");
      script.src = "data/docs/" + encodeURIComponent(docId) + ".js?v=" + ASSET_VERSION;
      script.async = true;
      script.onerror = () => {
        docWaiters.delete(docId);
        reject(new Error("Không tải được tệp văn bản: " + docId));
      };
      document.head.appendChild(script);
    });
  }

  function stripAccents(str) {
    return (str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase();
  }

  function escapeHtml(s) {
    return (s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseVnDate(str) {
    const m = (str || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!m) return null;
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  }

  function isUpcomingDate(str, statusStr) {
    if (statusStr && /sắp/i.test(statusStr)) return true;
    const d = parseVnDate(str);
    if (!d) return false;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return d > today;
  }

  // Preferences
  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY_PREFS) || "{}"); } catch { return {}; }
  }
  function savePrefs(p) {
    try { localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(p)); } catch {}
  }

  const prefs = loadPrefs();
  let fontSize = prefs.fontSize || 16;
  let theme = prefs.theme || "dark";

  function applyPrefs() {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.style.setProperty("--doc-font-size", fontSize + "px");
    document.querySelectorAll(".theme-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeVal === theme);
    });
    savePrefs({ fontSize, theme });
  }

  // Bookmarks & Recent
  function getBookmarks() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY_BM) || "[]"); } catch { return []; }
  }
  function setBookmarks(arr) {
    try { localStorage.setItem(STORAGE_KEY_BM, JSON.stringify(arr)); } catch {}
  }
  function getRecents() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY_RECENT) || "[]"); } catch { return []; }
  }
  function pushRecent(docId) {
    if (docId === "intro") return;
    let arr = getRecents().filter((id) => id !== docId);
    arr.unshift(docId);
    arr = arr.slice(0, 12);
    try { localStorage.setItem(STORAGE_KEY_RECENT, JSON.stringify(arr)); } catch {}
    renderSavedLists();
  }

  function getDocMeta(docId) {
    return DATA.docs.find((d) => d.id === docId);
  }

  function renderSavedLists() {
    const bms = getBookmarks();
    const recents = getRecents();
    elSavedCount.textContent = String(bms.length);

    elBookmarkList.innerHTML = bms.length
      ? bms.map((id) => {
          const m = getDocMeta(id);
          return m ? `<button class="toc-item ${id === currentDocId ? "active" : ""}" data-doc-id="${id}">${escapeHtml(m.title)}</button>` : "";
        }).join("")
      : `<div class="saved-empty">Chưa đánh dấu văn bản nào. Bấm nút "Đánh dấu" khi đọc để ghim lại.</div>`;

    elRecentList.innerHTML = recents.length
      ? recents.map((id) => {
          const m = getDocMeta(id);
          return m ? `<button class="toc-item ${id === currentDocId ? "active" : ""}" data-doc-id="${id}">${escapeHtml(m.title)}</button>` : "";
        }).join("")
      : `<div class="saved-empty">Chưa có lịch sử tra cứu gần đây.</div>`;

    updateBookmarkBtn();
  }

  function updateBookmarkBtn() {
    const isBm = currentDocId && getBookmarks().includes(currentDocId);
    elBookmarkBtn.classList.toggle("bookmarked", Boolean(isBm));
    elBookmarkBtn.querySelector("span").textContent = isBm ? "Đã đánh dấu" : "Đánh dấu";
  }

  // ==================== TOC TREE ====================
  function countDocsInNode(node) {
    if (node.type === "doc") return 1;
    if (node.type === "group") return (node.children || []).reduce((acc, c) => acc + countDocsInNode(c), 0);
    return 0;
  }

  function buildTocHtml(nodes, filterNorm, depth) {
    let html = "";
    for (const node of nodes) {
      if (node.type === "group") {
        const inner = buildTocHtml(node.children || [], filterNorm, depth + 1);
        const groupMatch = filterNorm && stripAccents(node.title).includes(filterNorm);
        if (filterNorm && !inner && !groupMatch) continue;
        const openClass = filterNorm ? "open" : "";
        const cnt = countDocsInNode(node);
        html += `
          <div class="toc-group ${openClass}" data-group-title="${escapeHtml(node.title)}">
            <div class="toc-group-header">
              <svg class="toc-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 6 15 12 9 18"/></svg>
              <span>${escapeHtml(node.title)}</span>
              <span class="toc-group-count">${cnt}</span>
            </div>
            <div class="toc-children">${inner}</div>
          </div>`;
      } else if (node.type === "doc") {
        if (filterNorm && !stripAccents(node.title).includes(filterNorm) && !stripAccents(node.group).includes(filterNorm)) {
          continue;
        }
        const active = node.id === currentDocId ? "active" : "";
        const extraCls = node.id === "intro" ? "intro-item" : "";
        html += `<button class="toc-item ${extraCls} ${active}" data-doc-id="${node.id}" title="${escapeHtml(node.title)}">${escapeHtml(node.title)}</button>`;
      }
    }
    return html;
  }

  function renderToc(filterText) {
    const norm = stripAccents((filterText || "").trim());
    elTocTree.innerHTML = buildTocHtml(DATA.toc, norm, 0) || `<div class="saved-empty" style="padding:12px">Không tìm thấy văn bản khớp bộ lọc.</div>`;
  }

  // ==================== IN-PAGE OUTLINE ====================
  function isStandaloneBoldBlock(el) {
    const text = (el.textContent || "").replace(/\s+/g, " ").trim();
    if (!text || text.length < 5 || text.length > 160) return false;
    const bolds = el.querySelectorAll("b, strong");
    if (!bolds.length) return false;
    let boldLen = 0;
    bolds.forEach((b) => { boldLen += (b.textContent || "").replace(/\s+/g, " ").trim().length; });
    return boldLen / text.length >= 0.72;
  }

  let outlineAnchors = [];
  let activeOutlineAnchor = null;
  let scrollSpyRaf = null;

  function setActiveOutlineItem(anchor, autoScroll) {
    if (!anchor || anchor === activeOutlineAnchor) return;
    activeOutlineAnchor = anchor;
    let activeBtn = null;
    for (const item of outlineAnchors) {
      const isMatch = item.anchor === anchor;
      item.btn.classList.toggle("active", isMatch);
      if (isMatch) activeBtn = item.btn;
    }
    if (activeBtn && autoScroll) {
      const listRect = elOutlineList.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      if (btnRect.top < listRect.top + 8 || btnRect.bottom > listRect.bottom - 8) {
        activeBtn.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }

  function updateOutlineScrollSpy() {
    if (!outlineAnchors.length || elReaderView.classList.contains("hidden") || currentDocId === "intro") return;
    const threshold = elMainArea.getBoundingClientRect().top + 120;
    let current = outlineAnchors[0].anchor;
    for (const item of outlineAnchors) {
      const top = item.el.getBoundingClientRect().top;
      if (top <= threshold) {
        current = item.anchor;
      } else {
        break;
      }
    }
    setActiveOutlineItem(current, true);
  }

  function buildInPageOutline() {
    outlineAnchors = [];
    activeOutlineAnchor = null;
    if (currentDocId === "intro") {
      elOutlineList.innerHTML = `<div class="outline-empty">Mục lục Điều/Khoản sẽ tự động hiển thị khi bạn mở văn bản pháp luật.</div>`;
      return;
    }
    const items = [];
    const blocks = elDocContent.querySelectorAll("p, h1, h2, h3, h4, div");
    let seq = 0;

    // Tier 1: Chương / Phần / Mục / Điều / Phụ lục
    blocks.forEach((el) => {
      if (el.tagName === "DIV" && el.querySelector("p, h1, h2, h3, h4, table")) return;
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!txt || txt.length > 220) return;
      let lvl = 0;
      if (/^(CHƯƠNG|Chương|PHẦN|Phần|PHỤ LỤC|Phụ lục)\s+(?:thứ\s+)?(?:nhất|hai|ba|tư|năm|sáu|[IVXLCDM0-9]+)/i.test(txt)) lvl = 1;
      else if (/^(MỤC|Mục)\s+[0-9IVXLCDM]+/i.test(txt)) lvl = 2;
      else if (/^[IVXLCDM]+\.\s+\S/.test(txt) && /^H[2-4]$/.test(el.tagName)) lvl = 2;
      else if (/^Điều\s+\d+[a-z]?[\.\:\s]/i.test(txt)) lvl = 3;
      if (lvl) {
        const anchor = "sec-" + (++seq);
        el.id = anchor;
        items.push({ anchor, el, text: txt.slice(0, 110), lvl });
      }
    });

    // Tier 2 fallback: Headings & bold numbered sections
    if (items.length < 2) {
      elDocContent.querySelectorAll("h1, h2, h3, h4, p").forEach((el) => {
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (!txt || txt.length < 5 || txt.length > 160) return;
        const isH = /^H[1-4]$/.test(el.tagName);
        if (isH || (isStandaloneBoldBlock(el) && /^([IVXLCDM]+\.|[0-9]+\.|[A-Z]\.)/.test(txt))) {
          const anchor = "sec-" + (++seq);
          el.id = anchor;
          items.push({ anchor, el, text: txt.slice(0, 110), lvl: isH && el.tagName === "H2" ? 1 : 2 });
        }
      });
    }

    if (!items.length) {
      elOutlineList.innerHTML = `<div class="outline-empty">Văn bản này không có phân mục Điều/Khoản rời.</div>`;
      return;
    }

    elOutlineList.innerHTML = items
      .map((it) => `<button class="outline-item lvl-${it.lvl}" data-anchor="${it.anchor}" title="${escapeHtml(it.text)}">${escapeHtml(it.text)}</button>`)
      .join("");

    const btns = elOutlineList.querySelectorAll(".outline-item");
    outlineAnchors = items.map((it, i) => ({ anchor: it.anchor, el: it.el, btn: btns[i] }));
    if (outlineAnchors.length) setActiveOutlineItem(outlineAnchors[0].anchor, false);
  }

  // ==================== EFFECTIVE DATE GUIDE ====================
  function renderEffectiveGuide(meta) {
    const em = meta && meta.effectiveMeta;
    elDocEffBadge.classList.add("hidden");
    elDocEffBadge.classList.remove("upcoming");
    elEffectiveGuideBox.classList.add("hidden");
    elEffectiveGuideBox.innerHTML = "";
    if (!em) return;

    if (em.consolidated && em.consolidated.length) {
      elDocEffBadge.textContent = em.vbhnDate ? `VBHN ngày ${em.vbhnDate} • Hợp nhất ${em.consolidated.length} VB` : `Văn bản hợp nhất (${em.consolidated.length} VB)`;
      elDocEffBadge.classList.remove("hidden");
      const rows = em.consolidated.map((c) => {
        const up = isUpcomingDate(c.effective, c.status);
        const stCls = up ? "upcoming" : "active";
        const stTxt = up ? "Sắp có hiệu lực" : "Đang hiệu lực";
        return `<tr>
          <td>${escapeHtml(c.role || "")}</td>
          <td><strong>${escapeHtml(c.code || "")}</strong></td>
          <td>${escapeHtml(c.issued || "—")}</td>
          <td><strong>${escapeHtml(c.effective || "—")}</strong></td>
          <td><span class="eff-status-pill ${stCls}">${stTxt}</span></td>
        </tr>`;
      }).join("");
      elEffectiveGuideBox.innerHTML = `
        <details open>
          <summary>Chỉ dẫn hiệu lực từng văn bản được hợp nhất (${em.consolidated.length} văn bản)</summary>
          <div class="eff-guide-table-wrap">
            <table class="eff-guide-table">
              <thead><tr><th>Vai trò</th><th>Số hiệu văn bản</th><th>Ngày ban hành</th><th>Ngày hiệu lực</th><th>Tình trạng</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </details>`;
      elEffectiveGuideBox.classList.remove("hidden");
    } else if (em.effective) {
      const up = isUpcomingDate(em.effective, em.status);
      elDocEffBadge.textContent = up ? `Sắp có hiệu lực từ ${em.effective}` : `Hiệu lực từ ${em.effective}`;
      if (up) elDocEffBadge.classList.add("upcoming");
      elDocEffBadge.classList.remove("hidden");
    }
  }

  // ==================== HIGHLIGHT IN DOC (MULTI-TERM + JUMP TO ARTICLE) ====================
  function clearHighlights() {
    elDocContent.querySelectorAll("mark.hl").forEach((m) => {
      const parent = m.parentNode;
      parent.replaceChild(document.createTextNode(m.textContent), m);
      parent.normalize();
    });
    findMatches = [];
    findIndex = -1;
    elFindCount.textContent = "0 / 0";
  }

  function parseQuery(raw) {
    const q = (raw || "").trim();
    const phrases = [];
    let rest = q.replace(/"([^"]+)"/g, (_, p) => {
      const pn = stripAccents(p.trim()).replace(/\s+/g, " ");
      if (pn.length >= 2) phrases.push(pn);
      return " ";
    });
    // Support comma-separated phrases, otherwise treat the entire query as one exact phrase
    if (rest.includes(",")) {
      rest.split(",").forEach((part) => {
        const pn = stripAccents(part.trim()).replace(/\s+/g, " ");
        if (pn.length >= 2) phrases.push(pn);
      });
    } else {
      const pn = stripAccents(rest.trim()).replace(/\s+/g, " ");
      if (pn.length >= 2) phrases.push(pn);
    }
    const fullNorm = stripAccents(q.replace(/"/g, "")).replace(/\s+/g, " ").trim();
    const uniquePhrases = [...new Set(phrases.length ? phrases : (fullNorm.length >= 2 ? [fullNorm] : []))];
    return { raw: q, fullNorm, phrases: uniquePhrases, terms: uniquePhrases, allTokens: uniquePhrases };
  }

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // Find all exact-phrase matches with word-boundary awareness on alphanumeric edges
  function findPhrasePositions(haystackNorm, phraseNorm, limit) {
    if (!haystackNorm || !phraseNorm) return [];
    const leadBoundary = /^[a-z0-9]/.test(phraseNorm) ? "(?<![a-z0-9])" : "";
    const trailBoundary = /[a-z0-9]$/.test(phraseNorm) ? "(?![a-z0-9])" : "";
    const re = new RegExp(leadBoundary + escapeRegex(phraseNorm) + trailBoundary, "g");
    const positions = [];
    let m;
    while ((m = re.exec(haystackNorm)) !== null) {
      positions.push(m.index);
      if (limit && positions.length >= limit) break;
    }
    return positions;
  }

  function highlightInDoc(queryStr) {
    clearHighlights();
    const pq = parseQuery(queryStr);
    if (!pq.phrases.length) return;

    const sortedPhrases = [...pq.phrases].sort((a, b) => b.length - a.length);
    const walker = document.createTreeWalker(elDocContent, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    let n;
    while ((n = walker.nextNode())) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      const pTag = n.parentElement && n.parentElement.tagName;
      if (pTag === "SCRIPT" || pTag === "STYLE") continue;
      nodes.push(n);
    }

    for (const textNode of nodes) {
      const orig = textNode.nodeValue;
      const norm = stripAccents(orig);
      const ranges = [];
      for (const ph of sortedPhrases) {
        for (const idx of findPhrasePositions(norm, ph, 0)) {
          const end = idx + ph.length;
          if (!ranges.some((r) => idx < r[1] && end > r[0])) {
            ranges.push([idx, end]);
          }
        }
      }
      if (!ranges.length) continue;
      ranges.sort((a, b) => a[0] - b[0]);

      const frag = document.createDocumentFragment();
      let cursor = 0;
      for (const [s, e] of ranges) {
        if (s > cursor) frag.appendChild(document.createTextNode(orig.slice(cursor, s)));
        const mark = document.createElement("mark");
        mark.className = "hl";
        mark.textContent = orig.slice(s, e);
        frag.appendChild(mark);
        cursor = e;
      }
      if (cursor < orig.length) frag.appendChild(document.createTextNode(orig.slice(cursor)));
      textNode.parentNode.replaceChild(frag, textNode);
    }

    findMatches = Array.from(elDocContent.querySelectorAll("mark.hl"));
    if (findMatches.length) {
      focusMatch(0);
    } else {
      elFindCount.textContent = "0 / 0";
    }
  }

  function focusMatch(idx) {
    if (!findMatches.length) return;
    if (findIndex >= 0 && findMatches[findIndex]) findMatches[findIndex].classList.remove("current");
    findIndex = (idx + findMatches.length) % findMatches.length;
    const target = findMatches[findIndex];
    target.classList.add("current");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    elFindCount.textContent = `${findIndex + 1} / ${findMatches.length}`;
  }

  function jumpToArticleInDoc(articleLabel) {
    if (!articleLabel) return false;
    const normTarget = stripAccents(articleLabel).slice(0, 48);
    // Match against outline-anchored elements first, then all blocks
    const candidates = elDocContent.querySelectorAll("[id^='sec-'], p, h1, h2, h3, h4");
    for (const el of candidates) {
      const normEl = stripAccents((el.textContent || "").replace(/\s+/g, " ").trim());
      if (normEl.startsWith(normTarget) || (normTarget.length >= 12 && normEl.includes(normTarget))) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        el.classList.add("article-flash");
        setTimeout(() => el.classList.remove("article-flash"), 2300);
        // Move findIndex to first highlight inside or after this article
        if (findMatches.length) {
          const elTop = el.getBoundingClientRect().top;
          const nearIdx = findMatches.findIndex((m) => m.getBoundingClientRect().top >= elTop - 10);
          if (nearIdx >= 0) {
            if (findIndex >= 0 && findMatches[findIndex]) findMatches[findIndex].classList.remove("current");
            findIndex = nearIdx;
            findMatches[findIndex].classList.add("current");
            elFindCount.textContent = `${findIndex + 1} / ${findMatches.length}`;
          }
        }
        return true;
      }
    }
    return false;
  }

  // ==================== CROSS-REFERENCE LINKS & TOOLTIP POPOVER ====================
  const XREF_SNIPPET_CACHE = new Map();
  let xrefSortedAliases = null;
  let activeXrefAnchor = null;
  let xrefHoverTimer = null;
  let xrefCloseTimer = null;
  let xrefCurrentState = null;

  function getXrefMap() {
    return window.EBOOK_XREF_MAP || { docs: {}, aliases: {} };
  }

  function getSortedAliases() {
    if (xrefSortedAliases) return xrefSortedAliases;
    const map = getXrefMap().aliases || {};
    xrefSortedAliases = Object.keys(map).sort((a, b) => b.length - a.length);
    return xrefSortedAliases;
  }

  function resolveTargetDoc(targetText, currentDocId) {
    const map = getXrefMap();
    if (!targetText) return currentDocId;
    const norm = stripAccents(targetText)
      .replace(/\u00a0/g, " ")
      .replace(/\s*\/\s*/g, "/")
      .replace(/-\s+/g, "-")
      .replace(/\s+/g, " ")
      .trim();
    if (!norm || /^(?:cua\s+)?(?:luat|bo luat|nghi dinh|thong tu|quyet dinh)\s+nay(?:\b|$)/.test(norm)) {
      return currentDocId;
    }
    const clean = norm.replace(/^cua\s+/, "").trim();
    // 1. Direct code match (e.g. "nghi dinh so 181/2025/nd-cp" or "181/2025")
    const codeMatch = clean.match(/\b(\d+\/\d{4}(?:\/[a-z0-9\-]+)?)\b/);
    if (codeMatch) {
      const code = codeMatch[1];
      const blocked = map.blocked || [];
      if (blocked.includes(code) || (!code.includes("/", code.indexOf("/") + 1) && blocked.some((b) => b.startsWith(code + "/")))) {
        return null;
      }
      if (map.aliases[code]) return map.aliases[code];
      if (/\/\d{4}\//.test(code)) return null;
    }
    // 2. Prefix match against known document/law aliases (longest first)
    const keys = getSortedAliases();
    for (const k of keys) {
      if (k.length < 6) continue;
      if (clean === k || clean.startsWith(k + " ") || clean.startsWith(k + ",")) {
        return map.aliases[k];
      }
    }
    return null;
  }

  function docHasArticle(docId, artNo) {
    const meta = getXrefMap().docs[docId];
    if (!meta || !Array.isArray(meta.articles)) return false;
    return meta.articles.includes(String(artNo).toLowerCase());
  }

  function unwrapRedundantInlineTags(root) {
    root.querySelectorAll("span, font").forEach((el) => {
      if (el.id || el.className || el.getAttribute("onclick") || el.getAttribute("style")) return;
      const parent = el.parentNode;
      if (!parent) return;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
    });
    // Also unwrap pure wrapper SPANs inside CHM docs that only carry lang/empty attrs
    root.querySelectorAll("span[lang], span:not([class]):not([id])").forEach((el) => {
      if (el.closest(".fn-note, .eff-guide-box, .table-scroll")) return;
      const st = (el.getAttribute("style") || "").trim();
      if (st && /color|background|display|font-weight/i.test(st)) return;
      const parent = el.parentNode;
      if (!parent) return;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
    });
    root.normalize();
  }

  function normBlockText(el) {
    return ((el && el.textContent) || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function collectDocBlocks(root) {
    const out = [];
    const blockTags = new Set(["P", "H1", "H2", "H3", "H4", "LI", "TABLE"]);
    const wrapperTags = new Set(["DIV", "SECTION", "ARTICLE", "BODY", "MAIN"]);
    function walk(el) {
      for (const child of el.children) {
        if (child.classList && child.classList.contains("table-scroll")) {
          out.push(child);
          continue;
        }
        const tag = child.tagName;
        if (blockTags.has(tag)) {
          out.push(child);
        } else if (wrapperTags.has(tag)) {
          if (child.querySelector("p, h1, h2, h3, h4, div, table")) {
            walk(child);
          } else {
            out.push(child);
          }
        }
      }
    }
    walk(root);
    return out;
  }

  function linkifySameArticleRefs(root, currentDocId) {
    const map = getXrefMap();
    if (!map || !map.docs || !map.docs[currentDocId]) return;

    const blocks = collectDocBlocks(root);
    const artDefRe = /^Điều\s+(\d+[a-zA-Z]?)(?:\.|\s|:|$)/i;
    const SAME_ART_RE = /(?:điểm\s+([a-zđ])(?:\s*(?:,|và|hoặc)\s*(?:điểm\s+)?[a-zđ])*\s+)?khoản\s+(\d+(?:\s*(?:,|và|hoặc)\s*(?:khoản\s+)?\d+)*)\s+(?:của\s+)?Điều\s+này/gi;
    const CLAUSE_NUM_RE = /(?:khoản\s+)?(\d+)/gi;

    let currentArtNo = "";
    for (const blk of blocks) {
      if (blk.classList && (blk.classList.contains("fn-note") || blk.classList.contains("eff-guide-box"))) continue;
      if (blk.closest && blk.closest(".fn-note, .eff-guide-box")) continue;
      const bTxt = normBlockText(blk);
      const mArt = bTxt.match(artDefRe);
      if (mArt) {
        currentArtNo = mArt[1].toLowerCase();
      }
      if (!currentArtNo || !docHasArticle(currentDocId, currentArtNo)) continue;
      if (!/Điều\s+này/i.test(bTxt)) continue;

      const walker = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (!node.nodeValue || !/Điều\s+này/i.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
          const p = node.parentElement;
          if (!p || p.closest("a, button, script, style, h1, h2, h3, h4, .fn-note, .eff-guide-box")) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });

      const textNodes = [];
      let tn;
      while ((tn = walker.nextNode())) textNodes.push(tn);

      for (const node of textNodes) {
        const text = node.nodeValue;
        SAME_ART_RE.lastIndex = 0;
        let m;
        let lastIdx = 0;
        let frag = null;

        while ((m = SAME_ART_RE.exec(text)) !== null) {
          const matchStart = m.index;
          const matchEnd = SAME_ART_RE.lastIndex;
          const whole = m[0];
          const point = (m[1] || "").toLowerCase();
          const clauseListStr = m[2] || "";

          if (!frag) frag = document.createDocumentFragment();
          if (matchStart > lastIdx) {
            frag.appendChild(document.createTextNode(text.slice(lastIdx, matchStart)));
          }

          const clauseMatches = [];
          CLAUSE_NUM_RE.lastIndex = 0;
          let cm;
          while ((cm = CLAUSE_NUM_RE.exec(clauseListStr)) !== null) {
            clauseMatches.push({ num: cm[1], index: cm.index, end: CLAUSE_NUM_RE.lastIndex, text: cm[0] });
          }

          if (clauseMatches.length <= 1) {
            const firstClause = clauseMatches.length ? clauseMatches[0].num : clauseListStr.trim();
            const a = document.createElement("a");
            a.className = "xref-link";
            a.href = `#xref-${currentDocId}-dieu-${currentArtNo}`;
            a.textContent = whole;
            a.dataset.xrefDoc = currentDocId;
            a.dataset.xrefArt = currentArtNo;
            if (firstClause) a.dataset.xrefClause = firstClause;
            if (point) a.dataset.xrefPoint = point;
            frag.appendChild(a);
          } else {
            const listOffset = whole.indexOf(clauseListStr);
            let subCur = 0;
            for (let i = 0; i < clauseMatches.length; i++) {
              const cObj = clauseMatches[i];
              const sPos = i === 0 ? 0 : listOffset + cObj.index;
              const ePos = i === clauseMatches.length - 1 ? whole.length : listOffset + cObj.end;
              if (sPos > subCur) {
                frag.appendChild(document.createTextNode(whole.slice(subCur, sPos)));
              }
              const a = document.createElement("a");
              a.className = "xref-link";
              a.href = `#xref-${currentDocId}-dieu-${currentArtNo}`;
              a.textContent = whole.slice(sPos, ePos);
              a.dataset.xrefDoc = currentDocId;
              a.dataset.xrefArt = currentArtNo;
              a.dataset.xrefClause = cObj.num;
              if (i === 0 && point) a.dataset.xrefPoint = point;
              frag.appendChild(a);
              subCur = ePos;
            }
          }
          lastIdx = matchEnd;
        }

        if (frag) {
          if (lastIdx < text.length) {
            frag.appendChild(document.createTextNode(text.slice(lastIdx)));
          }
          node.parentNode.replaceChild(frag, node);
        }
      }
    }
  }

  function linkifyCrossReferences(root, currentDocId) {
    const map = getXrefMap();
    if (!map || !map.docs || !Object.keys(map.docs).length) return;

    unwrapRedundantInlineTags(root);

    const ART_NUM_LIST = "\\d+[a-zA-Z]?(?:\\s*(?:,|và|hoặc)\\s*\\d+[a-zA-Z]?)*";
    const ITEM_RE_SRC = `(?:điểm\\s+[a-zđ](?:\\s*(?:,|và|hoặc)\\s*(?:điểm\\s+)?[a-zđ])*\\s+)?(?:khoản\\s+\\d+(?:\\s*(?:,|và|hoặc)\\s*(?:khoản\\s+)?\\d+)*\\s+)?(?:các\\s+)?[Đđ]iều\\s+${ART_NUM_LIST}`;
    const GROUP_RE = new RegExp(
      `(${ITEM_RE_SRC}(?:\\s*(?:,|và|hoặc)\\s*${ITEM_RE_SRC})*)(?:\\s+(?:của\\s+)?((?:Bộ\\s+)?[Ll]uật|Nghị\\s+định|Thông\\s+tư|Quyết\\s+định)(?:\\s+này\\b|\\s+số\\s+[0-9A-Za-zÀ-ỹĐđ/\\-\\s]{3,28}|\\s+[^.;:()]{2,70})?)?`,
      "gi"
    );
    const SINGLE_ITEM_RE = new RegExp(
      `(?:điểm\\s+([a-zđ])(?:\\s*(?:,|và|hoặc)\\s*(?:điểm\\s+)?[a-zđ])*\\s+)?(?:khoản\\s+(\\d+)(?:\\s*(?:,|và|hoặc)\\s*(?:khoản\\s+)?\\d+)*\\s+)?(?:các\\s+)?[Đđ]iều\\s+(${ART_NUM_LIST})`,
      "gi"
    );

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !/[Đđ]iều/i.test(node.nodeValue)) return NodeFilter.FILTER_REJECT;
        const p = node.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        if (p.closest("a, button, script, style, h1, h2, h3, h4, .fn-note, .eff-guide-box")) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) textNodes.push(cur);

    for (const node of textNodes) {
      const text = node.nodeValue;
      const pTag = node.parentElement;
      const isHeadingPara = pTag && pTag.tagName === "STRONG" && /^\s*Điều\s+\d+/i.test(pTag.textContent || "");

      GROUP_RE.lastIndex = 0;
      let m;
      let lastIdx = 0;
      let frag = null;

      while ((m = GROUP_RE.exec(text)) !== null) {
        const matchStart = m.index;
        const matchEnd = GROUP_RE.lastIndex;
        // Skip actual article heading definition at the start of paragraph (e.g. "Điều 9. Tiêu chuẩn...")
        if ((isHeadingPara || /^\s*Điều\s+\d+[a-zA-Z]?\s*[.:]/i.test(text.slice(matchStart))) && matchStart < 4) {
          continue;
        }

        const refsPart = m[1];
        const targetTail = m[2] ? m[0].slice(refsPart.length).trim() : "";
        const cleanTail = targetTail.replace(/\s+(?:quy định|ban hành|được|như sau|có hiệu lực|và|hoặc|bao gồm|gồm|là|ngày|tháng|năm|đã|thực hiện|tại|theo|để|nếu|khi|thì)\b.*$/i, "").trim();

        const curMeta = map.docs[currentDocId];
        let targetDocId = curMeta && curMeta.amends && map.docs[curMeta.amends] ? curMeta.amends : currentDocId;
        if (cleanTail) {
          // If tail is just bare "luật" / "của luật" / "thông tư" without name/number (meaning "of the Law" in generic prose, skip unless "này")
          const bareNorm = stripAccents(cleanTail).replace(/^cua\s+/, "").trim();
          if (/^(?:luat|bo luat|nghi dinh|thong tu|quyet dinh)$/.test(bareNorm)) {
            targetDocId = null;
          } else {
            targetDocId = resolveTargetDoc(cleanTail, currentDocId);
          }
        }
        if (!targetDocId || !map.docs[targetDocId]) continue;

        // Parse individual refs inside refsPart (supporting multi-article lists like "Điều 8, 9, 10")
        SINGLE_ITEM_RE.lastIndex = 0;
        let sm;
        const subLinks = [];
        while ((sm = SINGLE_ITEM_RE.exec(refsPart)) !== null) {
          const point = (sm[1] || "").toLowerCase();
          const clause = sm[2] || "";
          const artListStr = sm[3] || "";
          const baseStart = sm.index;
          const wholeItem = sm[0];

          // Find all article numbers inside artListStr
          const listOffsetInItem = wholeItem.lastIndexOf(artListStr);
          const numRe = /\d+[a-zA-Z]?/g;
          let nm;
          let isFirstNum = true;
          while ((nm = numRe.exec(artListStr)) !== null) {
            const art = nm[0].toLowerCase();
            if (docHasArticle(targetDocId, art)) {
              const sPos = isFirstNum ? baseStart : (baseStart + listOffsetInItem + nm.index);
              const ePos = baseStart + listOffsetInItem + nm.index + nm[0].length;
              subLinks.push({
                start: sPos,
                end: ePos,
                text: refsPart.slice(sPos, ePos),
                point: isFirstNum ? point : "",
                clause: isFirstNum ? clause : "",
                art,
              });
            }
            isFirstNum = false;
          }
        }
        if (!subLinks.length) continue;

        if (!frag) frag = document.createDocumentFragment();
        if (matchStart > lastIdx) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx, matchStart)));
        }

        let subCur = 0;
        for (const sl of subLinks) {
          if (sl.start > subCur) {
            frag.appendChild(document.createTextNode(refsPart.slice(subCur, sl.start)));
          }
          const a = document.createElement("a");
          a.className = "xref-link";
          a.href = `#xref-${targetDocId}-dieu-${sl.art}`;
          a.textContent = sl.text;
          a.dataset.xrefDoc = targetDocId;
          a.dataset.xrefArt = sl.art;
          if (sl.clause) a.dataset.xrefClause = sl.clause;
          if (sl.point) a.dataset.xrefPoint = sl.point;
          frag.appendChild(a);
          subCur = sl.end;
        }
        if (subCur < refsPart.length) {
          frag.appendChild(document.createTextNode(refsPart.slice(subCur)));
        }
        const tailStr = m[0].slice(refsPart.length);
        if (tailStr) frag.appendChild(document.createTextNode(tailStr));

        lastIdx = matchEnd;
      }

      if (frag) {
        if (lastIdx < text.length) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx)));
        }
        node.parentNode.replaceChild(frag, node);
      }
    }

    // Second pass: link same-article references ("khoản X Điều này", "điểm a khoản Y Điều này")
    linkifySameArticleRefs(root, currentDocId);
  }

  function extractArticleClauseSnippet(html, artNo, clauseNo, pointNo) {
    const key = `${artNo}|${clauseNo || ""}|${pointNo || ""}`;
    const box = document.createElement("div");
    box.innerHTML = html || "";

    const blocks = collectDocBlocks(box);
    const artRe = new RegExp(`^Điều\\s+${artNo}(?:\\.|\\s|:|$)`, "i");
    const nextArtRe = /^(?:Điều\s+\d+[a-zA-Z]?(?:\.|\s|:|$)|Chương\s+[IVXLCDM0-9]+|Mục\s+\d+|PHỤ\s+LỤC|Phần\s+[IVXLCDM0-9]+)/i;

    let startIdx = -1;
    for (let i = 0; i < blocks.length; i++) {
      if (blocks[i].classList.contains("fn-note") || (blocks[i].closest && blocks[i].closest(".fn-note"))) continue;
      const t = normBlockText(blocks[i]);
      if (artRe.test(t)) {
        startIdx = i;
        break;
      }
    }
    if (startIdx === -1) return null;

    const artBlocks = [blocks[startIdx]];
    for (let i = startIdx + 1; i < blocks.length; i++) {
      if (blocks[i].classList.contains("fn-note") || (blocks[i].closest && blocks[i].closest(".fn-note"))) break;
      const t = normBlockText(blocks[i]);
      if (nextArtRe.test(t)) break;
      artBlocks.push(blocks[i]);
      if (artBlocks.length >= 60) break;
    }

    const artTitle = normBlockText(artBlocks[0]);
    const wrapBlockHtml = (b, extraClass) => {
      const isTbl = b.tagName === "TABLE" || (b.classList && b.classList.contains("table-scroll"));
      if (isTbl) {
        return b.outerHTML;
      }
      return `<p${extraClass ? ` class="${extraClass}"` : ""}>${b.innerHTML}</p>`;
    };
    const fullHtml = artBlocks.map((b) => wrapBlockHtml(b, "")).join("");

    let focusedHtml = "";
    if (clauseNo) {
      const clRe = new RegExp(`^${clauseNo}\\.\\s`);
      const nextClRe = /^\d+\.\s/;
      let clStart = -1;
      for (let i = 0; i < artBlocks.length; i++) {
        const t = normBlockText(artBlocks[i]);
        if (clRe.test(t)) {
          clStart = i;
          break;
        }
      }
      if (clStart >= 0) {
        const clBlocks = [artBlocks[clStart]];
        for (let i = clStart + 1; i < artBlocks.length; i++) {
          const t = normBlockText(artBlocks[i]);
          if (nextClRe.test(t)) break;
          clBlocks.push(artBlocks[i]);
        }
        focusedHtml = clBlocks.map((b, idx) => {
          const isTbl = b.tagName === "TABLE" || (b.classList && b.classList.contains("table-scroll"));
          if (isTbl) return b.outerHTML;
          let inner = b.innerHTML;
          if (pointNo) {
            const ptRe = new RegExp(`(^|\\s)(${pointNo}\\)\\s[^<]+)`, "i");
            inner = inner.replace(ptRe, `$1<span class="xref-point-hl">$2</span>`);
          }
          const cls = idx === 0 || !pointNo ? "xref-clause-hl" : "";
          return `<p${cls ? ` class="${cls}"` : ""}>${inner}</p>`;
        }).join("");
      }
    }

    return {
      key,
      artTitle,
      fullHtml,
      focusedHtml: focusedHtml || fullHtml,
      hasFocused: Boolean(focusedHtml && focusedHtml !== fullHtml),
    };
  }

  function positionXrefPopover(anchorEl) {
    const pop = $("xrefPopover");
    if (!pop || !anchorEl) return;
    if (window.innerWidth <= 640) return; // CSS handles mobile bottom sheet

    const rect = anchorEl.getBoundingClientRect();
    const popW = Math.min(490, window.innerWidth - 24);
    const popH = Math.min(420, Math.round(window.innerHeight * 0.68));

    let left = rect.left;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popW - 12);
    }

    let top = rect.bottom + 8;
    if (top + popH > window.innerHeight - 12) {
      const aboveTop = rect.top - popH - 8;
      top = aboveTop >= 68 ? aboveTop : Math.max(68, window.innerHeight - popH - 12);
    }

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function hideXrefPopover() {
    const pop = $("xrefPopover");
    if (pop) pop.classList.add("hidden");
    if (activeXrefAnchor) {
      activeXrefAnchor.classList.remove("active");
      activeXrefAnchor = null;
    }
    xrefCurrentState = null;
  }

  async function showXrefPopover(anchorEl) {
    const pop = $("xrefPopover");
    if (!pop || !anchorEl) return;
    const docId = anchorEl.dataset.xrefDoc;
    const artNo = anchorEl.dataset.xrefArt;
    const clauseNo = anchorEl.dataset.xrefClause || "";
    const pointNo = anchorEl.dataset.xrefPoint || "";
    if (!docId || !artNo) return;

    if (activeXrefAnchor && activeXrefAnchor !== anchorEl) {
      activeXrefAnchor.classList.remove("active");
    }
    activeXrefAnchor = anchorEl;
    anchorEl.classList.add("active");

    const mapMeta = getXrefMap().docs[docId];
    const docMeta = getDocMeta(docId);
    const docLabel = (mapMeta && mapMeta.short) || (docMeta && docMeta.title) || docId;
    const refLabel = [
      pointNo ? `điểm ${pointNo}` : "",
      clauseNo ? `khoản ${clauseNo}` : "",
      `Điều ${artNo}`,
    ].filter(Boolean).join(" ");

    $("xrefPopDoc").textContent = docLabel + (docId === currentDocId ? " (văn bản đang xem)" : "");
    $("xrefPopTitle").textContent = refLabel;
    $("xrefPopBody").innerHTML = `<div style="color:var(--text-muted)">Đang tải nội dung ${escapeHtml(refLabel)}...</div>`;
    $("btnXrefToggleFull").classList.add("hidden");

    pop.classList.remove("hidden");
    positionXrefPopover(anchorEl);

    const cacheKey = `${docId}#${artNo}#${clauseNo}#${pointNo}`;
    let snip = XREF_SNIPPET_CACHE.get(cacheKey);
    if (!snip) {
      try {
        const payload = await loadDocModule(docId);
        snip = extractArticleClauseSnippet(payload.html || "", artNo, clauseNo, pointNo);
        if (snip) XREF_SNIPPET_CACHE.set(cacheKey, snip);
      } catch {
        snip = null;
      }
    }

    if (activeXrefAnchor !== anchorEl) return;
    if (!snip) {
      $("xrefPopBody").innerHTML = `<div style="color:var(--text-muted)">Không trích xuất được nội dung chi tiết. Bấm "Đi tới Điều này" để xem trực tiếp trong văn bản.</div>`;
      xrefCurrentState = { docId, artNo, showingFull: true, snip: null };
      return;
    }

    $("xrefPopTitle").textContent = snip.artTitle.length > 120 ? snip.artTitle.slice(0, 117) + "..." : snip.artTitle;
    $("xrefPopBody").innerHTML = snip.focusedHtml;
    const toggleBtn = $("btnXrefToggleFull");
    if (snip.hasFocused) {
      toggleBtn.textContent = `Xem cả Điều ${artNo}`;
      toggleBtn.classList.remove("hidden");
    } else {
      toggleBtn.classList.add("hidden");
    }
    xrefCurrentState = { docId, artNo, showingFull: !snip.hasFocused, snip };
    positionXrefPopover(anchorEl);
  }

  function initXrefPopoverEvents() {
    const pop = $("xrefPopover");
    if (!pop) return;

    elDocContent.addEventListener("mouseover", (e) => {
      if (window.matchMedia("(hover: none)").matches) return;
      const link = e.target.closest("a.xref-link");
      if (!link) return;
      clearTimeout(xrefCloseTimer);
      clearTimeout(xrefHoverTimer);
      xrefHoverTimer = setTimeout(() => showXrefPopover(link), 180);
    });

    elDocContent.addEventListener("mouseout", (e) => {
      const link = e.target.closest("a.xref-link");
      if (!link) return;
      clearTimeout(xrefHoverTimer);
      xrefCloseTimer = setTimeout(() => {
        if (!pop.matches(":hover")) hideXrefPopover();
      }, 240);
    });

    pop.addEventListener("mouseenter", () => clearTimeout(xrefCloseTimer));
    pop.addEventListener("mouseleave", () => {
      if (window.matchMedia("(hover: none)").matches) return;
      xrefCloseTimer = setTimeout(hideXrefPopover, 220);
    });

    elDocContent.addEventListener("click", (e) => {
      const link = e.target.closest("a.xref-link");
      if (!link) return;
      e.preventDefault();
      // On touch devices or if popover isn't open for this link yet -> show popover first;
      // On desktop if already open or normal click -> jump to target article
      if (window.innerWidth <= 860 || window.matchMedia("(hover: none)").matches) {
        showXrefPopover(link);
      } else {
        const docId = link.dataset.xrefDoc;
        const artNo = link.dataset.xrefArt;
        hideXrefPopover();
        if (docId === currentDocId) {
          jumpToArticleInDoc(`Điều ${artNo}`);
        } else {
          openDoc(docId, "", `Điều ${artNo}`);
        }
      }
    });

    $("btnCloseXrefPop").addEventListener("click", hideXrefPopover);

    $("btnXrefToggleFull").addEventListener("click", () => {
      if (!xrefCurrentState || !xrefCurrentState.snip) return;
      const { artNo, showingFull, snip } = xrefCurrentState;
      xrefCurrentState.showingFull = !showingFull;
      $("xrefPopBody").innerHTML = xrefCurrentState.showingFull ? snip.fullHtml : snip.focusedHtml;
      $("btnXrefToggleFull").textContent = xrefCurrentState.showingFull ? "Chỉ xem Khoản dẫn" : `Xem cả Điều ${artNo}`;
    });

    $("btnXrefGoDoc").addEventListener("click", () => {
      if (!xrefCurrentState) return;
      const { docId, artNo } = xrefCurrentState;
      hideXrefPopover();
      if (docId === currentDocId) {
        jumpToArticleInDoc(`Điều ${artNo}`);
      } else {
        openDoc(docId, "", `Điều ${artNo}`);
      }
    });

    document.addEventListener("click", (e) => {
      if (pop.classList.contains("hidden")) return;
      if (!e.target.closest("#xrefPopover") && !e.target.closest("a.xref-link")) {
        hideXrefPopover();
      }
    });
  }

  // ==================== HOME INTERACTIVITY & COUNT-UP ====================
  function wrapWideTables(root) {
    root.querySelectorAll("table").forEach((tbl) => {
      if (tbl.parentElement && tbl.parentElement.classList.contains("table-scroll")) return;
      const wrap = document.createElement("div");
      wrap.className = "table-scroll";
      tbl.parentNode.insertBefore(wrap, tbl);
      wrap.appendChild(tbl);
    });
  }

  function countTocDocs(node) {
    if (node.type === "doc") return 1;
    return (node.children || []).reduce((a, c) => a + countTocDocs(c), 0);
  }

  function renderHomeStats() {
    const docs = DATA.docs.filter((d) => d.id !== "intro");
    const groups = DATA.toc.filter((n) => n.type === "group");
    const upFn = typeof isUpcomingDate === "function" ? isUpcomingDate : () => false;
    const isUp = (d) => {
      const em = d.effectiveMeta;
      if (!em) return false;
      if (em.consolidated && em.consolidated.some((c) => upFn(c.effective, c.status))) return true;
      return em.effective ? upFn(em.effective, em.status) : false;
    };
    const stats = {
      total: docs.length,
      vbhn: docs.filter((d) => /VBHN/i.test(d.title)).length,
      groups: groups.length,
      upcoming: docs.filter(isUp).length,
    };
    elDocContent.querySelectorAll("[data-kpi-key]").forEach((el) => {
      el.dataset.countup = String(stats[el.dataset.kpiKey] || 0);
    });
    const grid = $("homeTopicGrid");
    if (grid) {
      grid.innerHTML = groups.map((g) => {
        const m = g.title.match(/^([IVXLCDM]+)\.\s*(.*)$/);
        const num = m ? m[1] : "";
        const name = m ? m[2] : g.title;
        return `<button type="button" class="topic-card" data-open-group="${escapeHtml(g.title)}">
          <span class="topic-num">${num}</span>
          <span class="topic-card-title">${escapeHtml(name)}</span>
          <span class="topic-card-meta"><span class="tabular-nums">${countTocDocs(g)} văn bản</span><span class="topic-card-arrow">→</span></span>
        </button>`;
      }).join("");
    }
  }

  function bindHomeInteractions() {
    renderHomeStats();
    const heroInput = $("heroSearchInput");
    const heroBtn = $("heroSearchBtn");
    if (heroInput && heroBtn) {
      heroInput.addEventListener("focus", () => { ensureSearchIndexLoaded().catch(() => {}); });
      const goSearch = () => {
        const q = heroInput.value.trim();
        if (!q) { heroInput.focus(); return; }
        elGlobalSearch.value = q;
        openFullSearchView(q);
      };
      heroBtn.addEventListener("click", goSearch);
      heroInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); goSearch(); }
      });
    }

    elDocContent.querySelectorAll("[data-quick-query]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = btn.dataset.quickQuery;
        elGlobalSearch.value = q;
        openFullSearchView(q);
      });
    });

    elDocContent.querySelectorAll("[data-kpi-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.kpiAction;
        if (act === "vbhn") {
          openBrowseFilterView("vbhn", "Danh mục Văn bản hợp nhất (VBHN)");
        } else if (act === "upcoming") {
          openBrowseFilterView("upcoming", "Văn bản sắp có hiệu lực (2027)");
        } else if (act === "groups") {
          const sec = $("homeTopicsSection");
          if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          openBrowseFilterView("all", "Toàn bộ văn bản hiện hành");
        }
      });
    });

    elDocContent.querySelectorAll("[data-open-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const grpTitle = btn.dataset.openGroup;
        openBrowseFilterView("all", grpTitle, grpTitle);
      });
    });

    elDocContent.querySelectorAll("[data-open-msg-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (window.openMsgModal) window.openMsgModal();
      });
    });

    elDocContent.querySelectorAll("[data-open-updates]").forEach((btn) => {
      btn.addEventListener("click", () => openUpdatesView("all"));
    });

    if (window.loadCommunityFeed) window.loadCommunityFeed();

    // Subtle smooth count-up animation for KPI numbers
    elDocContent.querySelectorAll("[data-countup]").forEach((el) => {
      const target = Number(el.dataset.countup) || 0;
      const startTime = performance.now();
      const duration = 520;
      function tick(now) {
        const p = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = String(Math.round(target * eased));
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  // ==================== OPEN DOCUMENT ====================
  async function openDoc(docId, highlightQuery, articleLabel) {
    const meta = getDocMeta(docId);
    if (!meta) return;

    closeQuickJump();
    currentDocId = docId;
    pendingHighlightQuery = highlightQuery || "";
    pendingArticleLabel = articleLabel || "";

    elSearchView.classList.add("hidden");
    if (elUpdatesView) elUpdatesView.classList.add("hidden");
    if (elBtnOpenUpdates) elBtnOpenUpdates.classList.remove("active");
    elReaderView.classList.remove("hidden");
    closeMobileSidebar();

    const isIntro = docId === "intro";
    elDocPaper.classList.toggle("intro-mode", isIntro);
    elDocToolbar.classList.toggle("hidden", isIntro);

    elDocBreadcrumb.textContent = meta.group || "Quỹ tín dụng nhân dân Yên Thọ";
    elDocGroupBadge.textContent = meta.group || "Văn bản pháp luật";
    elDocTitle.textContent = meta.title;
    renderEffectiveGuide(meta);
    elDocContent.innerHTML = `<div class="loading-box">Đang mở văn bản...</div>`;

    document.querySelectorAll(".toc-item").forEach((el) => {
      el.classList.toggle("active", el.dataset.docId === docId);
    });
    const activeEl = elTocTree.querySelector(`.toc-item[data-doc-id="${docId}"]`);
    if (activeEl) {
      let p = activeEl.parentElement;
      while (p && p !== elTocTree) {
        if (p.classList.contains("toc-group")) p.classList.add("open");
        p = p.parentElement;
      }
      activeEl.scrollIntoView({ block: "nearest" });
    }

    const idx = DATA.docs.findIndex((d) => d.id === docId);
    if (idx > 0) {
      elPrevDoc.classList.remove("hidden");
      elPrevDoc.dataset.docId = DATA.docs[idx - 1].id;
      elPrevDocName.textContent = DATA.docs[idx - 1].title;
    } else {
      elPrevDoc.classList.add("hidden");
    }
    if (idx >= 0 && idx < DATA.docs.length - 1) {
      elNextDoc.classList.remove("hidden");
      elNextDoc.dataset.docId = DATA.docs[idx + 1].id;
      elNextDocName.textContent = DATA.docs[idx + 1].title;
    } else {
      elNextDoc.classList.add("hidden");
    }

    pushRecent(docId);
    updateBookmarkBtn();
    if (location.hash !== "#doc=" + docId) {
      history.replaceState(null, "", "#doc=" + docId);
    }

    try {
      const payload = await loadDocModule(docId);
      if (currentDocId !== docId) return;
      elDocContent.innerHTML = payload.html || "<p><em>Văn bản trống.</em></p>";
      if (!isIntro) {
        linkifyCrossReferences(elDocContent, docId);
        wrapWideTables(elDocContent);
      }
      elMainArea.scrollTop = 0;
      buildInPageOutline();

      if (isIntro) {
        bindHomeInteractions();
        elFindBar.classList.add("hidden");
      } else if (pendingHighlightQuery) {
        elFindBar.classList.remove("hidden");
        elFindInput.value = pendingHighlightQuery;
        highlightInDoc(pendingHighlightQuery);
        if (pendingArticleLabel) {
          setTimeout(() => jumpToArticleInDoc(pendingArticleLabel), 60);
        }
      } else {
        elFindBar.classList.add("hidden");
      }
    } catch (err) {
      elDocContent.innerHTML = `<div class="notice-box">${escapeHtml(err.message)}</div>`;
    }
  }

  // ==================== INSTANT LEGAL SEARCH ENGINE V2 (LAZY-LOADED) ====================
  let searchIndexPromise = null;
  function ensureSearchIndexLoaded() {
    if (window.EBOOK_SEARCH_INDEX) return Promise.resolve(window.EBOOK_SEARCH_INDEX);
    if (searchIndexPromise) return searchIndexPromise;
    searchIndexPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "data/search-index.js?v=" + ASSET_VERSION;
      s.async = true;
      s.onload = () => resolve(window.EBOOK_SEARCH_INDEX || []);
      s.onerror = () => {
        searchIndexPromise = null;
        reject(new Error("Không tải được dữ liệu tìm kiếm (data/search-index.js)."));
      };
      document.head.appendChild(s);
    });
    return searchIndexPromise;
  }

  function ensureSearchNorm() {
    if (searchNormCache) return searchNormCache;
    const rawIndex = window.EBOOK_SEARCH_INDEX || [];
    searchNormCache = rawIndex.map((item) => ({
      id: item.id,
      title: item.title,
      group: item.group || "",
      codes: item.codes || [],
      vbhn: Boolean(item.vbhn),
      summary: Boolean(item.summary),
      upcoming: Boolean(item.upcoming),
      eff: item.eff || "",
      articles: item.articles || [],
      normArticles: (item.articles || []).map((a) => [a[0], a[1], stripAccents(a[1])]),
      text: item.text || "",
      normTitle: stripAccents(item.title),
      normText: stripAccents(item.text || ""),
    }));
    return searchNormCache;
  }

  // Binary search for enclosing Điều/Chương at char offset
  function findEnclosingArticle(articles, offset) {
    if (!articles || !articles.length || offset < 0) return "";
    let lo = 0, hi = articles.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (articles[mid][0] <= offset) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans >= 0 ? articles[ans][1] : "";
  }

  function highlightMultiSnippet(rawText, tokens) {
    const safe = escapeHtml(rawText);
    const normSafe = stripAccents(safe);
    const sorted = [...new Set(tokens)].filter((t) => t.length >= 2).sort((a, b) => b.length - a.length);
    const ranges = [];
    for (const tok of sorted) {
      let st = 0;
      while (st < normSafe.length) {
        const pos = normSafe.indexOf(tok, st);
        if (pos === -1) break;
        const end = pos + tok.length;
        if (!ranges.some((r) => pos < r[1] && end > r[0])) ranges.push([pos, end]);
        st = end;
      }
    }
    if (!ranges.length) return safe;
    ranges.sort((a, b) => a[0] - b[0]);
    let out = "", cur = 0;
    for (const [s, e] of ranges) {
      if (s > cur) out += safe.slice(cur, s);
      out += `<mark class="hl">${safe.slice(s, e)}</mark>`;
      cur = e;
    }
    if (cur < safe.length) out += safe.slice(cur);
    return out;
  }

  function executeSearch(rawQuery) {
    const pq = parseQuery(rawQuery);
    if (!pq.phrases.length) return [];

    const index = ensureSearchNorm();
    const results = [];
    const phrases = pq.phrases;
    const codeCandidate = pq.fullNorm.replace(/^(tt|nd|vbhn|qd|luat|cv)\s+/, "").trim();

    for (const entry of index) {
      if (entry.id === "intro") continue;

      // 1. Document code match check
      const codeExact = entry.codes.some((c) => c === codeCandidate || c === pq.fullNorm || (codeCandidate.length >= 3 && c.startsWith(codeCandidate)));

      // 2. Title exact-phrase check (all phrases must appear in title or content)
      const titleExact = phrases.every((ph) => findPhrasePositions(entry.normTitle, ph, 1).length > 0);

      // 3. Content exact-phrase check (every phrase must appear contiguously with word boundaries)
      let contentAllMatch = true;
      let totalHits = 0;
      const anchorPositions = [];

      for (let i = 0; i < phrases.length; i++) {
        const positions = findPhrasePositions(entry.normText, phrases[i], 99);
        if (!positions.length) {
          contentAllMatch = false;
          break;
        }
        totalHits += positions.length;
        if (i === 0) {
          for (const p of positions) {
            if (anchorPositions.length < 3 && anchorPositions.every((ap) => Math.abs(ap - p) > 260)) {
              anchorPositions.push(p);
            }
          }
        }
      }

      if (!codeExact && !titleExact && !contentAllMatch) continue;

      // 4. Article heading exact-phrase match check
      let matchedArticleHead = "";
      let articleHeadingBonus = 0;
      for (const a of entry.normArticles) {
        if (phrases.every((ph) => findPhrasePositions(a[2], ph, 1).length > 0)) {
          matchedArticleHead = a[1];
          articleHeadingBonus = 400;
          break;
        }
      }

      // 5. Build up to 3 rich snippets with enclosing Điều/Chương
      const snippets = [];
      const usedPositions = anchorPositions.slice(0, 3);
      for (const pos of usedPositions) {
        const start = Math.max(0, pos - 75);
        const end = Math.min(entry.text.length, pos + 195);
        const rawSnip = (start > 0 ? "..." : "") + entry.text.slice(start, end).replace(/\n+/g, " ") + (end < entry.text.length ? "..." : "");
        const artLabel = findEnclosingArticle(entry.articles, pos);
        snippets.push({
          article: artLabel,
          html: highlightMultiSnippet(rawSnip, phrases),
        });
      }
      if (!snippets.length) {
        const fallbackText = entry.text.slice(0, 210).replace(/\n+/g, " ") + "...";
        snippets.push({
          article: matchedArticleHead,
          html: highlightMultiSnippet(fallbackText, phrases),
        });
      }

      const score =
        (codeExact ? 2500 : 0) +
        (titleExact ? 1200 : 0) +
        articleHeadingBonus +
        (contentAllMatch ? 250 : 0) +
        Math.min(totalHits, 40) * 5;

      results.push({
        id: entry.id,
        title: entry.title,
        group: entry.group,
        vbhn: entry.vbhn,
        summary: entry.summary,
        upcoming: entry.upcoming,
        eff: entry.eff,
        hits: totalHits || (titleExact || codeExact ? 1 : 0),
        score,
        topArticle: matchedArticleHead || (snippets[0] && snippets[0].article) || "",
        snippets,
      });
    }

    results.sort((a, b) => b.score - a.score);
    return results;
  }

  // ==================== QUICK-JUMP INSTANT DROPDOWN ====================
  function closeQuickJump() {
    elQuickJump.classList.add("hidden");
    qjSelectedIndex = -1;
    qjItems = [];
  }

  async function renderQuickJump(rawQuery) {
    const q = (rawQuery || "").trim();
    elClearSearch.classList.toggle("hidden", !q);
    if (q.length < 2) {
      closeQuickJump();
      return;
    }

    if (!window.EBOOK_SEARCH_INDEX) {
      elQuickJump.innerHTML = `<div class="qj-header"><span>Đang nạp dữ liệu tra cứu toàn văn...</span></div>`;
      elQuickJump.classList.remove("hidden");
      try {
        await ensureSearchIndexLoaded();
      } catch (err) {
        elQuickJump.innerHTML = `<div class="qj-header"><span>${escapeHtml(err.message)}</span></div>`;
        return;
      }
      if (elGlobalSearch.value.trim() !== q) return;
    }

    const t0 = performance.now();
    const results = executeSearch(q);
    const ms = Math.max(1, Math.round(performance.now() - t0));
    qjItems = results.slice(0, 6);
    qjSelectedIndex = -1;

    if (!qjItems.length) {
      elQuickJump.innerHTML = `
        <div class="qj-header"><span>Không tìm thấy kết quả cho "${escapeHtml(q)}"</span><span>${ms} ms</span></div>
        <div style="padding:12px 14px;font-size:12.5px;color:var(--text-muted)">Thử rút gọn từ khóa, gõ không dấu hoặc tìm theo số hiệu (VD: 40/2026, 2161, ty le an toan von).</div>`;
      elQuickJump.classList.remove("hidden");
      return;
    }

    const rows = qjItems.map((r, i) => `
      <button type="button" class="qj-item" data-qj-idx="${i}" data-doc-id="${r.id}" data-article="${escapeHtml(r.topArticle)}">
        <div class="qj-item-top">
          <span class="qj-group">${escapeHtml(r.group)}</span>
          ${r.vbhn ? `<span class="qj-badge vbhn">VBHN</span>` : ""}
          ${r.upcoming ? `<span class="qj-badge upcoming">Sắp HL ${escapeHtml(r.eff)}</span>` : ""}
        </div>
        <div class="qj-title">${escapeHtml(r.title)}</div>
        ${r.topArticle ? `<div class="qj-article">↳ ${escapeHtml(r.topArticle)}</div>` : ""}
      </button>`).join("");

    elQuickJump.innerHTML = `
      <div class="qj-header">
        <span>Gợi ý nhanh (${results.length} văn bản khớp)</span>
        <span class="tabular-nums">${ms} ms</span>
      </div>
      ${rows}
      <button type="button" class="qj-footer" id="btnQjSeeAll">
        <span>Xem toàn bộ ${results.length} kết quả chi tiết kèm bộ lọc</span>
        <span>Enter ↵</span>
      </button>`;
    elQuickJump.classList.remove("hidden");
  }

  function updateQjSelection() {
    elQuickJump.querySelectorAll(".qj-item").forEach((el, idx) => {
      el.classList.toggle("selected", idx === qjSelectedIndex);
    });
  }

  // ==================== FULL SEARCH VIEW & FILTERING ====================
  async function openFullSearchView(rawQuery) {
    closeQuickJump();
    const q = (rawQuery || "").trim();
    elClearSearch.classList.toggle("hidden", !q);
    if (q.length < 2) {
      elSearchView.classList.add("hidden");
      elReaderView.classList.remove("hidden");
      return;
    }

    elReaderView.classList.add("hidden");
    if (elUpdatesView) elUpdatesView.classList.add("hidden");
    if (elBtnOpenUpdates) elBtnOpenUpdates.classList.remove("active");
    elSearchView.classList.remove("hidden");
    elMainArea.scrollTop = 0;

    if (!window.EBOOK_SEARCH_INDEX) {
      elSearchSummary.textContent = `Đang tìm "${q}"...`;
      elSearchHint.textContent = "Đang nạp chỉ mục toàn văn lần đầu (chỉ tải 1 lần trong phiên)...";
      elSearchResults.innerHTML = `<div class="loading-box">Đang nạp dữ liệu tìm kiếm toàn văn...</div>`;
      try {
        await ensureSearchIndexLoaded();
      } catch (err) {
        elSearchResults.innerHTML = `<div class="notice-box">${escapeHtml(err.message)}</div>`;
        return;
      }
    }

    const t0 = performance.now();
    lastSearchResults = executeSearch(q);
    const ms = Math.max(1, Math.round(performance.now() - t0));
    lastSearchQuery = q;
    activeFilterType = "all";
    activeFilterGroup = "all";

    const docTotal = ensureSearchNorm().filter((e) => e.id !== "intro").length;
    elSearchHint.textContent = `Tra cứu toàn văn ${docTotal} văn bản trong ${ms} ms • Bấm trực tiếp vào Điều để nhảy tới đúng vị trí`;
    renderSearchFiltersAndList();
  }

  async function openBrowseFilterView(typeFilter, headingText, groupFilter) {
    closeQuickJump();
    elReaderView.classList.add("hidden");
    if (elUpdatesView) elUpdatesView.classList.add("hidden");
    if (elBtnOpenUpdates) elBtnOpenUpdates.classList.remove("active");
    elSearchView.classList.remove("hidden");
    elMainArea.scrollTop = 0;

    if (!window.EBOOK_SEARCH_INDEX) {
      elSearchSummary.textContent = headingText || "Danh mục văn bản";
      elSearchHint.textContent = "Đang nạp dữ liệu văn bản...";
      elSearchResults.innerHTML = `<div class="loading-box">Đang nạp danh mục văn bản...</div>`;
      try {
        await ensureSearchIndexLoaded();
      } catch (err) {
        elSearchResults.innerHTML = `<div class="notice-box">${escapeHtml(err.message)}</div>`;
        return;
      }
    }

    const index = ensureSearchNorm();
    lastSearchQuery = "";
    lastSearchResults = index
      .filter((e) => e.id !== "intro")
      .map((e) => ({
        id: e.id,
        title: e.title,
        group: e.group,
        vbhn: e.vbhn,
        summary: e.summary,
        upcoming: e.upcoming,
        eff: e.eff,
        hits: 0,
        topArticle: "",
        snippets: [{ article: "", html: escapeHtml(e.text.slice(0, 220).replace(/\n+/g, " ")) + "..." }],
      }));
    activeFilterType = typeFilter || "all";
    activeFilterGroup = groupFilter || "all";

    elSearchHint.textContent = headingText || "Danh mục văn bản theo bộ lọc";
    renderSearchFiltersAndList();
  }

  function renderSearchFiltersAndList() {
    // Counts for type pills (respecting group filter)
    const byGroup = activeFilterGroup === "all"
      ? lastSearchResults
      : lastSearchResults.filter((r) => r.group === activeFilterGroup);

    const cntAll = byGroup.length;
    const cntVbhn = byGroup.filter((r) => r.vbhn).length;
    const cntUp = byGroup.filter((r) => r.upcoming).length;
    const cntSum = byGroup.filter((r) => r.summary).length;

    elSearchTypePills.innerHTML = [
      ["all", "Tất cả", cntAll],
      ["vbhn", "Văn bản hợp nhất (VBHN)", cntVbhn],
      ["upcoming", "Sắp có hiệu lực", cntUp],
      ["summary", "Bản tóm tắt", cntSum],
    ].map(([k, lbl, c]) =>
      `<button type="button" class="filter-pill ${activeFilterType === k ? "active" : ""}" data-type="${k}">${lbl}<span class="fp-cnt">(${c})</span></button>`
    ).join("");

    // Group pills (respecting type filter)
    const byType = lastSearchResults.filter((r) => {
      if (activeFilterType === "vbhn") return r.vbhn;
      if (activeFilterType === "upcoming") return r.upcoming;
      if (activeFilterType === "summary") return r.summary;
      return true;
    });

    const grpCounts = new Map();
    for (const r of byType) {
      if (!r.group) continue;
      grpCounts.set(r.group, (grpCounts.get(r.group) || 0) + 1);
    }

    const grpPills = [`<button type="button" class="filter-pill ${activeFilterGroup === "all" ? "active" : ""}" data-group="all">Tất cả chuyên đề<span class="fp-cnt">(${byType.length})</span></button>`];
    for (const [g, c] of grpCounts.entries()) {
      const shortG = g.length > 34 ? g.slice(0, 34) + "…" : g;
      grpPills.push(`<button type="button" class="filter-pill ${activeFilterGroup === g ? "active" : ""}" data-group="${escapeHtml(g)}" title="${escapeHtml(g)}">${escapeHtml(shortG)}<span class="fp-cnt">(${c})</span></button>`);
    }
    elSearchGroupPills.innerHTML = grpPills.join("");

    // Final filtered list
    const filtered = byType.filter((r) => activeFilterGroup === "all" || r.group === activeFilterGroup);

    elSearchSummary.textContent = lastSearchQuery
      ? `Tìm thấy ${filtered.length} văn bản cho "${lastSearchQuery}"`
      : `Hiển thị ${filtered.length} văn bản`;

    if (!filtered.length) {
      elSearchResults.innerHTML = `<div class="notice-box">Không có văn bản nào khớp với từ khóa và bộ lọc hiện tại.</div>`;
      return;
    }

    elSearchResults.innerHTML = filtered.slice(0, 120).map((r) => {
      const snipsHtml = r.snippets.map((sn) => `
        <div class="snippet-block" data-doc-id="${r.id}" data-query="${escapeHtml(lastSearchQuery)}" data-article="${escapeHtml(sn.article)}">
          ${sn.article ? `<div class="snippet-article-tag">↳ ${escapeHtml(sn.article)}</div>` : ""}
          <div class="snippet-text">${sn.html}</div>
        </div>`).join("");

      return `
        <div class="search-card">
          <div class="search-card-meta">
            <span class="search-card-group">${escapeHtml(r.group)}</span>
            ${r.vbhn ? `<span class="qj-badge vbhn">VBHN</span>` : ""}
            ${r.upcoming ? `<span class="qj-badge upcoming">Sắp có hiệu lực (${escapeHtml(r.eff)})</span>` : ""}
            ${r.hits ? `<span class="search-card-hits">${r.hits >= 99 ? "99+" : r.hits} lần khớp</span>` : ""}
          </div>
          <div class="search-card-title" data-doc-id="${r.id}" data-query="${escapeHtml(lastSearchQuery)}" data-article="${escapeHtml(r.topArticle)}">${escapeHtml(r.title)}</div>
          <div class="search-snippets">${snipsHtml}</div>
        </div>`;
    }).join("");
  }

  function closeMobileSidebar() {
    elSidebar.classList.remove("mobile-open");
    elOutlineSidebar.classList.remove("mobile-open");
    elBackdrop.classList.add("hidden");
  }

  // ==================== EVENT BINDINGS ====================
  function initEvents() {
    $("btnToggleSidebar").addEventListener("click", () => {
      if (window.innerWidth <= 860) {
        elOutlineSidebar.classList.remove("mobile-open");
        const open = elSidebar.classList.toggle("mobile-open");
        elBackdrop.classList.toggle("hidden", !open);
      } else {
        elSidebar.classList.toggle("collapsed");
      }
    });
    elBackdrop.addEventListener("click", closeMobileSidebar);

    $("btnToggleOutline").addEventListener("click", () => {
      if (window.innerWidth <= 1180) {
        elSidebar.classList.remove("mobile-open");
        const open = elOutlineSidebar.classList.toggle("mobile-open");
        elBackdrop.classList.toggle("hidden", !open);
      } else {
        elOutlineSidebar.classList.toggle("collapsed");
      }
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        (btn.dataset.tab === "toc" ? $("tabToc") : $("tabSaved")).classList.add("active");
      });
    });

    elTocTree.addEventListener("click", (e) => {
      const gh = e.target.closest(".toc-group-header");
      if (gh) { gh.parentElement.classList.toggle("open"); return; }
      const item = e.target.closest(".toc-item[data-doc-id]");
      if (item) openDoc(item.dataset.docId);
    });

    const handleSavedClick = (e) => {
      const btn = e.target.closest(".toc-item[data-doc-id]");
      if (btn) openDoc(btn.dataset.docId);
    };
    elBookmarkList.addEventListener("click", handleSavedClick);
    elRecentList.addEventListener("click", handleSavedClick);

    elTocFilter.addEventListener("input", () => renderToc(elTocFilter.value));
    $("btnExpandAll").addEventListener("click", () => {
      elTocTree.querySelectorAll(".toc-group").forEach((g) => g.classList.add("open"));
    });
    $("btnCollapseAll").addEventListener("click", () => {
      elTocTree.querySelectorAll(".toc-group").forEach((g) => g.classList.remove("open"));
    });

    elOutlineList.addEventListener("click", (e) => {
      const btn = e.target.closest(".outline-item[data-anchor]");
      if (!btn) return;
      setActiveOutlineItem(btn.dataset.anchor, false);
      if (window.innerWidth <= 1180) closeMobileSidebar();
      const target = document.getElementById(btn.dataset.anchor);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    elPrevDoc.addEventListener("click", () => { if (elPrevDoc.dataset.docId) openDoc(elPrevDoc.dataset.docId); });
    elNextDoc.addEventListener("click", () => { if (elNextDoc.dataset.docId) openDoc(elNextDoc.dataset.docId); });

    // Topbar Instant Search + Quick-Jump Keyboard Nav
    let searchTimer = null;
    elGlobalSearch.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => renderQuickJump(elGlobalSearch.value), 90);
    });
    elGlobalSearch.addEventListener("focus", () => {
      ensureSearchIndexLoaded().catch(() => {});
      if (elGlobalSearch.value.trim().length >= 2) renderQuickJump(elGlobalSearch.value);
    });
    elGlobalSearch.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && qjItems.length) {
        e.preventDefault();
        qjSelectedIndex = (qjSelectedIndex + 1) % qjItems.length;
        updateQjSelection();
      } else if (e.key === "ArrowUp" && qjItems.length) {
        e.preventDefault();
        qjSelectedIndex = (qjSelectedIndex - 1 + qjItems.length) % qjItems.length;
        updateQjSelection();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (qjSelectedIndex >= 0 && qjItems[qjSelectedIndex]) {
          const item = qjItems[qjSelectedIndex];
          openDoc(item.id, elGlobalSearch.value.trim(), item.topArticle);
        } else {
          openFullSearchView(elGlobalSearch.value);
        }
      } else if (e.key === "Escape") {
        closeQuickJump();
      }
    });

    elQuickJump.addEventListener("click", (e) => {
      const seeAll = e.target.closest("#btnQjSeeAll");
      if (seeAll) { openFullSearchView(elGlobalSearch.value); return; }
      const item = e.target.closest(".qj-item");
      if (item) openDoc(item.dataset.docId, elGlobalSearch.value.trim(), item.dataset.article);
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".topbar-search")) closeQuickJump();
    });

    elClearSearch.addEventListener("click", () => {
      elGlobalSearch.value = "";
      elClearSearch.classList.add("hidden");
      closeQuickJump();
      elSearchView.classList.add("hidden");
      elReaderView.classList.remove("hidden");
      elGlobalSearch.focus();
    });

    $("btnCloseSearch").addEventListener("click", () => {
      elSearchView.classList.add("hidden");
      elReaderView.classList.remove("hidden");
    });

    // Search Filter Pill Clicks
    elSearchTypePills.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-pill");
      if (!btn) return;
      activeFilterType = btn.dataset.type;
      renderSearchFiltersAndList();
    });
    elSearchGroupPills.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-pill");
      if (!btn) return;
      activeFilterGroup = btn.dataset.group;
      renderSearchFiltersAndList();
    });

    // Search Result Card / Snippet Click -> Jump directly to Article!
    elSearchResults.addEventListener("click", (e) => {
      const target = e.target.closest("[data-doc-id]");
      if (target) {
        openDoc(target.dataset.docId, target.dataset.query || "", target.dataset.article || "");
      }
    });

    // Find in doc
    $("btnFindInDoc").addEventListener("click", () => {
      elFindBar.classList.remove("hidden");
      elFindInput.focus();
      elFindInput.select();
    });
    let findTimer = null;
    elFindInput.addEventListener("input", () => {
      clearTimeout(findTimer);
      findTimer = setTimeout(() => highlightInDoc(elFindInput.value), 140);
    });
    elFindInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); focusMatch(e.shiftKey ? findIndex - 1 : findIndex + 1); }
      else if (e.key === "Escape") { elFindBar.classList.add("hidden"); clearHighlights(); }
    });
    $("btnFindPrev").addEventListener("click", () => focusMatch(findIndex - 1));
    $("btnFindNext").addEventListener("click", () => focusMatch(findIndex + 1));
    $("btnFindClose").addEventListener("click", () => { elFindBar.classList.add("hidden"); clearHighlights(); });

    // Bookmark & Print
    elBookmarkBtn.addEventListener("click", () => {
      if (!currentDocId) return;
      let bms = getBookmarks();
      bms = bms.includes(currentDocId) ? bms.filter((id) => id !== currentDocId) : [currentDocId, ...bms];
      setBookmarks(bms);
      renderSavedLists();
    });
    $("btnPrint").addEventListener("click", () => window.print());

    // Font & Theme
    $("btnFontDec").addEventListener("click", () => { fontSize = Math.max(13, fontSize - 1); applyPrefs(); });
    $("btnFontInc").addEventListener("click", () => { fontSize = Math.min(24, fontSize + 1); applyPrefs(); });
    document.querySelectorAll(".theme-btn").forEach((btn) => {
      btn.addEventListener("click", () => { theme = btn.dataset.themeVal; applyPrefs(); });
    });

    // Home brand click
    const goHome = () => { if (DATA.docs.length) openDoc(DATA.docs[0].id); };
    $("btnHome").addEventListener("click", goHome);
    $("btnHome").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goHome(); } });

    // In-document footnote / anchor links (#fn-1, #_ftn1, #_ftnref1...)
    elDocContent.addEventListener("click", (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      const targetId = decodeURIComponent(a.getAttribute("href").slice(1));
      if (!targetId) return;
      let target = document.getElementById(targetId);
      if (!target) {
        try {
          target = elDocContent.querySelector(`[name="${CSS.escape(targetId)}"]`);
        } catch {}
      }
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      const flashEl = target.closest("p, div, tr") || target;
      flashEl.classList.remove("article-flash");
      void flashEl.offsetWidth;
      flashEl.classList.add("article-flash");
    });

    // Cross-reference Tooltip / Popover & Navigation
    initXrefPopoverEvents();

    // Back to top + Outline Scroll-Spy
    elMainArea.addEventListener("scroll", () => {
      elBackToTop.classList.toggle("hidden", elMainArea.scrollTop < 360);
      if (!scrollSpyRaf) {
        scrollSpyRaf = requestAnimationFrame(() => {
          scrollSpyRaf = null;
          updateOutlineScrollSpy();
        });
      }
    });
    elBackToTop.addEventListener("click", () => elMainArea.scrollTo({ top: 0, behavior: "smooth" }));

    // Floating Quick Message FAB & Modal
    const elMsgModal = $("msgModal");
    function openMsgModal() {
      if (!elMsgModal) return;
      elMsgModal.classList.remove("hidden");
      const nameInp = $("cfName");
      if (nameInp) setTimeout(() => nameInp.focus(), 40);
    }
    function closeMsgModal() {
      if (elMsgModal) elMsgModal.classList.add("hidden");
    }
    window.openMsgModal = openMsgModal;

    const btnQuickMsg = $("btnQuickMsg");
    if (btnQuickMsg) btnQuickMsg.addEventListener("click", openMsgModal);
    const btnCloseMsg = $("btnCloseMsgModal");
    if (btnCloseMsg) btnCloseMsg.addEventListener("click", closeMsgModal);
    const msgBackdrop = $("msgModalBackdrop");
    if (msgBackdrop) msgBackdrop.addEventListener("click", closeMsgModal);

    const ALLOWED_EXTS = new Set(["pdf", "doc", "docx", "xls", "xlsx", "txt", "md", "png", "jpg", "jpeg"]);
    const DANGEROUS_EXT_RE = /\.(exe|dll|bat|cmd|ps1|vbs|vbe|js|jse|wsf|wsh|msi|msp|scr|pif|com|hta|html|htm|svg|php|py|sh|jar|apk|docm|xlsm|pptm|zip|rar|7z)(\.|$)/i;
    const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

    function validateClientFile(file) {
      if (!file) return null;
      const name = file.name || "";
      if (DANGEROUS_EXT_RE.test(name)) {
        return "Tệp bị chặn vì chứa định dạng không an toàn (file thực thi, macro, HTML/SVG hoặc file nén).";
      }
      const dot = name.lastIndexOf(".");
      const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
      if (!ALLOWED_EXTS.has(ext)) {
        return "Chỉ cho phép tải lên: PDF, DOC, DOCX, XLS, XLSX, TXT, MD, PNG, JPG.";
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return "Tệp vượt quá giới hạn tối đa 10 MB.";
      }
      return null;
    }

    function readFileAsBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || "");
          const comma = res.indexOf(",");
          resolve(comma >= 0 ? res.slice(comma + 1) : res);
        };
        reader.onerror = () => reject(new Error("Không đọc được tệp đính kèm."));
        reader.readAsDataURL(file);
      });
    }

    async function loadCommunityFeed() {
      const listEl = $("communityFeedList");
      if (!listEl) return;
      if (!CONTRIB_SCRIPT_URL) {
        listEl.innerHTML = `<div class="cf-empty">Chưa gắn URL Google Apps Script (tài khoản Drive <strong>qtdyentho</strong>). Sau khi triển khai Web App và gắn link, các đóng góp đã che SĐT &amp; che tên sẽ tự động hiển thị tại đây.</div>`;
        return;
      }
      try {
        const res = await fetch(CONTRIB_SCRIPT_URL + "?t=" + Date.now());
        const data = await res.json();
        if (!data || !data.ok || !Array.isArray(data.items) || !data.items.length) {
          listEl.innerHTML = `<div class="cf-empty">Chưa có đóng góp nào được hiển thị. Hãy là người đầu tiên chia sẻ tài liệu!</div>`;
          return;
        }
        listEl.innerHTML = data.items.map((it) => `
          <div class="cf-item">
            <div class="cf-item-top">
              <div class="cf-item-who">${escapeHtml(it.name)} &bull; <span class="cf-item-org">${escapeHtml(it.org)}</span></div>
              <div class="cf-item-meta">
                ${it.hasFile ? `<span class="cf-item-badge">Có đính kèm</span>` : ""}
                <span class="cf-item-badge">${escapeHtml(it.type)}</span>
                <span class="tabular-nums">${escapeHtml(it.time)}</span>
              </div>
            </div>
            <p class="cf-item-msg">${escapeHtml(it.message)}</p>
          </div>`).join("");
      } catch {
        listEl.innerHTML = `<div class="cf-empty">Không tải được danh sách đóng góp lúc này.</div>`;
      }
    }
    window.loadCommunityFeed = loadCommunityFeed;

    function isValidContactClient(contact) {
      const s = String(contact || "").trim();
      if (!s) return true;
      const digits = s.replace(/[\s.\-()]/g, "");
      const isPhone = /^(?:\+?84|0)(?:[35789]\d{8}|2\d{8,9})$/.test(digits);
      const isEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(s);
      return isPhone || isEmail;
    }

    const contribForm = $("contribForm");
    if (contribForm) {
      const cfFileEl = $("cfFile");
      if (cfFileEl) {
        cfFileEl.addEventListener("change", () => {
          const statusEl = $("cfStatus");
          const err = validateClientFile(cfFileEl.files && cfFileEl.files[0]);
          if (err) {
            statusEl.className = "contrib-status error";
            statusEl.textContent = err;
            cfFileEl.value = "";
          } else if (statusEl) {
            statusEl.textContent = "";
          }
        });
      }

      contribForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = ($("cfName").value || "").trim();
        const org = ($("cfOrg") ? $("cfOrg").value : "").trim();
        const contact = ($("cfContact").value || "").trim();
        const type = ($("cfType").value || "").trim();
        const msg = ($("cfMessage").value || "").trim();
        const file = cfFileEl && cfFileEl.files ? cfFileEl.files[0] : null;
        const statusEl = $("cfStatus");
        const submitBtn = $("cfSubmitBtn");
        if (!name || !org || !msg) {
          statusEl.className = "contrib-status error";
          statusEl.textContent = "Vui lòng nhập đầy đủ Họ tên, Tên Quỹ / Đơn vị và Nội dung.";
          return;
        }

        if (!isValidContactClient(contact)) {
          statusEl.className = "contrib-status error";
          statusEl.textContent = "SĐT hoặc Email chưa đúng định dạng (hoặc để trống).";
          return;
        }

        const fileErr = validateClientFile(file);
        if (fileErr) {
          statusEl.className = "contrib-status error";
          statusEl.textContent = fileErr;
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = file ? "Đang tải tệp..." : "Đang gửi...";
        statusEl.className = "contrib-status";
        statusEl.textContent = "";

        const fallbackMailto = () => {
          const subject = encodeURIComponent(`[Đóng góp QTDND] ${type} - ${org}`);
          const body = encodeURIComponent(`Họ tên: ${name}\nĐơn vị: ${org}\nLiên hệ: ${contact}\nLoại tài liệu: ${type}\n\nNội dung:\n${msg}`);
          window.location.href = `mailto:ducanht@gmail.com?subject=${subject}&body=${body}`;
          statusEl.className = "contrib-status error";
          statusEl.textContent = "Đang mở Email để hoàn tất (hoặc nhắn Zalo 0965.122.111).";
        };

        if (CONTRIB_SCRIPT_URL) {
          try {
            let filePayload = null;
            if (file) {
              const base64 = await readFileAsBase64(file);
              filePayload = { name: file.name, mime: file.type, base64 };
            }
            const res = await fetch(CONTRIB_SCRIPT_URL, {
              method: "POST",
              redirect: "follow",
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify({ name, org, contact, type, message: msg, file: filePayload }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.ok) {
              statusEl.textContent = "Đã lưu an toàn & hiển thị thành công!";
              contribForm.reset();
              if (window.loadCommunityFeed) window.loadCommunityFeed();
              setTimeout(closeMsgModal, 1400);
            } else {
              statusEl.className = "contrib-status error";
              statusEl.textContent = (data && data.error) || "Gửi không thành công, vui lòng thử lại.";
            }
          } catch {
            statusEl.className = "contrib-status error";
            statusEl.textContent = "Lỗi kết nối máy chủ Google Sheets, vui lòng thử lại.";
          } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "Gửi ngay";
          }
          return;
        }

        if (location.protocol === "file:") {
          fallbackMailto();
          submitBtn.disabled = false;
          submitBtn.textContent = "Gửi ngay";
          return;
        }

        try {
          const res = await fetch("https://formsubmit.co/ajax/ducanht@gmail.com", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              _subject: `[Cổng VBPL QTDND] ${type} từ ${org}`,
              _template: "table",
              "Họ tên": name,
              "Tên Quỹ / Đơn vị": org,
              "Liên hệ (SĐT/Zalo/Email)": contact,
              "Loại tài liệu": type,
              "Nội dung / Link tài liệu": msg,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (res.ok && (data.success === "true" || data.success === true)) {
            statusEl.textContent = "Đã gửi thành công! Cảm ơn anh/chị đã đóng góp.";
            contribForm.reset();
            setTimeout(closeMsgModal, 1800);
          } else {
            fallbackMailto();
          }
        } catch {
          fallbackMailto();
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = "Gửi ngay";
        }
      });
    }

    // Global keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        elGlobalSearch.focus();
        elGlobalSearch.select();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && !elReaderView.classList.contains("hidden") && currentDocId !== "intro") {
        e.preventDefault();
        elFindBar.classList.remove("hidden");
        elFindInput.focus();
        elFindInput.select();
      }
    });

    window.addEventListener("hashchange", () => {
      if (location.hash === "#updates") {
        openUpdatesView();
        return;
      }
      const m = location.hash.match(/^#doc=(.+)$/);
      if (m && m[1] !== currentDocId) openDoc(m[1]);
    });

    if (elBtnOpenUpdates) {
      elBtnOpenUpdates.addEventListener("click", () => openUpdatesView("all"));
    }
    const btnCloseUpd = $("btnCloseUpdates");
    if (btnCloseUpd) {
      btnCloseUpd.addEventListener("click", () => openDoc(currentDocId || (DATA.docs[0] && DATA.docs[0].id)));
    }
    const btnUpdContrib = $("btnUpdatesContribute");
    if (btnUpdContrib) {
      btnUpdContrib.addEventListener("click", () => {
        if (window.openMsgModal) window.openMsgModal();
      });
    }
    const updPills = $("updatesTypePills");
    if (updPills) {
      updPills.addEventListener("click", (e) => {
        const b = e.target.closest(".filter-pill[data-upd-type]");
        if (!b) return;
        activeUpdatesFilter = b.dataset.updType;
        renderUpdatesView();
      });
    }
    const updFilterInp = $("updatesFilterInput");
    if (updFilterInp) {
      updFilterInp.addEventListener("input", () => {
        updatesFilterQuery = updFilterInp.value || "";
        renderUpdatesView();
      });
    }
    const updTimeline = $("updatesTimeline");
    if (updTimeline) {
      updTimeline.addEventListener("click", (e) => {
        const link = e.target.closest("[data-upd-doc-id]");
        if (link && link.dataset.updDocId) {
          openDoc(link.dataset.updDocId);
        }
      });
    }
  }

  // ==================== UPDATES / CHANGELOG VIEW (#updates) ====================
  function getUpdatesList() {
    return Array.isArray(window.EBOOK_UPDATES) ? window.EBOOK_UPDATES : [];
  }

  function updateSidebarUpdatesBadge() {
    const badge = $("tocUpdatesBadge");
    const list = getUpdatesList();
    if (!badge || !list.length) return;
    const d = String(list[0].date || "");
    badge.textContent = d.length >= 5 ? d.slice(0, 5) : d;
  }

  async function loadUpdatesCommunityFeed() {
    const box = $("updatesCommunityBox");
    const listEl = $("updatesCommunityList");
    if (!box || !listEl) return;
    const show = activeUpdatesFilter === "all" || activeUpdatesFilter === "community";
    box.classList.toggle("hidden", !show);
    if (!show) return;
    if (!CONTRIB_SCRIPT_URL) {
      listEl.innerHTML = `<div class="cf-empty">Chưa kết nối nguồn đóng góp trực tuyến.</div>`;
      return;
    }
    try {
      const res = await fetch(CONTRIB_SCRIPT_URL + "?t=" + Date.now());
      const data = await res.json();
      if (!data || !data.ok || !Array.isArray(data.items) || !data.items.length) {
        listEl.innerHTML = `<div class="cf-empty">Hiện chưa có đóng góp mới nào đang chờ biên tập. Mời anh/chị chia sẻ tài liệu qua nút "+ Đóng góp tài liệu".</div>`;
        return;
      }
      listEl.innerHTML = data.items.map((it) => `
        <div class="cf-item">
          <div class="cf-item-top">
            <div class="cf-item-who">${escapeHtml(it.name)} &bull; <span class="cf-item-org">${escapeHtml(it.org)}</span></div>
            <div class="cf-item-meta">
              ${it.hasFile ? `<span class="cf-item-badge">Có đính kèm</span>` : ""}
              <span class="cf-item-badge">${escapeHtml(it.type)}</span>
              <span class="tabular-nums">${escapeHtml(it.time)}</span>
            </div>
          </div>
          <p class="cf-item-msg">${escapeHtml(it.message)}</p>
        </div>`).join("");
    } catch {
      listEl.innerHTML = `<div class="cf-empty">Không tải được danh sách đóng góp lúc này.</div>`;
    }
  }

  function renderUpdatesView() {
    const list = getUpdatesList();
    const kpiEl = $("updatesKpiGrid");
    const pillsEl = $("updatesTypePills");
    const tlEl = $("updatesTimeline");
    if (!tlEl) return;

    const legalDocsCount = list
      .filter((u) => u.sourceType === "legal")
      .reduce((sum, u) => sum + (Array.isArray(u.items) ? u.items.filter((i) => i.action !== "remove").length : 0), 0);
    const commDocsCount = list
      .filter((u) => u.sourceType === "community")
      .reduce((sum, u) => sum + (Array.isArray(u.items) ? u.items.filter((i) => i.action !== "remove").length : 0), 0);
    const latestDate = list.length ? list[0].date : "—";

    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="upd-kpi-card"><div class="upd-kpi-num tabular-nums">${list.length}</div><div class="upd-kpi-label">Đợt cập nhật</div></div>
        <div class="upd-kpi-card emerald"><div class="upd-kpi-num tabular-nums">${legalDocsCount}</div><div class="upd-kpi-label">VB quy định pháp luật</div></div>
        <div class="upd-kpi-card amber"><div class="upd-kpi-num tabular-nums">${commDocsCount}</div><div class="upd-kpi-label">Tổ chức / cá nhân đóng góp</div></div>
        <div class="upd-kpi-card"><div class="upd-kpi-num tabular-nums" style="font-size:20px;">${escapeHtml(latestDate)}</div><div class="upd-kpi-label">Cập nhật gần nhất</div></div>`;
    }

    const cntAll = list.length;
    const cntLegal = list.filter((u) => u.sourceType === "legal").length;
    const cntComm = list.filter((u) => u.sourceType === "community").length;
    const cntSys = list.filter((u) => u.sourceType === "system").length;

    if (pillsEl) {
      pillsEl.innerHTML = [
        ["all", "Tất cả", cntAll],
        ["legal", "Quy định pháp luật", cntLegal],
        ["community", "Tổ chức / Cá nhân đóng góp", cntComm],
        ["system", "Nâng cấp hệ thống", cntSys],
      ].map(([k, lbl, c]) =>
        `<button type="button" class="filter-pill ${activeUpdatesFilter === k ? "active" : ""}" data-upd-type="${k}">${lbl}<span class="fp-cnt">(${c})</span></button>`
      ).join("");
    }

    const qNorm = stripAccents(updatesFilterQuery).trim();
    const filtered = list.filter((u) => {
      if (activeUpdatesFilter !== "all" && u.sourceType !== activeUpdatesFilter) return false;
      if (!qNorm) return true;
      const contribStr = u.contributor ? `${u.contributor.name || ""} ${u.contributor.org || ""}` : "";
      const itemsStr = (u.items || []).map((i) => `${i.code || ""} ${i.label || ""} ${i.note || ""}`).join(" ");
      return stripAccents(`${u.date} ${u.title} ${u.summary} ${contribStr} ${itemsStr}`).includes(qNorm);
    });

    if (!filtered.length) {
      tlEl.innerHTML = activeUpdatesFilter === "community"
        ? `<div class="notice-box">Chưa có văn bản đóng góp nào được biên tập vào kho trong bộ lọc này. Hãy xem mục <strong>Đóng góp mới gửi gần đây</strong> ngay bên dưới hoặc nhấn <strong>+ Đóng góp tài liệu</strong> để chia sẻ.</div>`
        : `<div class="notice-box">Không tìm thấy đợt cập nhật nào phù hợp với từ khóa hiện tại.</div>`;
    } else {
      const TYPE_LABEL = {
        legal: "Quy định pháp luật",
        community: "Tổ chức / Cá nhân đóng góp",
        system: "Nâng cấp hệ thống",
      };
      const ACTION_LABEL = {
        add: "Mới",
        replace: "Thay thế VBHN",
        update: "Cập nhật",
        remove: "Gỡ bản cũ",
      };

      tlEl.innerHTML = filtered.map((u) => {
        const contribHtml = u.contributor
          ? `<div class="upd-contrib">Nguồn đóng góp: <strong>${escapeHtml(u.contributor.name || "Ẩn danh")}</strong>${u.contributor.org ? ` &bull; ${escapeHtml(u.contributor.org)}` : ""}</div>`
          : "";
        const itemsHtml = (u.items || []).map((it) => {
          const exists = it.docId && Boolean(getDocMeta(it.docId));
          const act = ACTION_LABEL[it.action] || "Cập nhật";
          const codeHtml = it.code ? `<span class="upd-item-code">${escapeHtml(it.code)}</span>` : "";
          const labelHtml = exists
            ? `<button type="button" class="upd-doc-link" data-upd-doc-id="${escapeHtml(it.docId)}">${escapeHtml(it.label)}</button>`
            : `<span class="upd-doc-text">${escapeHtml(it.label)}</span>`;
          const noteHtml = it.note ? `<span class="upd-item-note">— ${escapeHtml(it.note)}</span>` : "";
          return `
            <li class="upd-doc-row">
              <span class="upd-action-tag ${escapeHtml(it.action || "update")}">${act}</span>
              <div class="upd-doc-info">${codeHtml}${labelHtml}${noteHtml}</div>
            </li>`;
        }).join("");

        return `
          <article class="upd-card ${escapeHtml(u.sourceType || "legal")}">
            <div class="upd-card-top">
              <span class="upd-date tabular-nums">${escapeHtml(u.date)}</span>
              <span class="upd-badge ${escapeHtml(u.sourceType || "legal")}">${TYPE_LABEL[u.sourceType] || "Cập nhật"}</span>
            </div>
            <h3 class="upd-card-title">${escapeHtml(u.title)}</h3>
            ${contribHtml}
            ${u.summary ? `<p class="upd-card-summary">${escapeHtml(u.summary)}</p>` : ""}
            ${itemsHtml ? `<ul class="upd-doc-list">${itemsHtml}</ul>` : ""}
          </article>`;
      }).join("");
    }

    loadUpdatesCommunityFeed();
  }

  function openUpdatesView(initialFilter) {
    closeQuickJump();
    closeMobileSidebar();
    if (initialFilter) activeUpdatesFilter = initialFilter;
    elReaderView.classList.add("hidden");
    elSearchView.classList.add("hidden");
    if (elUpdatesView) elUpdatesView.classList.remove("hidden");
    document.querySelectorAll(".toc-item").forEach((el) => el.classList.remove("active"));
    if (elBtnOpenUpdates) elBtnOpenUpdates.classList.add("active");
    elMainArea.scrollTop = 0;
    if (location.hash !== "#updates") {
      history.replaceState(null, "", "#updates");
    }
    renderUpdatesView();
  }

  // Bootstrap
  applyPrefs();
  renderToc("");
  updateSidebarUpdatesBadge();
  renderSavedLists();
  initEvents();

  const hashMatch = location.hash.match(/^#doc=(.+)$/);
  if (location.hash === "#updates") {
    openUpdatesView("all");
  } else if (hashMatch && getDocMeta(hashMatch[1])) {
    openDoc(hashMatch[1]);
  } else if (DATA.docs.length) {
    openDoc(DATA.docs[0].id);
  }
})();
