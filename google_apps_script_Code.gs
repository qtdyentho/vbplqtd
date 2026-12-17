/**
 * Google Apps Script – Cổng Tra cứu Văn bản Pháp luật QTDND
 * Tài khoản lưu trữ: Google Drive qtdyentho (Private Sheet)
 *
 * Hướng dẫn triển khai:
 * 1. Tạo 1 Google Sheet mới trên Drive qtdyentho.
 * 2. Vào Tiện ích mở rộng (Extensions) -> Apps Script.
 * 3. Xóa code cũ, dán toàn bộ file này vào và Lưu (Ctrl+S).
 * 4. Bấm Triển khai (Deploy) -> Tùy chọn triển khai mới (New deployment):
 *    - Loại: Ứng dụng web (Web app)
 *    - Thực thi dưới dạng (Execute as): Tôi (Me - qtdyentho)
 *    - Ai có quyền truy cập (Who has access): Bất kỳ ai (Anyone)
 * 5. Copy URL Web App (dạng https://script.google.com/macros/s/.../exec) gắn vào app.js.
 */

const SHEET_NAME = "DongGop";
const HEADERS = ["Thời gian", "Họ tên", "Tên Quỹ / Đơn vị", "SĐT / Email (Bảo mật)", "Loại tài liệu", "Nội dung", "Trạng thái"];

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

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Trả về danh sách đóng góp đã che SĐT & che một phần tên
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
      const [ts, name, org, _contact, type, msg, status] = rows[i];
      if (String(status || "").trim().toLowerCase() === "ẩn") continue;
      if (!String(msg || "").trim()) continue;
      items.push({
        time: String(ts || ""),
        name: maskName(name),
        org: String(org || "").trim() || "Đơn vị thành viên",
        type: String(type || "").trim(),
        message: String(msg || "").trim(),
      });
    }
    return jsonOut({ ok: true, items: items });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  }
}

// Nhận tin nhắn mới và ghi vào Google Sheet Private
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
      return jsonOut({ ok: false, error: "Thiếu thông tin bắt buộc." });
    }

    const sheet = getOrCreateSheet();
    const nowStr = Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "dd/MM/yyyy HH:mm");
    sheet.appendRow([nowStr, name, org, contact, type, message, "Hiển thị"]);

    return jsonOut({ ok: true });
  } catch (err) {
    return jsonOut({ ok: false, error: err.message });
  }
}
