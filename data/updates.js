/**
 * Lịch sử cập nhật Cổng Tra cứu Văn bản Pháp luật QTDND
 *
 * Mẫu thêm đợt đóng góp mới từ tổ chức / cá nhân (đổi sourceType sang "community"):
 * {
 *   id: "2026-12-30-dong-gop-abc",
 *   date: "30/12/2026",
 *   title: "Bổ sung tài liệu hướng dẫn nghiệp vụ từ đơn vị thành viên",
 *   sourceType: "community",
 *   contributor: { name: "Nguyễn V. A***", org: "QTDND ..." },
 *   summary: "Mô tả ngắn gọn nội dung tài liệu được chia sẻ.",
 *   items: [
 *     { action: "add", docId: "<id-trong-toc>", code: "Số hiệu", label: "Tên tài liệu", note: "Ghi chú" }
 *   ]
 * }
 *
 * action hỗ trợ: "add" (Mới), "replace" (Thay thế VBHN), "update" (Cập nhật), "remove" (Gỡ bản cũ)
 */
window.EBOOK_UPDATES = [
  {
    id: "2026-12-29-pcrt-vbhn",
    date: "29/12/2026",
    title: "Cập nhật bộ Văn bản hợp nhất Phòng, chống rửa tiền mới nhất (12/2026)",
    sourceType: "legal",
    contributor: null,
    summary: "Tích hợp toàn văn 2 văn bản hợp nhất chính thức từ Công báo/Cổng TTĐT Chính phủ, đồng thời gỡ bỏ 3 bản rời cũ để tránh trùng lặp. (Các văn bản PDF bản quét ảnh chưa có lớp chữ như NĐ 93/2024, NĐ 122/2013, NĐ 81/2019, Luật 13/2026/QH16, QĐ 707/QĐ-TTg, QĐ 1139/QĐ-TTg đang chờ bổ sung tệp Word/Markdown gốc).",
    items: [
      {
        action: "replace",
        docId: "159-2026-vbhn-lq-vpqh-luat-phong-chong-rua-tien",
        code: "159/2026/VBHN-LQ-VPQH",
        label: "VBHN Luật Phòng, chống rửa tiền (hợp nhất Luật 14/2022 & Luật 23/2026)",
        note: "Thay thế bản rời Luật 14/2022/QH15",
      },
      {
        action: "replace",
        docId: "124-2026-vbhn-tt-nhnn-huong-dan-luat-pcrt",
        code: "124/2026/VBHN-TT-NHNN",
        label: "VBHN Thông tư hướng dẫn Luật Phòng, chống rửa tiền (hợp nhất TT 27/2025 & TT 58/2026)",
        note: "Thay thế cặp rời TT 27/2025/TT-NHNN & TT 58/2026/TT-NHNN",
      },
    ],
  },
  {
    id: "2026-12-29-xref-system",
    date: "29/12/2026",
    title: "Nâng cấp liên kết chéo & Tooltip xem nhanh 11.131 chỉ dẫn Điều/Khoản",
    sourceType: "system",
    contributor: null,
    summary: "Tự động nhận diện dẫn chiếu cùng văn bản, liên văn bản VBHN và cùng Điều (khoản X Điều này), hỗ trợ chặn trỏ nhầm văn bản sửa đổi và bóc tách đúng popover trên các văn bản định dạng WordSection1.",
    items: [
      {
        action: "update",
        docId: null,
        code: "XREF-V2",
        label: "Liên kết chéo 9.043 tham chiếu liên điều & 2.088 tham chiếu cùng Điều",
        note: "0 liên kết sai sang văn bản sửa đổi đã hợp nhất",
      },
      {
        action: "update",
        docId: null,
        code: "UPDATES",
        label: "Ra mắt trang Nhật ký cập nhật (#updates)",
        note: "Thống kê theo quy định pháp luật, đóng góp tổ chức/cá nhân & nâng cấp hệ thống",
      },
    ],
  },
  {
    id: "2026-12-18-ux-mobile",
    date: "18/12/2026",
    title: "Sửa điều hướng chú thích, tối ưu mục lục Mobile & Open Graph",
    sourceType: "system",
    contributor: null,
    summary: "Khắc phục toàn bộ lỗi hiển thị chú thích (#footnote), bổ sung ngăn kéo Mục lục Chương/Điều trên điện thoại, thẻ xem trước khi chia sẻ Facebook/Zalo và gia cố luồng gửi đóng góp qua Google Sheets/Drive.",
    items: [
      {
        action: "update",
        docId: "2161-vbhn-btp-dang-ky-bien-phap-bao-dam",
        code: "2161/VBHN-BTP",
        label: "Chuẩn hóa 42 chú thích nội bộ & điều hướng quay lại vị trí đọc",
        note: "Đồng bộ cùng 21 chú thích tại VBHN 64/VBHN-NHNN",
      },
    ],
  },
  {
    id: "2026-12-17-batch-12-docs",
    date: "17/12/2026",
    title: "Tích hợp 12 văn bản mới (Lao động, BHXH, Thuế GTGT, HTX & Báo cáo thống kê)",
    sourceType: "legal",
    contributor: null,
    summary: "Bổ sung Bộ luật Lao động hợp nhất 2026, các luật/nghị định mới ban hành cuối 2026 – đầu 2027 và gỡ bỏ Bộ luật Lao động cũ 45/2019/QH14.",
    items: [
      { action: "replace", docId: "18-vbhn-vpqh-bo-luat-lao-dong", code: "18/VBHN-VPQH", label: "Bộ luật Lao động (hợp nhất)", note: "Thay thế Bộ luật 45/2019/QH14" },
      { action: "add", docId: "440-2026-nd-cp-huong-dan-luat-hop-tac-xa", code: "440/2026/NĐ-CP", label: "Quy định chi tiết Luật Hợp tác xã", note: "Hiệu lực 01/02/2027" },
      { action: "add", docId: "2521-qd-nhnn-tiep-tuc-hieu-luc-tt-35-2015", code: "2521/QĐ-NHNN", label: "Tiếp tục có hiệu lực của TT 35/2015 về báo cáo thống kê", note: "Hiệu lực 20/11/2026" },
      { action: "add", docId: "181-2025-nd-cp-huong-dan-luat-thue-gtgt", code: "181/2025/NĐ-CP", label: "Quy định chi tiết Luật Thuế giá trị gia tăng", note: "Hiệu lực 01/07/2025" },
      { action: "add", docId: "359-2025-nd-cp-sua-doi-nd-181-2025-thue-gtgt", code: "359/2025/NĐ-CP", label: "Sửa đổi, bổ sung NĐ 181/2025/NĐ-CP", note: "Hiệu lực 01/01/2026" },
      { action: "add", docId: "144-2026-nd-cp-sua-doi-nd-181-2025-thue-gtgt", code: "144/2026/NĐ-CP", label: "Sửa đổi, bổ sung NĐ 181/2025/NĐ-CP", note: "Hiệu lực 20/06/2026" },
      { action: "add", docId: "421-2026-nd-cp-thay-the-phu-luc-ii-nd-181-2025", code: "421/2026/NĐ-CP", label: "Thay thế Phụ lục II NĐ 181/2025/NĐ-CP", note: "Hiệu lực 26/11/2026" },
      { action: "add", docId: "69-2025-tt-btc-huong-dan-luat-thue-gtgt", code: "69/2025/TT-BTC", label: "Hướng dẫn Luật Thuế GTGT & NĐ 181/2025", note: "Hiệu lực 01/07/2025" },
      { action: "add", docId: "52-2026-qh16-sua-doi-bo-luat-lao-dong", code: "52/2026/QH16", label: "Sửa đổi Bộ luật Lao động và 4 Luật khác", note: "Hiệu lực 01/03/2027" },
      { action: "add", docId: "145-2020-nd-cp-dieu-kien-lao-dong-quan-he-lao-dong", code: "145/2020/NĐ-CP", label: "Hướng dẫn điều kiện và quan hệ lao động", note: "Hiệu lực 01/02/2021" },
      { action: "add", docId: "53-2026-qh16-sua-doi-luat-bhxh", code: "53/2026/QH16", label: "Sửa đổi, bổ sung một số điều của Luật BHXH", note: "Hiệu lực 01/03/2027" },
      { action: "add", docId: "158-2025-nd-cp-huong-dan-luat-bhxh-bat-buoc", code: "158/2025/NĐ-CP", label: "Hướng dẫn Luật BHXH về BHXH bắt buộc", note: "Hiệu lực 01/07/2025" },
    ],
  },
  {
    id: "2026-12-17-batch-8-docs",
    date: "17/12/2026",
    title: "Bổ sung 8 văn bản thiết yếu (Đất đai, Công chứng, Quản lý thuế & Xử phạt LĐ)",
    sourceType: "legal",
    contributor: null,
    summary: "Bổ sung các văn bản nền tảng phục vụ tín dụng có bảo đảm, kê khai thuế và xử phạt vi phạm hành chính lĩnh vực lao động.",
    items: [
      { action: "add", docId: "44-2011-tt-nhnn-kiem-soat-noi-bo-tctd", code: "44/2011/TT-NHNN", label: "Hệ thống kiểm soát nội bộ và kiểm toán nội bộ của TCTD", note: "Nhóm VI" },
      { action: "add", docId: "31-2024-qh15-luat-dat-dai", code: "31/2024/QH15", label: "Luật Đất đai", note: "Nhóm III" },
      { action: "add", docId: "101-2024-nd-cp-dang-ky-dat-dai", code: "101/2024/NĐ-CP", label: "Đăng ký, cấp Giấy chứng nhận quyền sử dụng đất", note: "Nhóm III" },
      { action: "add", docId: "46-2024-qh15-luat-cong-chung", code: "46/2024/QH15", label: "Luật Công chứng (VBHN 50/VBHN-VPQH)", note: "Nhóm III" },
      { action: "add", docId: "108-2025-qh15-luat-quan-ly-thue", code: "108/2025/QH15", label: "Luật Quản lý thuế", note: "Hiệu lực 01/07/2026" },
      { action: "add", docId: "252-2026-nd-cp-huong-dan-luat-quan-ly-thue", code: "252/2026/NĐ-CP", label: "Quy định chi tiết thi hành Luật Quản lý thuế", note: "Nhóm IX" },
      { action: "add", docId: "89-2026-tt-btc-huong-dan-quan-ly-thue", code: "89/2026/TT-BTC", label: "Hướng dẫn Luật Quản lý thuế & NĐ 252/2026", note: "Nhóm IX" },
      { action: "add", docId: "12-2022-nd-cp-xu-phat-vphc-lao-dong-bhxh", code: "12/2022/NĐ-CP", label: "Xử phạt VPHC lĩnh vực lao động, BHXH", note: "Nhóm X" },
    ],
  },
];
