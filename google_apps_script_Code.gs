/**
 * Google Apps Script – Cổng Tra cứu Văn bản Pháp luật QTDND
 * Tài khoản lưu trữ: Google Drive (Private Sheet + Private Folder)
 * Bảo mật tệp đính kèm: Whitelist đuôi file + Chặn file macro/thực thi + Kiểm tra Magic Bytes + Giới hạn 10 MB.
 *
 * Hướng dẫn triển khai:
 * 1. Tạo 1 Google Sheet mới trên Drive (để Private).
 * 2. Vào Tiện ích mở rộng (Extensions) -> Apps Script.
 * 3. Dán toàn bộ code này vào Code.gs và Lưu (Ctrl+S).
 * 4. Bấm Triển khai (Deploy) -> Tùy chọn triển khai mới (New deployment):
 *    - Loại: Ứng dụng web (Web app)
 *    - Thực thi dưới dạng (Execute as): Tôi (Me)
 *    - Ai có quyền truy cập (Who has access): Bất kỳ ai (Anyone)
 * 5. Cấp quyền Sheet + Drive -> Copy URL Web App gắn vào app.js.
 */

const SHEET_NAME = "DongGop";
const DRIVE_FOLDER_ID = "1qkSfjqWudbAOGm1iJ6srv_19-OdeT18w";
const DRIVE_FOLDER_NAME = "VBPL Receis";
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const HEADERS = [
  "Thời gian",
  "Họ tên",
  "Tên Quỹ / Đơn vị",
  "SĐT / Email (Bảo mật)",
  "Loại tài liệu",
  "Nội dung",
  "Tệp đính kèm (Private Drive)",
  "Trạng thái",
];

// Whitelist nghiêm ngặt (chặn hoàn toàn .exe, .bat, .ps1, .js, .html, .svg, .zip, .docm, .xlsm...)
const ALLOWED_EXT_MIME = {
  pdf: ["application/pdf"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xls: ["application/vnd.ms-excel"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  txt: ["text/plain"],
  md: ["text/markdown", "text/plain", "text/x-markdown", ""],
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
};

const DANGEROUS_TOKENS = /\.(exe|dll|bat|cmd|ps1|vbs|vbe|js|jse|wsf|wsh|msi|msp|scr|pif|com|hta|html|htm|svg|php|py|sh|jar|apk|docm|xlsm|pptm|zip|rar|7z)(\.|$)/i;

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
  }
  return sheet;
}

function getOrCreateFolder() {
  if (DRIVE_FOLDER_ID) {
    try {
      return DriveApp.getFolderById(DRIVE_FOLDER_ID);
    } catch (e) {}
  }
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

// Che một phần họ tên: "Trịnh Đức Anh" -> "Trịnh Đ. A***"
function maskName(fullName) {
  const clean = String(fullName || "").trim().replace(/\s+/g, " ");
  if (!clean) return "Ẩn danh";
  const parts = clean.split(" ");
  if (parts.length === 1) {
    return parts[0].length <= 2 ? parts[0][0] + "*" : parts[0].slice(0, 2) + "***";
  }
  const first = parts[0];
  const last = parts[parts.length - 1];
  const mid = parts.slice(1, -1).map((p) => p[0].toUpperCase() + ".").join(" ");
  const maskedLast = last.length <= 1 ? "*" : last[0] + "***";
  return [first, mid, maskedLast].filter(Boolean).join(" ");
}

function sanitizeFileName(rawName) {
  return String(rawName || "tai-lieu")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .replace(/\.{2,}/g, ".")
    .slice(0, 120);
}

// Chống chèn công thức độc hại vào Google Sheet (Formula Injection)
function safeSheetCell(val) {
  const s = String(val || "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").trim();
  if (/^[=+\-@\t\r]/.test(s)) {
    return "'" + s;
  }
  return s;
}

// Kiểm tra định dạng SĐT Việt Nam hoặc Email (cho phép để trống)
function isValidContact(contact) {
  const s = String(contact || "").trim();
  if (!s) return true;
  const digits = s.replace(/[\s.\-()]/g, "");
  const isPhone = /^(?:\+?84|0)(?:[35789]\d{8}|2\d{8,9})$/.test(digits);
  const isEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(s);
  return isPhone || isEmail;
}

// Kiểm tra Magic Bytes chống giả mạo đuôi file
function verifyMagicBytes(ext, bytes) {
  if (!bytes || bytes.length < 4) return false;
  const u = (i) => (bytes[i] & 0xff);

  if (ext === "pdf") {
    // %PDF-
    return u(0) === 0x25 && u(1) === 0x50 && u(2) === 0x44 && u(3) === 0x46;
  }
  if (ext === "docx" || ext === "xlsx") {
    // PK\x03\x04 (ZIP container)
    return u(0) === 0x50 && u(1) === 0x4b && u(2) === 0x03 && u(3) === 0x04;
  }
  if (ext === "doc" || ext === "xls") {
    // OLE2 Compound Document: D0 CF 11 E0
    return u(0) === 0xd0 && u(1) === 0xcf && u(2) === 0x11 && u(3) === 0xe0;
  }
  if (ext === "png") {
    return u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4e && u(3) === 0x47;
  }
  if (ext === "jpg" || ext === "jpeg") {
    return u(0) === 0xff && u(1) === 0xd8 && u(2) === 0xff;
  }
  if (ext === "txt" || ext === "md") {
    // Không chứa null byte nhị phân (chống file exe đổi đuôi .txt/.md)
    const sampleLen = Math.min(bytes.length, 2048);
    for (let i = 0; i < sampleLen; i++) {
      if (u(i) === 0x00) return false;
    }
    return true;
  }
  return false;
}

function saveVerifiedFile(fileObj, org) {
  const safeName = sanitizeFileName(fileObj.name);
  if (DANGEROUS_TOKENS.test(safeName)) {
    throw new Error("Tên tệp chứa định dạng bị chặn vì lý do bảo mật.");
  }
  const dotIdx = safeName.lastIndexOf(".");
  if (dotIdx <= 0) {
    throw new Error("Tệp không có phần mở rộng hợp lệ.");
  }
  const ext = safeName.slice(dotIdx + 1).toLowerCase();
  const allowedMimes = ALLOWED_EXT_MIME[ext];
  if (!allowedMimes) {
    throw new Error("Định dạng ." + ext + " không được phép tải lên. Chỉ nhận PDF, DOC/DOCX, XLS/XLSX, TXT, MD, PNG, JPG.");
  }

  const mime = String(fileObj.mime || "").toLowerCase().split(";")[0].trim();
  if (mime && allowedMimes.indexOf(mime) === -1 && mime !== "application/octet-stream") {
    throw new Error("Kiểu MIME của tệp không khớp với định dạng ." + ext + ".");
  }

  const b64 = String(fileObj.base64 || "");
  if (!b64) throw new Error("Dữ liệu tệp trống.");
  // Ước lượng nhanh trước khi decode
  if (b64.length > Math.ceil(MAX_FILE_BYTES * 1.4)) {
    throw new Error("Tệp vượt quá giới hạn tối đa 10 MB.");
  }

  const bytes = Utilities.base64Decode(b64);
  if (bytes.length > MAX_FILE_BYTES) {
    throw new Error("Tệp vượt quá giới hạn tối đa 10 MB.");
  }
  if (!verifyMagicBytes(ext, bytes)) {
    throw new Error("Nội dung nhị phân của tệp không khớp với định dạng ." + ext + " (nghi ngờ giả mạo đuôi file).");
  }

  const finalMime = allowedMimes[0] || "application/octet-stream";
  const prefix = Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "yyyyMMdd_HHmmss");
  const orgTag = sanitizeFileName(org).slice(0, 30);
  const blob = Utilities.newBlob(bytes, finalMime, prefix + "_" + orgTag + "_" + safeName);

  const folder = getOrCreateFolder();
  const created = folder.createFile(blob);
  // Giữ Private tuyệt đối, không bật chia sẻ công khai
  try {
    created.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  } catch (e) {}
  return created.getUrl();
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Trả về danh sách đóng góp đã che SĐT & che một phần tên (KHÔNG trả link Drive)
function doGet() {
  try {
    const sheet = getOrCreateSheet();
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      return jsonOut({ ok: true, items: [] });
    }
    const rows = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
    const items = [];
    for (let i = rows.length - 1; i >= 0 && items.length < 30; i--) {
      const [ts, name, org, _contact, type, msg, fileUrl, status] = rows[i];
      if (String(status || "").trim().toLowerCase() === "ẩn") continue;
      if (!String(msg || "").trim()) continue;
      const timeStr = (ts instanceof Date)
        ? Utilities.formatDate(ts, "Asia/Ho_Chi_Minh", "dd/MM/yyyy HH:mm")
        : String(ts || "");
      items.push({
        time: timeStr,
        name: maskName(name),
        org: String(org || "").trim() || "Đơn vị thành viên",
        type: String(type || "").trim(),
        message: String(msg || "").trim(),
        hasFile: Boolean(String(fileUrl || "").trim()),
      });
    }
    return jsonOut({ ok: true, items: items });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  }
}

// Nhận tin nhắn + file đính kèm đã kiểm duyệt bảo mật
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    const data = JSON.parse(raw);

    const name = String(data.name || "").trim().slice(0, 80);
    const org = String(data.org || "").trim().slice(0, 100);
    const contact = String(data.contact || "").trim().slice(0, 80);
    const type = String(data.type || "").trim().slice(0, 80);
    const message = String(data.message || "").trim().slice(0, 1500);

    if (!name || !org || !message) {
      return jsonOut({ ok: false, error: "Vui lòng nhập Họ tên, Tên Quỹ và Nội dung." });
    }
    if (!isValidContact(contact)) {
      return jsonOut({ ok: false, error: "Số điện thoại hoặc Email chưa đúng định dạng." });
    }

    let driveUrl = "";
    if (data.file && data.file.base64) {
      driveUrl = saveVerifiedFile(data.file, org);
    }

    const sheet = getOrCreateSheet();
    const nowStr = Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "dd/MM/yyyy HH:mm");
    sheet.appendRow([
      nowStr,
      safeSheetCell(name),
      safeSheetCell(org),
      safeSheetCell(contact),
      safeSheetCell(type),
      safeSheetCell(message),
      driveUrl,
      "Hiển thị",
    ]);

    return jsonOut({ ok: true, hasFile: Boolean(driveUrl) });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  }
}
