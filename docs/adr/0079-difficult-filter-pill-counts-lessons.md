# 0079 — Pill "Có câu khó" đếm số bài, ghi đơn vị "bài"

Pill lọc `Có câu khó` (`library.filterHasDifficult`) dùng facet count `difficultCount` trong `src/app/my-lessons/page.tsx`: số **bài** có ít nhất 1 câu khó (đúng như cách lọc trong `filtered` — bấm pill lọc ra bài). Trước đây render bằng khóa `library.difficultCount` (`{count} câu` / `{count} sentences`) — khóa vốn dành cho tiêu đề mục Câu khó phía dưới, nơi `difficult.length` là số câu thật. Đơn vị "câu" trên pill gây hiểu lầm: "3 câu" nhưng bấm vào lọc ra 3 bài (có thể chứa nhiều câu khó hơn).

Quyết định: pill dùng khóa riêng `library.filterDifficultCount` (`{count} bài` / `{count} lessons`) như các pill hoàn thành/nguồn; tiêu đề mục Câu khó giữ nguyên `library.difficultCount` (`{count} câu`) vì đếm thật số câu. Không đổi cách đếm/lọc (ADR 0054 facet counts nguyên vẹn), sửa đúng nhãn sai (bổ sung/cải chính ADR 0064/0065 về đơn vị pill).
