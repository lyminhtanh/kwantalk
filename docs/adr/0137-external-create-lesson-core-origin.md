# 0137 — Lõi tạo bài từ nguồn ngoài: hàm thuần dùng chung, `origin` riêng với `source`, adapter WebMCP là lớp mỏng ở đợt sau

- Trạng thái: Chấp nhận
- Ngày: 2026-12-11

## Bối cảnh

KwanTalk cần nhận bài từ nguồn ngoài (AI tạo phụ đề/bài dịch, transcript…)
mà không biến kênh đó thành đường nhập bài mặc định. WebMCP
(`document.modelContext.registerTool`) mới ở Origin Trial từ Chrome 149,
chỉ cùng trang đang mở mới khám phá được tool, và bị Permissions Policy
`tools` mặc định `self` khóa iframe cross-origin nếu không có
`allow="tools"`. Đồng thời model hiện có đã có đủ chỗ ghi:
`setStore`/`patchLesson` ở providers, clip theo ms, `parseLines` map
câu → `english`/`vietnamese`, và `uniqueTitle` chống trùng tiêu đề.

## Quyết định

- **Hàm lõi thuần trước, adapter sau.** `createLessonFromPairs` trong
  `src/lib/external-tools.ts` là module độc lập React: nhận ports injected
  (`getStore`, `setStore`, tuỳ chọn `makeId`/`now`) nên test được bằng fake
  store. Trang import gọi lại hàm này (thay cho logic `saveLesson` cũ);
  adapter WebMCP ở đợt sau chỉ đăng ký cùng các hàm lõi lên
  `document.modelContext` khi tồn tại (feature-detect, không crash nơi
  thiếu). Việc đăng ký Origin Trial cho domain production là vận hành,
  không thuộc code.
- **Định dạng đầu vào của hàm lõi** (PO-W1):
  `{ title?, sentences[] { text (bắt buộc), translation?, clip?: {startMs, endMs} }, langPair?: {practice, meaning}, tags?, origin?: {url?, type?} }`.
  Map vào `english`/`vietnamese` như `parseLines`; thời gian luôn là **ms**;
  `langPair` thiếu thì mặc định `DEFAULT_LANG_PAIR` của repo. Callers nội bộ
  (import page) được mang thêm `id`/`difficult` của cặp preview qua không đổi.
  Đầu ra: `{ ok: true, lessonId, sentenceCount, title }` hoặc
  `{ ok: false, error }`. Toàn bộ input được validate trước khi ghi —
  đầu vào lỗi (rỗng, trùng id, clip sai, langPair lạ) không ghi một phần nào.
- **Field mới `Lesson.origin?: { url?: string; type?: string }`**, tách khỏi
  `source: { feed, item }` hiện có (shape đó là khoá chống nhập trùng của
  feed, ADR 0012, không được nhét dữ liệu nguồn ngoài vào). Validator
  `isLesson` nới tương ứng: `origin` vắng mặt (bài cũ) vẫn hợp lệ và load
  được không mất bài; key lạ trong `origin` hoặc kiểu sai bị loại.
- **`origin.type` là chuỗi tự do ở đợt này**, chưa khóa thành enum
  (`subtitle | transcript | external-ai | feed` là đề xuất mở, cần PO chốt
  danh mục trước khi thành dữ liệu bền có ràng buộc).
- **Nguyên tắc ghi:** AI chuẩn hoá dữ liệu ở ngoài (tách câu, dịch, dọn
  filler); hàm lõi chỉ ghi dữ liệu đã chuẩn hoá qua `setStore`, tiêu đề mới
  luôn qua `uniqueTitle`. Execute không tự chạy model.
- **Các tool còn lại trong kế hoạch 4 tool** (`enrich_lesson_translations`,
  `resegment_lesson_sentences`, `clean_repetitions_and_speech`) dùng cùng
  nguyên tắc và cùng module lõi ở các đợt sau; đợt này chỉ làm tạo bài +
  nền. Adapter WebMCP (đợt sau) sẽ gắn
  `readOnlyHint: false, consequentialHint: true, untrustedContentHint: true`
  và bắt buộc dialog xác nhận trước khi ghi; UI nội bộ không bắt buộc vì
  người dùng đã thao tác trực tiếp.

## Hệ quả

- Import page và (sau này) adapter WebMCP chia sẻ một đường tạo bài duy nhất;
  sửa quy tắc tạo bài chỉ sửa một nơi.
- Bài tạo từ nguồn ngoài mang `origin` để truy vết, không làm bẩn khoá
  chống trùng của feed; backup cũ không có `origin` vẫn load được.
- WebMCP vẫn là progressive enhancement: nơi không có
  `document.modelContext`, import page là đường fallback chính thức.
- Số ADR này (0137) chọn theo số trống lớn nhất trên branch tại thời điểm
  làm (0133 đã merge ở PR khác; 0134–0136 đang dành cho các PR chưa merge)
  và có thể phải đổi số khi merge tuần tự.

## Chưa quyết / đợt sau

- Danh mục giá trị của `origin.type`.
- Tool `enrich` (field `note`), `resegment` (field `backupPairs`), `clean`
  (mức `light|standard`) và adapter WebMCP + dialog xác nhận trước ghi.
- Trợ lý hướng dẫn tự gọi tool lõi (đợt riêng sau khi adapter ổn định).
