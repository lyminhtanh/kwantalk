# 0148 — Adapter WebMCP đăng ký 4 tool lõi lên `document.modelContext`: xác nhận trước ghi, huỷ bằng AbortSignal, fallback là UI nội bộ

- Trạng thái: Chấp nhận
- Ngày: 2026-12-12

## Bối cảnh

Đợt 1–4 (ADR 0137/0145/0146/0147) đã có 4 hàm lõi thuần trong
`src/lib/external-tools.ts` (`createLessonFromPairs`,
`resegmentLessonSentences`, `enrichLessonTranslations`,
`cleanLessonRepetitions`) dùng qua ports injected, gọi được từ UI import.
Đợt 5 (PO-W5) thêm lớp adapter mỏng đăng ký chúng thành WebMCP tools để
AI chạy trong trang (Chrome Origin Trial) gọi được, theo API chính thức
https://developer.chrome.com/docs/ai/webmcp/imperative-api (kiểm chứng
2026-12-12):

- `document.modelContext.registerTool({name, description, inputSchema,
  execute, annotations?}, {signal}?)` — `Promise`; huỷ đăng ký bằng
  `AbortController.abort()` trên signal đã truyền vào.
- Annotations: `readOnlyHint`, `untrustedContentHint`, `consequentialHint`
  (để trình duyệt/agent ép xác nhận với hành động hệ trọng).

## Quyết định

- **Adapter mới `src/lib/webmcp-tools.ts`** (không sửa logic lõi):
  `buildWebMcpTools(ports, confirm)` dựng 4 tool
  (`import_lesson_from_external_source`, `enrich_lesson_translations`,
  `resegment_lesson_sentences`, `clean_repetitions_and_speech`) với
  name/description/inputSchema khớp đúng schema của hàm lõi tương ứng
  (ms cho clip ở import, giây `startSec/endSec` ở resegment,
  `sentenceNumber` 1-based ở enrich/clean). `styleHint` chỉ nằm trong
  description của `enrich_lesson_translations` như PO đã chốt (ADR 0146):
  là gợi ý cho AI gọi, không có trong inputSchema, không bao giờ được lưu.
  `registerWebMcpTools({modelContext, ports, confirm})` feature-detect:
  không có `modelContext` → `{supported:false}`, không lỗi, không UI;
  có → đăng ký cả 4 tool dưới **một** `AbortSignal` chung, trả `abort()`
  để huỷ đăng ký khi unmount.
- **Annotations cả 4 tool**: `readOnlyHint:false`,
  `consequentialHint:true`, `untrustedContentHint:true` — cả 4 đều ghi dữ
  liệu và input đến từ nguồn ngoài không tin cậy. `consequentialHint` chỉ
  là tín hiệu cho trình duyệt/agent; adapter **không dựa vào nó thay cho
  xác nhận của app** (câu hỏi mở PO-W5 mục 3: hành vi Chrome trial chưa
  kiểm chứng được từ code).
- **Xác nhận trước ghi bắt buộc ở adapter**: mỗi `execute` gọi
  `confirm({title, detail})` với tóm tắt một dòng (tên bài nếu có + số câu
  tạo mới/thay đổi; import kèm tên bài/số câu sẽ tạo, resegment ghi rõ
  việc giữ backup một mức). Chỉ khi người dùng xác nhận mới gọi hàm lõi.
  Huỷ/không xác nhận → không ghi gì và trả
  `{ok:false, error:"cancelled: user declined the confirmation; nothing was written"}`.
  Dialog dùng mẫu modal sẵn có của app (`.modal-backdrop`/`.modal`/`.btn`
  trong `globals.css`, token qua `brand-tokens.css`, `useDialogFocus` cho
  focus-trap/Escape=huỷ) render trong `src/app/providers.tsx` cạnh
  `SpeakingPromptDialog` (component dialog ở `src/app/webmcp-confirm.tsx`,
  tải lazy cùng cơ chế để dialog cũng không vào home chunk), text qua i18n (`webmcp.*`, vi+en). UI nội bộ gọi
  trực tiếp hàm lõi thì không qua dialog này — người dùng đã thao tác trực
  tiếp (PO-W5).
- **Đăng ký ở providers bằng dynamic import, đúng một lần**: trong
  `src/app/providers.tsx`, effect chạy sau `hydrated`, kiểm tra
  `document.modelContext.registerTool` tồn tại rồi mới
  `import("@/lib/webmcp-tools")` — chunk adapter không vào home chunk khi
  trình duyệt không có WebMCP (kiểm bằng perf budget); guard ref chống
  đăng ký trùng (StrictMode/remount), cleanup gọi `abort()` khi unmount.
  Ports lấy từ `storeRef`/`setStore` sẵn có nên execute luôn đọc store mới
  nhất.
- **Điều kiện môi trường (không hứa quá)**: WebMCP mới ở Origin Trial
  (Chrome 149+ qua origin trial hoặc `chrome://flags/#enable-webmcp-testing`);
  chỉ agent chạy **trong cùng trang đang mở** mới khám phá được tool —
  agent ở tab khác không tự thấy. Permissions Policy `tools` mặc định
  `self`; iframe cross-origin cần `allow="tools"`.
- **Fallback chính thức**: nơi không có `modelContext`, đường nhập bài là
  UI import page + trợ lý nội bộ gọi cùng hàm lõi — đợt này không thêm UI
  mới nào ngoài dialog xác nhận. Guide passages là đợt 6, không làm ở đây.

## Kiểm chứng

Test unit `src/lib/webmcp-tools.test.mjs` (fake ports + confirm stub):
đủ 4 tool với annotations chung, `styleHint` chỉ trong description;
execute đã xác nhận map input→hàm lõi và ghi đúng; huỷ xác nhận ở cả 4
tool không ghi gì và trả kết quả cancelled; thiếu `modelContext` không
crash (`supported:false`); đủ 4 tool đăng ký dưới một signal, `abort()`
huỷ signal đó. Lint + typecheck + perf budget chạy cùng PR.
