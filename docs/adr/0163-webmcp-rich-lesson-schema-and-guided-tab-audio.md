# 0163 — Schema bài giàu qua WebMCP: trường tuỳ chọn mới, import vào bản nháp chờ xác nhận, ghi âm tab theo từng câu

- Trạng thái: Chấp nhận (PO/grill — chưa triển khai code; các điểm còn mở mục 9)
- Ngày: 2026-12-13

## Bối cảnh (đối chiếu code thật, 2026-12-13)

- **Kiểu bài thật** `src/lib/lessons.ts:61-87`: `Lesson{id,title,createdAt,lastListenedAt?,pairs,currentIndex,completed,playPhase?,langPair?,tags?,source?,origin?,backupPairs?,backupAt?,published?,sample?}`.
  `SentencePair` (`lessons.ts:5-20`): `id,english,vietnamese,difficult,clip?{startMs,endMs},stats?,attempts?,grades?,review?,note?`.
  → **Mâu thuẫn với spec PO**: spec ghi `sourceType/sourceName/sourceUrl/language/targetLanguage/sentences`, `clipStartMs/endMs` ở gốc câu. Code thật đã có tương đương: `origin{url,type}` (`lessons.ts:79`, ADR 0137), `langPair{practice,meaning}` (`lessons.ts:73`), `pairs[].english/vietnamese`, `clip{startMs,endMs}`. ADR này **không đổi tên** các trường hiện hữu; mọi trường mới là tuỳ chọn thêm vào (chi tiết mục 3).
- **Lõi tạo bài** `createLessonFromPairs` (`src/lib/external-tools.ts:58-141`, ADR 0137): validate toàn bộ trước khi ghi (text rỗng → fail toàn cục, `validClip` dòng 44-51, langPair/tags/origin kiểm kiểu), dựng `SentencePair` tường minh (dòng 109-115) nên **trường lạ bị bỏ âm thầm**. Trả `{ok,lessonId,sentenceCount,title}`.
- **WebMCP adapter** `src/lib/webmcp-tools.ts:68-129` (ADR 0148): `import_lesson_from_external_source` hiện **ghi thẳng sau confirm** (`guard` → `createLessonFromPairs`). Spec PO yêu cầu đổi sang *khôngpersist trực tiếp, đổ vào draft preview, trả `draft_ready_for_confirmation` + `nextAction`* — đây là **đổi hành vi**, xem Quyết định 4 và câu hỏi mở Q7.
- **Trang /import** (`src/app/import/page.tsx`): draft chỉ là state trong trang (`previewPairs` useState; `recording` = `{blob,durationMs,sentences}` dòng 127). **Không có `draftId`, không có draft store dùng chung** với WebMCP/guide; lưu bài qua `createLessonFromPairs` (dòng 546-566) rồi `keepRecording` ghi blob vào audio store. Âm thanh là **một blob nguyên bài** (`src/lib/audio-store.ts:5` `StoredAudio{lessonId,blob,durationMs,createdAt}`, IndexedDB), câu chỉ giữ khoảng `clip` trỏ vào blob đó — **không có blob riêng từng câu**.
- **Ghi âm tab đã có nguyên bài**: `captureTabAudio()` (`src/lib/capture.ts:5-13`, `getDisplayMedia{video:true,audio:true}` rồi bỏ video track) + `RecordingPanel` (`src/app/import/recording-panel.tsx:151`) ghi một lần rồi cắt câu theo timestamps. Spec PO muốn ghi **từng câu có hướng dẫn** (focus câu → ghi → trim) — reuse `capture.ts`, thêm vòng lặp theo câu ở đợt sau (mục 8).
- **Lưu trữ & đồng bộ**: store v1 ở IndexedDB (`src/lib/lessons-store.ts`, ADR 0021; legacy localStorage migrate một lần). Validator `isLesson` (`lessons.ts:150-175`) kiểm các trường đã biết, **không cấm khoá lạ ở gốc Lesson** (chỉ `origin`/`source` bị giới hạn khoá) — nhưng `isPair` cần bổ sung kiểm trường mới nếu persist. Drive sync (`src/lib/sync.ts:142`) validate qua `isLessonStore` nên trường mới không phá sync **nếu** validator biết chúng; ngược lại bản cũ đọc store mới...
- **Ràng buộc sẵn có**: JS budget gate (`npm run perf:budget`, ADR 0046) — adapter/tools nạp lazy qua dynamic import (ADR 0148) nên không vào home chunk; mọi hiển thị highlight phải qua design token (`brand-tokens.css`, ADR 0025/0044), cấm hex/px cứng trong component.
- ADR template: 0148 (WebMCP) + 0137 (external create). Số tiếp theo sau 0162 = **0163** (repo có tiền lệ trùng số và `scripts/adr-duplicate-check.mjs`, ADR 0105 — file này giữ số duy nhất tại thời điểm viết).

## Câu hỏi grill (mỗi câu: khuyến nghị → PO trả lời theo spec, trích dòng spec quyết định)

| # | Câu hỏi | Khuyến nghị của engineer | PO trả lời (dòng spec) |
|---|---------|--------------------------|------------------------|
| Q1 | Persist trường mới vào `Lesson`/`SentencePair` thật hay chỉ ở lớp draft/import? Schema version? | Persist field tuỳ chọn trong `Lesson`/`SentencePair`, **giữ `LessonStore.version: 1`** (field vắng = mặc định như `note?` ADR 0146), bổ sung `isPair`/`isLesson` validate các field mới khi có mặt. Không bump version vì không field nào bắt buộc. | Spec 1–2: "add optional coverImageUrl…; add imageUrl,visualRef,…,tokens[]{…}" — mọi field mới đều optional → persist được, tương thích ngược. |
| Q2 | `audio.blobUrl` (object URL theo phiên) có persist không? | **Không.** blobUrl chỉ sống ở draft/phiên ghi; khi lưu bài, audio đi vào `audio-store` như hiện nay (một blob/bài hoặc blob từng câu nếu đợt ghi-từng-câu chọn vậy — xem Q9), còn `audio{status,durationMs,trimStartMs,trimEndMs,recordedAt}` persist, `blobUrl` bị strip khi serialize (JSON hoá/Drive/backup). | Spec 2 liệt kê `blobUrl` trong `audio{…}` nhưng spec không nói persist; code thật (`audio-store.ts:5`) đã tách blob khỏi JSON store. |
| Q3 | Precedence: `tokens[]` vs `highlightWords[]` khi cả hai có? Token sai khoảng (startChar>endChar, vượt độ dài text)? | `tokens` có và hợp lệ → dùng tokens, bỏ qua highlightWords. Token sai khoảng → **bỏ token đó + warning**, rơi về highlightWords cho phần còn lại; không bao giờ throw. | Spec 3: "highlightWords without tokens => case-insensitive span builder, no throw on special chars/missing" → tokens là đường chính, highlightWords là fallback. |
| Q4 | `endMs > durationMs`: clamp cứng hay chỉ warn? | **Warn + clamp khi lưu** (giữ dữ liệu gốc ở draft để user thấy), vì clip vượt cuối blob sẽ phát lỗi/runtime guard (ADR 0157). Ở draft preview chỉ warn. | Spec 1: "warn/clamp endMs>durationMs" — PO chọn cả hai: warn ở preview, clamp lúc persist. |
| Q5 | `draftId` lấy từ đâu khi /import chưa có draft store? | Tạo draft store tối thiểu trong đợt triển khai import-tool: một bản nháp trong bộ nhớ của trang /import (module-level ref cùng tabs), `draftId = crypto.randomUUID()` khi tool đổ vào; tool thứ hai gọi lại → thay draft cũ + warning (xem checklist). | Spec 4: "return status draft_ready_for_confirmation, draftId, sentence count, warnings[], nextAction confirm_import_then_record_tab_audio" — spec đòi draftId dù code chưa có → **việc tạo draft store là hạng mục triển khai**, không phải giả định có sẵn. |
| Q6 | Luồng confirm_admin: reuse `createLessonFromPairs` + nút Lưu sẵn có của /import, hay dialog WebMCP confirm (ADR 0148)? | Reuse nút Lưu của /import (user đã ở trang, sửa draft được); tool **không** tự confirm nữa. Dialog confirm cũ chỉ còn cho enrich/resegment/clean. | Spec 4: "do NOT persist directly; populate /import preview draft… nextAction confirm_import_then_record_tab_audio". |
| Q7 | Đổi hành vi tool import từ "confirm→ghi thẳng" (ADR 0148) sang "đổ draft" có phá tương thích agent cũ không? | Agent cũ gọi tool nhận `{ok:true,lessonId}`; trả `draft_ready_for_confirmation` là breaking cho agent đó. Giữ nguyên tên tool, đổi semantics, ghi rõ trong description; chấp nhận vì đây là quyết định PO (spec 4). Cần sửa test ADR 0148 tương ứng. | Spec 4 quyết định trực tiếp; mâu thuẫn với ADR 0148 được ghi nhận tại đây thay vì âm thầm đổi. |
| Q8 | Companion tools (`focus_lesson_sentence`, `set_sentence_audio_trim`) trong đợt này hay đợt sau? | **Đợt sau.** Đợt đầu chỉ: schema + token builder + import→draft. Tab-audio từng câu cần UI trạng thái ghi/trim + chính sách lưu blob từng câu (Q9) — tách batch riêng. | Spec 5 mô tả companion tools như phần của spec; spec không ấn định đợt → engineer đề xuất tách, PO xác nhận ở mục 9 (Q8 còn mở nếu PO muốn gộp). |
| Q9 | Ghi từng câu: một blob nguyên bài + clip (như hiện nay) hay blob riêng từng câu? | Blob riêng từng câu **gắn vào draft session**, khi lưu bài ghép/nối thành blob nguyên bài trong audio-store (giữ nguyên cơ chế phát hiện tại), `clip` vẫn là khoảng trong blob đó. Nếu ghi dở giữa chừng, clip đã ghi hợp lệ giữ nguyên. | Spec 5: "guided getDisplayMedia tab-audio sentence-by-sentence capture; graceful cancel/permission denial keeping prior clips" — "keeping prior clips" ngụ ý tích luỹ dần, tương thích cách ghép trên. |
| Q10 | URL allowlist cho `coverImageUrl`/`imageUrl`/`visualRef`: https tuyệt đối + relative an toàn; chặn `javascript:`, `data:text/html` — chặn bằng strip+warn hay fail toàn cục? | Strip field + warning, **không fail cả bài** (consistent Q3/Q4: dữ liệu xấu cục bộ → hạ cấp cục bộ). `data:image/*` — **spec chỉ nói "https/safe relative image URLs" (spec 1) và chặn `data:text/html` (spec 5)** → mặc định chỉ https + relative không scheme; `data:image/*` coi là DECISION NEEDED (mục 9). | Spec 1: "validate https/safe relative image URLs"; spec 5: "reject/strip javascript:/data:text/html URLs". |
| Q11 | `translation` thiếu/rỗng ở một câu: fail như `text` rỗng, hay chấp nhận? | Chấp nhận (như hiện nay: `vietnamese` rỗng được phép, /import có auto-translate — `external-tools.ts:112`). Chỉ warning ở draft. | Spec 3: "plain `English \| Nghĩa Việt` and minimal 10-sentence payloads still parse" — payload tối thiểu vẫn parse; code thật cũng cho phép. |
| Q12 | `recordingGuide{mode:"tab-audio"}` có ép buộc mode ghi của /import không? | Chỉ là **gợi ý hiển thị** ở draft (chọn trước nguồn ghi tab), user vẫn đổi sang mic/file như `RecordingPanel` hiện nay. | Spec 1 đặt trong `metadata.recordingGuide` (metadata = gợi ý) — không có chữ "ép buộc". |

## Quyết định

1. **Tên trường giữ nguyên như code thật** (`english`/`vietnamese`/`clip{startMs,endMs}`, `origin{url,type}`, `langPair`), spec PO map sang: `sourceUrl→origin.url`, `sourceType→origin.type`, `language/targetLanguage→langPair.practice/meaning`, `sentences→pairs`. Không thêm field trùng nghĩa.
2. **Lesson mới (tuỳ chọn hết)**: `coverImageUrl?`, `metadata?{thumbnailUrl?,durationMs?,level?:"beginner"|"intermediate"|"advanced",topicTags?:string[],recordingGuide?{mode?:"tab-audio",autoAdvance?:boolean,loopSentence?:boolean}}`. `level` sai enum → bỏ field + warning.
3. **Sentence mới (tuỳ chọn hết)**: `imageUrl?`, `visualRef?`, `highlightWords?:string[]`, `tokens?:{text,startChar,endChar,startMs?,endMs?,highlight?,note?}[]`, `speakingNotes?{focus?,ipaHint?,stressCues?:string[]}`, `audio?{status?:"pending"|"recorded"|"verified",durationMs?,trimStartMs?,trimEndMs?,recordedAt?}`. `blobUrl` **chỉ ở draft session, strip khi persist** (Q2). `note` hiện hữu (ADR 0146, max 240 ký tự) giữ nguyên, không trùng với `tokens[].note`.
4. **Token builder**: `tokens` hợp lệ thắng; thiếu tokens → span builder không phân biệt hoa thường từ `highlightWords`, ký tự đặc biệt/thiếu từ không bao giờ throw (Q3). Highlight render qua design token sẵn có (brand tokens), cấm màu cứng mới.
5. **Tool `import_lesson_from_external_source` đổi semantics** (thay phần ghi-thẳng của ADR 0148): validate → strip/clamp kèm `warnings[]` → đổ vào **draft store mới của /import** với `draftId` mới → trả `{status:"draft_ready_for_confirmation",draftId,sentenceCount,warnings,nextAction:"confirm_import_then_record_tab_audio"}`. **Không ghi store.**
6. **Confirm = nút Lưu hiện có của /import** chạy `createLessonFromPairs` đã mở rộng (Q6); các field mới được map vào `Lesson`/`SentencePair` tại điểm này. `endMs>durationMs` clamp tại đây (Q4).
7. **URL policy**: chấp nhận `https://…` và relative không scheme (`/…`, `./…`, đường dẫn tương đối sạch); strip+warn với `javascript:`, `data:text/html`, scheme lạ, relative chứa `//` đầu chuỗi trỏ host ngoài. Không fail toàn cục vì một URL xấu (Q10).
8. **Tương thích ngược**: mọi field mới optional; giữ `LessonStore.version: 1`; payload `English | Nghĩa Việt` qua `parseLines` (`lessons.ts:97`) và payload 10 câu tối thiểu (chỉ `text`) vẫn parse (spec 3). Validator `isLesson`/`isPair` bổ sung kiểm field mới **khi có mặt**; bản cũ đọc bài mới: field lạ bị bỏ qua bởi các constructor tường minh hiện tại — rủi ro chấp nhận được, ghi ở mục 10.
9. **JS budget**: schema/builder/draft-store nằm trong các module đã lazy-load theo /import + WebMCP adapter (dynamic import ADR 0148); không thêm gì vào home chunk. Chạy `perf:budget` trong PR triển khai.
10. **Companion tools** `focus_lesson_sentence` + `set_sentence_audio_trim`: đợt sau (Q8), reuse `captureTabAudio` (`capture.ts:5`); huỷ/quyền bị từ chối giữ clip đã ghi trước đó, không mất tiến độ.

## Batch triển khai đề xuất (tracer-bullet)

1. **B1 — Schema + validate + strip/clamp**: kiểu mới ở `lessons.ts`, validate trong `external-tools.ts` kèm warnings, mở rộng `createLessonFromPairs` map field mới; test tương thích ngược (payload tối thiểu, `English | Nghĩa Việt`).
2. **B2 — Token builder**: thuần trong `lessons.ts` (span builder + precedence tokens), dùng ở preview + stage; style qua token.
3. **B3 — Draft store + đổi tool import**: draft module cho /import, `draftId`, tool trả `draft_ready_for_confirmation`; sửa test ADR 0148; wire nút Lưu confirm (Q6).
4. **B4 — Companion tools + ghi từng câu**: `focus_lesson_sentence`, `set_sentence_audio_trim`, vòng ghi tab-audio từng câu trên `capture.ts`, ghép blob khi lưu (Q9); edge-case cancel/permission (mục 11).
5. Mỗi batch: typecheck + test liên quan + `perf:budget` (ADR-only PR này không chạy feature test).

## Backward-compat / migration

- Không migration dữ liệu: field mới vắng mặt trên mọi bài cũ = hành vi cũ (như `note?`, `origin?`).
- Store giữ `version: 1`; IndexedDB không đổi schema.
- Drive sync: validator học field mới (Q1) nên bài giàu đồng bộ được; máy chạy bản cũ nhận bài giàu sẽ validate được ở gốc Lesson (khoá lạ không bị cấm) nhưng field mới bị constructor tường minh bỏ qua khi ghi lại — mất field khi round-trip qua bản cũ, chấp nhận cho đợt này.
- Backup/export (`backup.ts`): JSON hoá tự mang field mới; `audio.blobUrl` không bao giờ vào JSON (strip trước serialize).

## Edge cases checklist (cho đợt triển khai)

- [ ] Gọi import tool **hai lần liên tiếp**: draft cũ bị thay, warning "previous draft discarded" (Q5); không nhân đôi bài.
- [ ] URL xấu: `javascript:…`, `data:text/html,…`, `//evil.com/x.png`, relative `../` — strip + warning đúng câu/bài đó, bài vẫn import được.
- [ ] `data:image/png;base64,…` — theo quyết định mục 9 (mặc định strip).
- [ ] Huỷ chọn tab / từ chối quyền ghi (`getDisplayMedia` reject): clip các câu đã ghi giữ nguyên, câu đang ghi ở trạng thái cũ, không crash (spec 5).
- [ ] Ghi lại **một câu** (re-record): chỉ thay audio/clip của câu đó; câu khác không đổi; `audio.status` về `recorded`, xoá `verified`.
- [ ] Timestamp ngoài tầm: `endMs>durationMs` (warn+clamp Q4), `startMs<0`, `endMs<startMs` → clip bị bỏ + warning (pattern `validClip` hiện hữu `external-tools.ts:44`).
- [ ] Thiếu `translation` ở vài câu: chấp nhận, warning ở draft, auto-translate của /import xử lý tiếp (Q11).
- [ ] `tokens` khoảng sai/vượt độ dài text, `highlightWords` chứa regex-special chars, từ không có trong câu: bỏ phần sai + warning, không throw (spec 3).
- [ ] `startChar/endChar` không khớp `text` của token: coi token không hợp lệ → fallback highlightWords (Q3).
- [ ] Payload chỉ có `text` (10 câu tối thiểu) và payload dạng `English | Nghĩa Việt`: parse như hiện tại (spec 3).
- [ ] `level` ngoài enum, `topicTags` lẫn phần tử không phải string: bỏ phần sai + warning.
- [ ] Mở /import khi chưa có draft / draft của tool khác: hiển thị rỗng an toàn, không lỗi.

## Rejected alternatives

- **Đổi tên trường hiện hữu theo spec** (`sentences`, `clipStartMs`…): phá mọi consumer + store cũ — bị bác, map ở biên import (Quyết định 1).
- **Bump `LessonStore.version` lên 2**: không field bắt buộc nào mới → bump thừa, rủi ro tương thích lớn hơn lợi ích — bị bác (Q1).
- **Persist `blobUrl`**: object URL chết sau reload và không serialize được — bị bác (Q2).
- **Fail toàn cục khi một URL/token/clip sai**: spec đòi graceful (warnings) — bị bác (Q3, Q4, Q10).
- **Giữ semantics "confirm→ghi thẳng" của ADR 0148**: mâu thuẫn trực tiếp spec 4 — bị bác, ghi nhận breaking cho agent cũ (Q7).
- **Một blob riêng từng câu lưu thẳng vào audio-store**: phá cơ chế phát clip hiện tại (`audio-store.ts` một blob/bài) — bị bác ở đợt này, ghép khi lưu (Q9).

## Kiểm chứng của phiên PO

Đọc trực tiếp: `src/lib/lessons.ts` (kiểu + validator + parse), `src/lib/external-tools.ts:1-145`, `src/lib/webmcp-tools.ts` (toàn bộ), `src/app/import/page.tsx` (draft = state, điểm lưu dòng 546-566), `src/app/import/recording-panel.tsx` + `src/lib/capture.ts` (tab audio nguyên bài), `src/lib/lessons-store.ts`, `src/lib/sync.ts:142`, ADR 0148 làm mẫu văn phong; số ADR kế tiếp 0163 sau 0162.

## 9. Điểm còn mở — DECISION NEEDED FOR USER

- **Q8**: Companion tools (`focus_lesson_sentence`, `set_sentence_audio_trim`) tách đợt sau (khuyến nghị engineer) hay gộp vào đợt schema/import đầu tiên?
- **`data:image/*` URL**: strip như URL xấu (khuyến nghị, đúng chữ "https/safe relative" spec 1) hay cho phép cho ảnh nhúng?
- **Q9 biến thể**: Khi lưu bài sau ghi từng câu, ghép blob từng câu thành một blob nguyên bài (khuyến nghị) hay nâng audio-store lên nhiều blob/bài (đụng cơ chế phát + backup)?

Frontier: 3 điểm trên là toàn bộ điểm mở; phần còn lại đã có quyết định ở mục Quyết định.
