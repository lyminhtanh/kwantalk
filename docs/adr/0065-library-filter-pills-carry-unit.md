# 0065 — Pill lọc Thư viện mang đơn vị trên số đếm

Số đếm facet trên pill "Có câu khó" và "Đã hoàn thành" ở Thư viện trước đây
hiện số trơ (ví dụ "Có câu khó · 4"), khiến người mới không biết số đó là số
câu hay số bài. Nay mỗi pill hiện kèm đơn vị, thống nhất với tiêu đề mục
Câu khó "Câu khó · 4 câu" (ADR 0064): pill "Có câu khó" hiện "{count} câu"
(tái dùng khóa `library.difficultCount` đã có) và pill "Đã hoàn thành" hiện
"{count} bài" (khóa mới `library.filterCompletedCount`, vi "{count} bài" /
en "{count} lessons").

Cách đếm không đổi: vẫn là facet count loại trừ chính pill đó theo ADR 0054;
chi nhãn nhìn thấy đổi. Kiểm chứng Playwright cập nhật kỳ vọng kèm lý do tại
bài "library renders capped batches…" trong `e2e/my-lessons.spec.ts`.
