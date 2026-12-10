# 0066 — Pill nguồn Thư viện mang đơn vị "bài" trên số đếm

Ba pill nguồn Tất cả / Ghi âm / Đang học dở ở Thư viện trước đây hiện số
đếm facet trơ (ví dụ "Ghi âm · 3"), trong khi hai pill lọc thêm bên dưới đã
kèm đơn vị theo ADR 0065 ("Đã hoàn thành — {count} bài", "Có câu khó —
{count} câu"). Cùng một màn, chỗ có chữ chỗ không, khiến người mới phải
đoán số trên pill nguồn là số bài hay số câu.

Nay mỗi pill nguồn hiện "{count} bài" (khóa mới `library.sourceCount`,
vi "{count} bài" / en "{count} lessons"), dùng cùng mẫu `tx(...)` facet
count của ADR 0065/ADR 0054 cho hai pill lọc thêm.

Cách đếm không đổi: vẫn là facet count loại trừ chính pill đó theo ADR 0054
(`sourceCount` không đổi); chỉ nhãn nhìn thấy đổi. Kiểm chứng Playwright
cập nhật kỳ vọng kèm lý do tại bài "library renders capped batches…" trong
`e2e/my-lessons.spec.ts`.
