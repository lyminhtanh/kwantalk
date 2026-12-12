# 0151 — Dọn lặp từ/ngập ngừng trong thẻ qua bước nháp: light cục bộ / standard qua Worker có rào, hoàn tác qua note

- Trạng thái: Chấp nhận
- Ngày: 2026-12-12

## Bối cảnh

ADR 0150 (PR #214) đã đưa bước `draft` duyệt từng câu cho enrich và ghi rõ
clean là PR sau dùng lại bước đó. Quyết định PO-H2/H3/H4/H5/H6 chốt nguồn
nháp, trình bày và hoàn tác của clean; PR này không sửa Worker, không đổi
protocol `/ai/guide`, không đụng enrich flow đã merge ngoài điểm nối dùng
chung (cùng `tool-flow.ts`/`card.tsx`/`tool-storage.ts`).

## Quyết định

- **Điểm nối ít phá nhất:** clean tái dùng nguyên khung của enrich trong
  `src/lib/guide/tool-flow/tool-flow.ts` — thêm mode `clean`, bước
  `collect → draft → confirm → done`, hàng nháp mới `cleanRows` lưu bền
  cùng storage `kwankii:guide-flow:tool`, và một service tuỳ chọn
  `cleanViaWorker` tiêm vào như các drafter của enrich. `card.tsx` thêm
  nhánh clean cạnh nhánh enrich (chọn bài/câu + mức dọn ở `collect`, sửa/
  bỏ chọn từng câu ở `draft`). Intent `matchCleanIntent` trong
  `src/lib/guide/flow/intents.ts` khớp từ khoá lặp từ/ngập ngừng/um/transcript
  họp đi kèm bài/câu, câu hỏi có `?` không mở flow.
- **Phân tầng nháp (PO-H2).** Mức `light`: `stripFillersAndStutters` cục bộ
  (`src/lib/refine-core.ts`) từng câu — xác định, offline, là mặc định.
  Mức `standard`: thêm một lượt `/ai/refine` **từng câu một** qua
  `refineChunk` sẵn có với `stripFillers:true`
  (`src/lib/guide/tool-flow/clean-drafters.ts`, lazy-load như enrich), CHỈ
  nhận bản nháp khi Worker trả đúng 1 item cho câu đó.
- **Rào nhận nháp.** Trước khi vào card và trước confirm, flow tiền-kiểm
  từng câu bằng đúng hai bất đẳng thức của lõi `cleanLessonRepetitions`:
  bản đã dọn không dài quá `1,5 × gốc + 20` ký tự và không ngắn dưới
  `50%` độ dài sau strip (`passesCleanGate`). Nháp `standard` không đạt
  rào (sai số item, lỗi/thiếu Worker, hoặc lệch độ dài) thì rơi về bản
  `light` cho câu đó kèm lý do trong card — không ghi bừa, không làm hỏng
  cả đợt ghi vì lõi validate toàn danh sách. Nháp người dùng sửa trong
  card cũng phải qua rào mới tới được `confirm`.
- **Trình bày duyệt từng câu (PO-H3/PO-H4).** Mỗi câu một hàng: số câu,
  câu gốc, bản đã dọn sửa được, lý do khi nháp AI bị loại, ô chọn từng câu
  (mặc định bật khi bản dọn khác gốc). Ở `collect` chọn được từng câu hoặc
  tất cả. Xác nhận ghi một lần qua `cleanLessonRepetitions` với
  `keepRawTextInNote: true` (mặc định của lõi, ADR 0147); huỷ ở mọi điểm
  không ghi gì. Không có Worker vẫn chạy light + sửa tay (PO-H4).
- **Hoàn tác (PO-H5).** Không tự khôi phục, không nút restore tự động cho
  clean: bản gốc nằm trong `note` của từng câu theo ADR 0147. Card `done`
  nói rõ chỗ xem bản gốc trong note của câu đã dọn.

## Hệ quả

- Enrich giữ nguyên hành vi sau PR #214; thay đổi dùng chung chỉ là các
  nhánh song song theo `mode` và validation thêm cho `cleanRows` trong
  storage.
- Trần áp ở card như các flow khác: 2000 câu / câu >10.000 ký tự bị chặn.

## Bổ sung perf gate (PR clean)

- Đo local sau khi tách: drafter clean
  (`src/lib/guide/tool-flow/clean-drafters.ts`) chỉ import động khi sinh
  nháp mức standard như enrich; `TOOL_STEPS`/`INITIAL_TOOL` chuyển vào
  `tool-storage.ts` để home chunk không kéo cả `tool-flow.ts`. Tổng home
  initial JS vẫn 282,084 B gzip, vượt budget cũ 280,960 B theo 1,124 B.
- Tăng `BUDGET_BYTES` thêm 2,048 B (280,960 → 283,008 B; tổng +5,504 B
  trên 271 KiB), ghi chú tại chỗ trong `scripts/perf-budget.mjs` theo tiền
  lệ ADR 0150 — không tăng âm thầm. Nên siết lại khi có đợt
  bundle-splitting khác chạm home chunk.
