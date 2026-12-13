# 0165 — Pipeline video hướng dẫn bằng LangGraph (Python) + Playwright + FFmpeg: tracer bullet một video mẫu 30 giây

- Trạng thái: Chấp nhận (PO-A1..A8 + ruling orchestrator) — batch 1 triển khai trong PR này
- Ngày: 2026-12-13

## Bối cảnh (đối chiếu code thật, 2026-12-13)

- **LangGraph đã có trong repo** nhưng là bản JS cho assistant trong bundle (`package.json` `@langchain/langgraph`, ADR 0017: ~275 kB gzip, lazy-load). Pipeline video là việc tooling-side, không được vào bundle người học → dùng Python LangGraph ở `tools/video-pipeline/`, không import từ `src/app/*`.
- **Chưa có Remotion/FFmpeg/TTS server-side** trong repo. Speech trong app là browser-TTS không xác định (ADR 0085, ADR 0087) — không dùng cho track thuyết minh render.
- **UI thật đủ selector cho capture**: `stage-loop-sentence` («Tự lặp», `src/app/app-chrome.tsx:254`), `stage-rate` + `stage-rate-option-0.75` (picker tốc độ, `app-chrome.tsx:285-293`; `RATES=[0.75,1,1.25]` ở `providers.tsx:39` — affordance 0.75x đã kiểm chứng lúc triển khai), hàng tự chấm `self-grade-stopped`/`self-grade` với nút «Ổn»/«Chưa ổn» (`app-chrome.tsx:373,407`; nhãn ở `src/lib/i18n.ts:565-566`), counter «câu n/total» (`i18n.ts:571`).
- **Bài mẫu có sẵn**: `buildSampleLesson()` (`src/lib/lessons.ts:283`, id `kwankii-sample-v1`) được seed tự động khi tải app lần đầu (`src/app/providers.tsx:315`) — capture dùng đúng bài bundled này trên dev server local, không dữ liệu người dùng thật.
- **Số ADR**: guard `scripts/adr-duplicate-check.mjs` (ADR 0105) đã chạy lúc viết; max hiện hữu 0164 → ADR này là **0165**.

## Quyết định

1. **Graph** (`tools/video-pipeline/video_pipeline/graph.py`): `validate_brief → generate_script → human_review ◆INTERRUPT → validate_script → plan_capture → capture_ui → tts_and_captions → assemble/render_video → verify_output → END`. `human_review` là interrupt cứng (approve/edit/abort qua state file JSON ở CLI): không file capture/TTS nào được tạo trước khi duyệt (test `test_graph_pauses_at_human_review_with_no_artifacts`); abort → 0 artifact.
2. **Render = FFmpeg** (PO-A3): normalize từng clip về 720×1280@30, trim/pad đúng `duration_sec` đo thật, concat, mux thuyết minh, loudnorm, burn-in SRT. Remotion hoãn tới khi có cảnh cần motion graphics (mở lại theo PO §5).
3. **TTS = adapter local `espeak-ng -v vi`** sau interface `TTSAdapter` (`tts.py`): không key, không tốn phí; cloud TTS sau này là thay adapter, không đổi graph. `duration_sec` đo từ WAV thật ghi đè `planned_duration_sec` — SRT dựng từ thời lượng đo.
4. **Capture = Playwright Python** vào dev server local (`--start-dev-server`), viewport 390×844, record video từng cảnh. `ui_action` là enum đóng (`open_practice`, `show_sentence_counter`, `toggle_loop_sentence`, `set_speed_075`, `tap_grade_ok`, `tap_grade_not_ok`) map sang `data-testid`/nhãn thật; cảnh thiếu affordance (ví dụ picker 0.75x vắng) → `CaptureError` → retry → interrupt, không giả lập UI.
5. **Retry theo từng cảnh + từng stage** (`retry_counts[scene][stage]`, capture/TTS ≤2, render ≤1): cạn lượt luôn leo lên interrupt (skip scene / abort), không loop vô hạn, không một counter toàn cục.
6. **State theo PO §3**: `kind: ui_capture|overlay|title`, `review_status`, `engine: "ffmpeg"`, `source_lesson_id?`, `status/error` từng cảnh; path workspace-relative, output gitignored. **Không secret trong state** — credential chỉ từ env.
7. **Batch 1 = 9:16 duy nhất** (ruling orchestrator); captions **cả burn-in lẫn sidecar `.srt`**. Publishing/upload, 16:9, marketing beyond title/overlay, entry point trong app, chạy CI — đều ngoài batch này (PO-A6, §5).
8. **Verify chốt bằng ffprobe**: duration ≈ tổng thời lượng cảnh đo (±2s), đúng 1 audio stream, video 720×1280; fail → interrupt kèm report, không tự render lại.

## Hệ quả

- Một lệnh local tạo `output.mp4` + `captions.srt` (~30s, 9:16) từ kịch bản duyệt tay; bằng chứng thị giác = frame trích từ mp4 trong PR.
- espeak-ng vi cho giọng máy local — chất lượng đủ cho tracer; đổi giọng là quyết định sau khi có ≥3 video mẫu thật.
- Pipeline hoàn toàn ngoài bundle; `src/app/*` không đổi (trừ topping: không có). Chi phí duy nhất là tooling Python + ffmpeg/espeak-ng trên máy dev.
- Khi cảnh cần overlay động/highlight tracking mà FFmpeg drawtext không làm sạch được → mở lại PO §5 (Remotion) bằng bằng chứng cụ thể.

## Kiểm chứng của phiên PO

PO-A1..A8, graph §2, state §3, batch §4, acceptance §4 (ffprobe 25–35s/9:16/1 audio, SRT cue = cảnh có thuyết minh, interrupt trước side-effect, retry bound forced-failure, `npm run test:unit` + ADR guard pass, ADR cùng PR).

## Mở lại quyết định (supersession một phần) — bằng chứng chất lượng từ người dùng, 2026-12-13

Người dùng đã xem `output.mp4` bản FFmpeg+espeak-ng đầu tiên và **chặn merge**: giọng máy và phụ đề cháy (burn-in 22px) không đạt. Quyết định sau đây **thay thế** quyết định 2 (Render) và 3 (TTS) ở trên; **toàn bộ phần còn lại không đổi**: LangGraph graph + human_review interrupt (quyết định 1), Playwright capture UI thật (4), retry theo cảnh/stage (5), state schema trừ `engine` (6), batch 9:16 + publishing ngoài phạm vi (7), verify bằng ffprobe (8). Đây là supersession minh bạch trong cùng ADR, không viết lại âm thầm ADR khác.

1. **Render = Remotion** (`tools/video-pipeline/remotion/`, pin `remotion`/`@remotion/cli` 4.0.549, React 19): composition `GuideVideo` 720×1280@30 render clip capture full-bleed + caption band kiểu token (48px, nền bán trong suốt, canh giữa, theo cue từng cảnh), title scene, hỗ trợ highlight box tùy chọn từng cảnh qua props (`null` trong mẫu này). `state.engine="remotion"` là mặc định; FFmpeg chỉ còn vai trò loudnorm sau render và đường fallback cũ (`engine="ffmpeg"`). Cả caption Remotion lẫn sidecar `captions.srt` đều được giữ.
   - **License/chi phí Remotion**: Remotion là mã nguồn mở theo giấy phép Remotion License (free cho cá nhân/team nhỏ theo điều khoản của hãng; dùng thương mại quy mô lớn cần license trả phí). Batch này là tooling nội bộ local, không phát hành sản phẩm nhúng Remotion runtime; không tốn phí ở quy mô hiện tại. Nếu dùng cho sản xuất thương mại lớn → mua license hoặc đánh giá lại trước khi mở rộng.
   - Ghi chú vận hành: trên máy dev này, headless-shell mặc định của Remotion setup timeout 30s; `render.py` tự phát hiện Chromium đầy đủ của Playwright (`~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome`) và truyền `--browser-executable` (ghi đè bằng env `REMOTION_BROWSER_EXECUTABLE`).
2. **TTS = edge-tts neural tiếng Việt** làm adapter chính sau interface `TTSAdapter` sẵn có: mặc định `vi-VN-HoaiMyNeural`, thay thế `vi-VN-NamMinhNeural` (env `VIDEO_TTS_VOICE`). Không key, không chi phí. `espeak-ng` giữ vai trò **fallback thủ công duy nhất** qua `VIDEO_TTS=espeak` — không bao giờ lặng lẽ thay thế khi mạng edge lỗi (adapter retry có backoff vì endpoint này rate-limit theo burst: `ConnectionClosedBeforeAudio`, rồi mới leo lên interrupt). Thời lượng đo thật (ffprobe của mp3) vẫn ghi đè `planned_duration_sec` và nuôi cả SRT lẫn timing cảnh Remotion.
3. **Bằng chứng mẫu mới**: pipeline chạy trọn một lượt local (capture → edge-tts → Remotion → loudnorm → ffprobe verify): 28.30s theo ffprobe, 720×1280, 1 audio AAC không im lặng (mean −19.5 dB), `captions.srt` 6 cue; frame trích tại 2s/7s/16s/25s khẳng định caption band đọc rõ và UI thật hiển thị (một vết nhiễu đã biết: cảnh mở đầu còn sót modal xin quyền micro trong clip — dismiss đã được siết trong capture cho các lượt sau).
4. **Sửa kèm ngoài phạm vi pipeline**: `src/app/globals.css` ở HEAD chứa typo `<.guide-note` làm CSS parse fail (app trả 500, không capture được). PR này kèm sửa 1 dòng đó — không liên quan video pipeline nhưng là điều kiện tiên quyết để dev server chạy.
