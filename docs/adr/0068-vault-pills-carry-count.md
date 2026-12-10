# 0068 — Pill ngăn bài (vault) ở Thư viện mang số đếm bài kèm đơn vị

Các pill nguồn/hoàn thành/câu khó ở Thư viện đã hiện "{count} bài"/"{count} câu"
theo ADR 0065, nhưng pill ngăn bài (vault, radio chọn cặp ngôn ngữ) trống trơn:
người dùng không biết ngăn nào rỗng, ngăn nào nhiều bài trước khi chọn, và dễ
tưởng tính năng chưa chạy. Nay mỗi pill vault hiện số đếm kèm đơn vị, tái dùng
khóa i18n `library.sourceCount` sẵn có (vi "{count} bài" / en "{count} lessons")
giống các pill nguồn — không thêm khóa mới.

Cách đếm không đổi nguyên tắc facet: mỗi pill vault đếm số bài thỏa mọi bộ lọc
đang bật KHÁC (tìm kiếm, nguồn, đã hoàn thành, có câu khó) trước khi áp chính
bộ lọc vault — cùng quy tắc ADR 0054 với các pill còn lại. Pill "Tất cả" đếm
tổng bài thỏa các lọc khác (không phân ngăn). Kiểm chứng Playwright tại bài
"vault chips filter the library by language pair when vaults are on" trong
`e2e/my-lessons.spec.ts`: kỳ vọng mới gồm số đếm từng ngăn và việc bật lọc
"Đã hoàn thành" (0 bài thỏa) kéo số vault về 0, kèm lý do facet.
