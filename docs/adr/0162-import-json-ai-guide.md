# 0162 — Nhập bài bằng JSON do AI ngoài sinh: dán tay trong thẻ trợ lý, lối vào ở mục nâng cao của /import

- Trạng thái: Đề xuất
- Ngày: 2026-12-13

## Bối cảnh

Tool WebMCP `import_lesson_from_external_source` (ADR 0148) chỉ chạy
khi trình duyệt có `document.modelContext` (Chrome Origin Trial) và chỉ
agent trong cùng tab mới gọi được; trợ lý nội bộ đã gọi cùng lõi
`createLessonFromPairs` (ADR 0149) nhưng hiện chỉ nhận văn bản
dán tay dạng `Câu gốc | Bản dịch`. Người dùng có sẵn câu từ phụ đề/tab
khác thường nhờ Gemini/ChatGPT ngoài trang sinh bản dịch/tách câu —
nhưng chưa có đường đưa kết quả đó vào app ngoài việc tự gõ lại từng
dòng. Trang hướng dẫn "nhập từ tab khác" (`docs/guide/import-external-source.md`)
vẫn chỉ đường về /import dán tay.

## Quyết định

- **Thêm đường "Dán JSON từ AI" vào chính bước `collect` của mode
  `create` trong thẻ tool-flow của trợ lý**, ngang hàng với đường dán
  văn bản hiện có, bằng một công tắc chọn cách nhập ở đầu bước. Văn bản
  dán tay giữ nguyên hành vi cũ. Đây là thêm mode/event con trong cùng
  state-machine (ADR 0149), không mở rộng protocol `/ai/guide`, không
  qua `document.modelContext`, không qua Worker.
- **Skill text tĩnh** (một hằng số trong thẻ, không chứa dữ liệu người
  dùng) gồm: lệnh chỉ trả một đối tượng JSON trần; schema thu gọn
  `title?`, `sentences[]` (mỗi câu `text` bắt buộc, `translation?`,
  `clip{startMs,endMs}?` theo mili-giây), `langPair?`
  (`practice`/`meaning` là hai mã khác nhau trong vi/en/ja/zh/ko),
  `origin?`; hai ví dụ EN→VI và VI→EN. Nút "Chép câu lệnh mẫu" chép
  skill text bằng clipboard; ba bước hướng dẫn (chép mẫu → dán vào chat
  AI ngoài kèm nội dung → chép JSON dán lại) hiện ngay trong thẻ.
- **Validate JSON ở thẻ trước bước xác nhận**, tái dùng trần hiện có
  (tối đa 2000 câu, mỗi câu/bản dịch tối đa 10.000 ký tự). Chỉ báo lỗi
  đầu tiên, bằng tiếng Việt dễ hiểu, chỉ đúng câu bị lỗi, hiện dưới ô
  dán JSON; không hiện nguyên văn lỗi tiếng Anh của lõi
  (`src/lib/external-tools.ts`) cho người dùng. Lỗi gồm: không parse
  được JSON (kèm chỉ dẫn chép đúng phần `{…}`), thiếu/rỗng `sentences`,
  câu thiếu `text`, `translation` không phải chuỗi, `clip` sai kiểu/
  thứ tự, `langPair` sai cặp. JSON hợp lệ mới sang bước `confirm` hiện
  có: tóm tắt tên bài/số câu, nút "Xác nhận ghi" mới gọi
  `createLessonFromPairs`; huỷ không ghi gì. Kết quả ở bước `done` giữ
  nguyên hợp đồng cũ: "Mở bài"/"Về thư viện", không tự điều hướng.
  Đường JSON không qua modal xác nhận WebMCP để tránh xác nhận đôi.
- **Lối vào từ trang /import:** nút "Nhập bằng AI (dán JSON)" đặt đầu
  tiên trong mục nâng cao (`advanced-controls`), mở trợ lý bằng sự kiện
  `kwankii:guide` với `detail.flow = "create-json"`; handler mở trợ lý
  và vào thẳng bước `collect` ở chế độ dán JSON. Không thêm
  query-param URL. Trang /import giữ nguyên mọi đường cũ.
- **WebMCP không có vẫn chạy:** đường JSON thủ công gọi thẳng lõi qua
  ports của app như mọi mode khác của trợ lý; việc thiếu
  `modelContext` chỉ làm adapter WebMCP không đăng ký gì (ADR 0148),
  không ảnh hưởng trợ lý hay /import. Fallback chính thức của ADR 0148
  được hiện thực hoá bằng đường này.

## Để đợt sau

Field `tags` trong skill text; tự gỡ markdown fence khi dán; nút sửa
JSON tự động; mặc định gắn `origin.type:"external-ai"`; đo tỉ lệ lỗi
parse theo từng câu để quyết định có cần vòng lặp sửa lỗi nhiều bước
hay không.

## Kiểm chứng

Test đơn vị cho hàm validate/ánh xạ lỗi JSON mới trong
`tool-flow.test.mjs`; e2e: từ /import mở trợ lý đúng bước JSON, dán
JSON mẫu hợp lệ → tóm tắt → xác nhận ghi → mở bài; dán JSON sai ở câu
N → lỗi tiếng Việt đúng câu N, không ghi gì; đường văn bản cũ không
đổi hành vi. Lint + typecheck + perf budget cùng PR (skill text là
hằng số lazy trong chunk của thẻ, không vào home chunk).
