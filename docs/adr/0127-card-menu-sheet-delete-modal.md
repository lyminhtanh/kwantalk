# ADR 0126 — Menu thẻ bài thành bottom sheet cố định; xác nhận xoá thành modal thật

Status: Accepted

## Context

Audit C-detail 2026-12-11 (390×844, bản live chứa PR #183):

1. Menu thẻ bài vẫn inline trong thẻ (ADR 0121): ở thẻ nằm giữa trang,
   footer nguy hiểm ghim cuối menu vẫn dưới fold — phải cuộn trang mới
   thấy "Xóa bài", dù code cuộn theo overflow của PR #183.
2. Hộp xác nhận xoá là khối inline trong thẻ (`aria-modal="false"`, không
   scrim) — dễ nhầm với nội dung thẻ, thao tác nguy hiểm không nổi bật.
3. Màn nghe (pha `listen`) chỉ hiện prompt (bản dịch khi bật "Hiện chữ"),
   câu tiếng Anh đang học biến mất đúng lúc phát — người học shadowing
   mất câu gốc.
4. Tổng kết màn kết thúc chỉ đếm câu đã chấm; câu chưa chấm/không được
   tính vào `skipped` khiến tổng lệch số câu thật (vd 1/4).

## Decision

- `.lib-menu` thành bottom sheet `position: fixed` (token
  `--kt-nav-height`, `--kt-radius-card`, `--shadow`) có backdrop mờ
  (`.lib-menu-backdrop`, chạm ngoài để đóng). Chiều cao bị chặn trong
  viewport nên footer nguy hiểm ghim (`flex: 0 0 auto`, danger group
  ngoài `.lib-menu-scroll`) luôn thấy ngay khi mở menu, ở mọi vị trí
  thẻ trên trang; bỏ hack cuộn trang theo overflow của ADR 0121.
  Testid/class cũ giữ nguyên (`lesson-menu`, `lesson-menu-scroll`).
- Hộp xác nhận xoá thành modal thật: bọc `.modal-backdrop` (nền mờ,
  chạm nền để đóng) + `.modal`, `role="alertdialog" aria-modal="true"`,
  điều hướng bằng `useDialogFocus` dùng chung (focus nút huỷ an toàn
  "Không xoá" khi mở, Tab bị giam trong modal, Esc đóng, trả focus khi
  đóng). Chữ nút giữ nguyên từ PR #178/ADR 0115. Thay thế cơ chế
  cuộn-tới-hộp-inline của ADR 0101.
- Pha nghe/nói trên stage luôn hiển thị câu tiếng Anh đang học
  (`.stage-en`, `stage-en-listening`/`stage-en-speaking`) trừ khi prompt
  đã chính là câu đó; prompt theo toggle "Hiện chữ" giữ nguyên.
- `PlayEnded` mang thêm `total` (số item của lượt phát); dòng tổng kết
  tính câu chưa được phân loại vào "bỏ qua" để ok + chưa ổn + bỏ qua
  luôn bằng tổng số câu.
- Chip "Giữ ~½ giây" đã hiện ở mọi câu của pha reveal trên stage
  (ADR 0111); e2e khẳng định lại ở câu 2 sau khi chấm câu 1.

## Consequences

- Mở menu/xoá không còn phụ thuộc vị trí thẻ hay cuộn trang; hành động
  nguy hiểm luôn trong viewport 390×844 và xác nhận xoá có scrim +
  focus trap như các dialog khác.
- Menu/xoá phủ lên nội dung trang (đúng vai trò tạm thời), đóng bằng
  chạm backdrop, Esc hoặc nút huỷ.
- Tổng kết cuối bài khớp số câu thật ở mọi lượt phát.
