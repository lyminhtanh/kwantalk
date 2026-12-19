# 0169 — Giọng đọc ngoại tuyến qua CF Function (Worker /tts) dùng edge-tts

Status: proposed (2026-12-18, PO session; xem mã trong worktree feat/offline-voice-edge-tts)

## PO statement (lời người dùng)

Hỗ trợ tải giọng đọc từ **mọi ngôn ngữ** bằng edge-tts (thư viện đã dùng trong pipeline video), lưu voices về máy, phát cả câu nguồn lẫn câu đích ngay cả khi khóa màn hình/mất mạng. Endpoint phục vụ qua CF Function — user muốn Worker của chính mình, không dùng dịch vụ chung của KwanTalk.

Amends: ADR 0002 (giọng trình duyệt cho bài tự tạo), ADR 0004/0008/0010 (voice cache, lưu clip, phát không cần Worker), ADR 0169 (âm thanh bài feed hệ thống — nếu có sẵn trong nhánh này).

## Code inspected (origin/main c62be726, `feat/offline-voice-edge-tts`)

- **Worker `/tts` hiện tại** (`cloud-voice/worker/index.js:626-648`): POST JSON `{text, speaker}`, dùng Workers AI `@cf/deepgram/aura-1` (tiếng Anh), trả MP3, `Cache-Control: private, max-age=31536000`. Bảo vệ: `origin_not_allowed` (ALLOWED_ORIGINS), `APP_KEY` Bearer, `MAX_CHARS=500`, `SPEAKERS` tiếng Anh. `wranglert.toml`: `[ai] binding = "AI"`, không có `nodejs_compat`.
- **Cloud engine client** (`src/features/cloud-voice/engine.ts`): gọi `POST /tts`, lưu clip qua `clipStore.put(key, blob)` (`key = clipStore.clipKey(speaker, text)`), hẵng ngừng khi 429 quota. Chỉ tiếng Anh (`supports` langBase === "en").
- **Voice cache** (`src/lib/voice-cache.ts`): IndexedDB `kwankii-voice`, store `clips`, `MAX_VOICE_BYTES=100 MB`, LRU eviction, `clipKey(speaker, text)` = `${VOICE_MODEL}|${speaker}|${text}` — **chưa có ngôn ngữ**. `allTextsStored` (badge "Đã tải") chỉ so sánh văn bản, chưa theo ngôn ngữ.
- **Prefetch UI** (`src/app/my-lessons/page.tsx:59-62`, `card.downloadBtn` "Tải xuống", `card.prefetching`, `card.downloadedBtn`): `prefetchVoiceClips(sentences=[pair.english], voices.en, onProgress)` — chỉ câu tiếng Anh, chỉ khi cloud voice bật.
- **Playback** (`src/app/providers.tsx:558-564`, `speakWithFallback(ENGINES,...)`): `ENGINES = [browserEngine]` + cloud engine nếu package tải; browser engine là fallback cuối cùng (`src/lib/speech/index.ts:12`). `src/lib/speech/browser.ts` Web Speech API (không khóa màn hình đảm bảo).
- **edge-tts trong tooling** (`tools/video-pipeline/video_pipeline/tts.py`): `edge_tts.Communicate(text, voice)` lưu MP3, retry 6 lần backoff 20s, ffprobe đo thời lượng. Không có `edge-tts-universal` trong repo nữa — cần thêm vào Worker.

## Grill decisions

Mỗi quyết định: câu hỏi, khuyến nghị, câu trả lời PO (từ lời người dùng). `ĐÃ CHỐT` / `CẦN NGƯỜI DỤNG QUYẾT ĐỊNH`.

### D1 — Endpoint: edge-tts trong Worker của mình hay khác?

**Câu hỏi:** Thêm edge-tts vào Worker `/tts` của học viên (`cloud-voice/worker/index.js`) dùng `edge-tts-universal` (TypeScript, Web API chuẩn, chạy Edge runtime), bật `nodejs_compat` nếu cần, trả `ReadableStream` pipe trực tiếp (tránh đệm 128 MB RAM), hay dùng dịch vụ khác?

**Khuyến nghị:** Thêm vào Worker `/tts` của học viên. edge-tts-universal chỉ dùng Web API chuẩn, chạy trên Cloudflare Workers. Trả stream trực tiếp từ edge-tts vào `new Response(stream, {headers: {"Content-Type": "audio/mpeg"}})`. Không lưu key/token chung — mỗi học viên tự có APP_KEY và Worker của mình (ADR 0001: app không chạy server chung).

**Rủi ro (nói rõ):** Microsoft có thể chặn IP datacenter Cloudflare (lỗi 403, thay đổi thuật toán token). Không có SLA, không miễn phí đảm bảo. Khi edge-tts hỏng, fallback tự động sang giọng trình duyệt theo thứ tự hiện tại (ADR 0085/0087) — học viên vẫn học được, có thông báo một lần mỗi phiên.

**Câu trả lời PO:** Người dùng xác nhận: "1. use edge-tts, 2. cf có thể bị edge-tss chan => can test thu truoc kha nang", và "Tự tích hợp vào Worker của bạn". ✅ ĐÃ CHỐT: edge-tts trong Worker của học viên, **bắt buộc kiểm thử khả năng trước khi merge** (test thật edge-tts trong Worker, xem 403/chặn IP).

### D2 — Phạm vi ngôn ngữ và câu đọc

**Câu hỏi:** Tạo giọng cho tất cả ngôn ngữ trong bài? Phát cả câu nguồn (english) và câu đích (vietnamese)? Cặp ngôn ngữ nào được ưu tiên?

**Khuyến nghị:** Mọi câu trong bài: cả câu nguồn lẫn câu đích, theo ngôn ngữ thực tế của cặp (không giới hạn en/vi). edge-tts chọn voice theo mã ngôn ngữ (ví dụ `vi-VN-HoaiMyNeural` mặc định cho tiếng Việt, `en-US-AriaNeural` cho tiếng Anh, đồng nhất với ADR 0169 feed hệ thống). Khuyến nghị người dùng chọn voice mặc định mỗi ngôn ngữ trong Cài đặt giọng, có thể đổi.

**Câu trả lời PO:** Người dùng muốn "every lesson can gen and download and store voices locally and play both source and target sentences even when screen log" — tất cả câu, cả hai dòng, mọi ngôn ngữ có trong bài. ✅ ĐÃ CHỐT.

### D3 — Khóa cache và lưu trữ cục bộ

**Câu hỏi:** Clip key thêm ngôn ngữ chưa? Lưu voice vào IndexedDB voice cache (`MAX_VOICE_BYTES=100 MB`, LRU) như giọng đám mây? Nhập/xuất sao lưu có mang voice cache không?

**Khuyến nghị:** Thêm `lang` vào clip key: `${VOICE_MODEL}|${speaker}|${lang}|${text}` (để câu cùng văn bản nhưng khác ngôn ngữ không đè nhau). Lưu vào voice cache hiện có (100 MB, LRU). Voice cache là dữ liệu có thể sinh lại, không bắt buộc trong sao lưu (ADR 0008: tuỳ chọn khi học viên chọn "kèm Giọng đã lưu"). Badge "Đã tải" (`allTextsStored`) phải tính theo từng ngôn ngữ của câu (ngôn ngữ câu nguồn + câu đích) thay vì chỉ văn bản.

**Câu trả lời PO:** Ngụ ý từ "lưu voices locally" và "nghe được không cần mạng". ✅ ĐÃ CHỐT: thêm `lang` vào key, dùng voice cache hiện có, không bắt buộc trong sao lưu.

### D4 — Phát ngoại tuyến và khi khóa màn hình

**Câu hỏi:** Phát voice đã lưu khi mất mạng? Khi khóa màn hình/app ở trước?

**Khuyến nghị:** Voice đã lưu trong IndexedDB → tạo `URL.createObjectURL(blob)` → `<audio>` phát, không cần mạng (ADR 0010: stored clip plays without Worker/network). Khi khóa màn hình: audio phần tử có thể tiếp tục (giống ADR glossary "Nghe nền"), nhưng browser voice có thể dừng — voice cache được ưu tiên, và người dùng được thông báo nếu trình duyệt không duy trì âm thanh nền.

**Câu trả lời PO:** "even when screen log" = khóa màn hình. ✅ ĐÃ CHỐT: phát voice cache khi ngoại tuyến, ưu tiên trước giọng trình duyệt.

### D5 — Tải xuống bài học / tiến trình / lỗi trên thẻ thư viện

**Câu hỏi:** Nút "Tải xuống" trên thẻ bài học tải voice của cả bài (nguồn + đích)? Hiện tiến trình như thế? Xử lý lỗi như thế?

**Khuyến nghị:** Dùng lại `card.downloadBtn` và `prefetchVoiceClips` hiện có (`src/app/my-lessons/page.tsx`), nhưng gọi cho **cả hai** mảng câu (`pairs.map(p => p.english)` và `pairs.map(p => p.vietnamese)`), theo voice đã chọn mỗi ngôn ngữ. Hiển thị tiến trình `đã/tổng`, nút bị tắt khi đang tải, "Đã tải" khi xong. Lỗi: thông báo neutral (`notice.playbackFail` / key mới `notice.voiceDownloadFail`), không chặn học, cho phép tải lại.

**Câu trả lời PO:** Ngụ ý từ "download and store voices locally". ✅ ĐÁ CHỐT.

### D6 — Giọng mặc định và lựa chọn voice mỗi ngôn ngữ

**Câu hỏi:** Người học chọn voice riêng cho tiếng nguồn và tiếng đích? Voice mặc định là gì?

**Khuyến nghị:** Thêm setting chọn voice cho mỗi ngôn ngữ của cặp (ví dụ tiếng Việt: `vi-VN-HoaiMyNeural`, tiếng Anh: `en-US-AriaNeural`), lưu vào `kwankii.voiceprefs`-family (đã có `speech/prefs.ts`). Khi chưa chọn, dùng mặc định theo ngôn ngữ. Cloud voice (tiếng Anh qua Workers AI) giữ nguyên làm engine riêng, không bị ảnh hưởng.

**Câu trả lời PO:** Người dùng muốn edge-tts cho mọi ngôn ngữ. Cần thêm lựa chọn voice để không gán cứng. ⚠️ CẦN NGƯỜI DỤNG QUYẾT ĐỊNH: có nên thêm UI chọn voice mỗi ngôn ngữ trong Cài đặt phát ngay PR đầu, hay dùng mặc định và sau?

### D7 — Bài đã import trước / khóa feed

**Câu hỏi:** Bài học đã import trước khi có tính năng này được tạo voice tự động không? Feed hệ thống (ADR 0169 feed audio) có ảnh hưởng không?

**Khuyến nghị:** Không tạo tự động cho bài cũ — chỉ tạo khi học viên bấm "Tải xuống" trên bài đó. Feed hệ thống (âm thanh đã tạo sẵn trong KV, key `tts:<lang>:<hash>`) hoạt động song song, không đổi. Bài mới có `en_audio_key`/`vi_audio_key` sẽ dùng feed audio trước (ADR 0169 thứ tự phát), voice cache dùng cho cả hai.

**Câu trả lời PO:** Ngụ ý "every lesson" nhưng tạo tự động cho hàng ngàn bài cũ tốn quota và không mong đợi. ✅ ĐÁ CHỐT: chỉ tạo khi yêu cầu, không đổi feed.

## Decision table

| # | Quyết định | Kết quả | Trạng thái |
|---|-----------|---------|-----------|
| D1 | Endpoint | Thêm edge-tts vào Worker `/tts` của học viên (`edge-tts-universal`, stream trả về, `nodejs_compat` nếu cần), mỗi học viên tự có APP_KEY + Worker | ĐÁ CHỐT (từ lời người dùng) |
| D2 | Phạm vi | Tất cả câu bài, cả câu nguồn lẫn câu đích, mọi ngôn ngữ có trong bài | ĐÁ CHỐT |
| D3 | Cache key | Thêm `lang`: `${MODEL}|${speaker}|${lang}|${text}`, voice cache 100 MB LRU, không bắt buộc trong sao lưu, badge tính theo ngôn ngữ | ĐÁ CHỐT |
| D4 | Phát ngoại tuyến/khóa màn | Phát voice cache qua `<audio>` objectURL, không cần mạng; ưu tiên trước giọng trình duyệt; thông báo nếu trình duyệt không duy trì âm thanh nền | ĐÁ CHỐT |
| D5 | Tải xuống bài | Dùng lại `card.downloadBtn` + `prefetchVoiceClips`, cả hai mảng câu nguồn/dịch, tiến trình `đã/tổng`, lỗi neutral | ĐÃ CHỐT |
| D6 | Voice mỗi ngôn ngữ | Thêm setting chọn voice mỗi ngôn ngữ cặp, mặc định theo ngôn ngữ | CẦN NGƯỜI DỤNG QUYẾT ĐỊNH |
| D7 | Bài cũ / feed | Không tạo tự động bài cũ, chỉ khi bấm Tải xuống; feed hệ thống không đổi | ĐÁ CHỐT |

## Triển khai (batches — phiên sau, KHÔNG trong PR này nếu D6 chưa chốt)

- **B1 — Worker edge-tts:** thêm dependency `edge-tts-universal` vào `cloud-voice/`, bật `nodejs_compat` trong `wrangler.jsonc` nếu cần, mở rộng `/tts` nhận `{text, lang, speaker?}`, trả stream MP3, kiểm thử thật (không bị chặn IP/403), thêm test worker cho tiếng Việt + tiếng Anh.
- **B2 — Client cache + prefetch:** clip key thêm `lang` (`voice-cache.ts`), `prefetchVoiceClips` nhận cả `english` và `vietnamese` (hoặc toàn bộ câu theo ngôn ngữ cặp), `allTextsStored` tính theo từng ngôn ngữ, badge "Đã tải" chuẩn.
- **B3 — UI tải xuống:** thẻ thư viện hiển thị nút tải + tiến trình cho cả hai dòng, thông báo lỗi neutral, i18n vi+en mới (`card.voiceDownloadFail`, `notice.voiceDownloadFail` nếu cần).
- **B4 — Phát ngoại tuyến:** ưu tiên voice cache trong trình phát câu (`src/app/providers.tsx` `speakWithFallback` thứ tự: cache → hệ thống → cloud → trình duyệt), phát khi mất mạng/khóa màn hình.
- **B5 — ADR + test + gate:** unit test worker edge-tts, unit test clipKey với lang, e2e tải+xem badge+phát ngoại tuyến, lint/typecheck, ADR file tồn tại trên nhánh PR.

## Hệ quả

- Giọng đọc không bị giới hạn en/vi; mỗi câu có voice riêng theo ngôn ngữ.
- edge-tts không chính thức, có thể bị Microsoft chặn IP Cloudflare — phải kiểm thử thật trước merge, và có fallback giọng trình duyệt để học không bị ngừng.
- Mỗi học viên tự triển khai Worker của mình (APP_KEY riêng), app không quản lý key chung.
- Voice cache chia sẻ 100 MBLRU; tiếng cùng văn bản nhưng khác ngôn ngữ không bị đè (do thêm `lang` vào key).
- Không thay đổi feed hệ thống (ADR 0169) và không tạo voice tự động cho bài cũ.

## Mở lại

Nếu kiểm thử Worker cho thấy edge-tts bị chặn 403 từ IP Cloudflare, dự phòng là tạo voice trước bằng tooling (edge-tts local) rồi upload lên Worker/KV, hoặc dùng Workers AI đa ngôn ngữ nếu có — đây là sự thay đổi D1, cần phiên PO mới.
