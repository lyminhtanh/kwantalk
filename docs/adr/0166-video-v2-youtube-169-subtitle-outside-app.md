## Mở lại quyết định (supersession một phần theo PO-V2, 2026-12-14)

PO-V2-4/5 thay thế **quyết định 7** của ADR 0165 và cách bố trí caption-over-app ở
supersession Remotion ngày 2026-12-13. Phần lõi portable còn lại của ADR 0165 giữ nguyên:
LangGraph + `human_review` interrupt cứng trước capture/TTS, Playwright capture UI thật,
retry theo cảnh/stage, edge-tts `vi-VN-HoaiMyNeural` chính (adapter interface), TTS fallback
thủ công qua env, thời lượng đo thật nuôi SRT + timing cảnh, verify ffprobe. Các adapter
(capture/render/tts) nằm trong `tools/video-pipeline/` ngoài bundle người học; pipeline là
tooling-side, không import từ `src/app/*`.

1. **16:9 thay 9:16 (PO-V2-4)**: canvas đầu ra **1920×1080, 30fps** (chuẩn YouTube, xem
   `tools/video-pipeline/docs/research-youtube-video-standard.md`). `BATCH1_ASPECTS={"16:9"}`,
   mặc định `aspect="16:9"`, hằng số render `W,H=1920,1080`, composition Remotion 1920×1080,
   verify ffprobe kiểm 1920×1080. Đường fallback `engine="ffmpeg"` cũng pillarbox về
   1920×1080 (không crop `cover` như bản cũ ở 720×1280). Render 9:16 cũ vẫn là artifact
   lịch sử hợp lệ; V2 không render dual-aspect.
2. **Phụ đề không bao giờ đè lên app (PO-V2-5, invariant)**: app clip nằm trong **app region
   riêng** ở phía trái canvas — pillarbox full-height 1080, rộng 499px (tỉ lệ capture
   390×844), `objectFit:'contain'`, không bao giờ `cover`. Phụ đề cháy nằm trong **right
   panel** ngoài app region, căn dưới, tối đa 2 dòng, ≥36px tại khung 1920. Theo cấu trúc:
   `subtitle rect ∩ app rect = ∅` trong mọi cảnh có app. Cảnh title là ngoại lệ duy nhất
   (full-canvas, không có app UI). Fallback đã phê duyệt nếu cần: app 1920×900 trên +
   subtitle bar y=900–1080 — invariant vẫn giữ.
3. **Seed trước capture (PO-V2-1)**: capture tiêm fixture xác định vào Playwright context
   mới trước lần tải đầu (`video_pipeline/seed.py`): store thật theo shape đã kiểm chứng
   trong code (`LessonStore{version:1,lessons[]}`, `src/lib/lessons.ts`; storage chính
   IndexedDB `kwankii-lessons/kv`, legacy localStorage `pimsleur.custom-lessons.v1` được
   migrate khi mở — seeding qua legacy key trước load); ≥2 bài (bài mẫu + bài có tiêu đề
   "Du lịch ở Hà Nội"), bài thứ hai ở giữa tiến độ (`currentIndex=1/4`, chưa hoàn thành),
   ≥1 câu khó đã chấm (`difficult=true` + `grades`), UI tiếng Việt
   (`kwankii.settings.v1.uiLang="vi"`), prompt nói tắt (`speakingPrompt="off"` — không rò
   modal micro vào clip). Không frame nào được hiện library/progress trống kiểu first-run.
4. **Mỗi cảnh có mục đích + highlight đo thật (PO-V2-2/3/6)**: bảng kịch bản V2
   s0-title..s5-grade trong `graph.py:DEFAULT_SCENES` (purpose + narration nêu đúng phần tử
   đang hiện). Cảnh no-op `show_sentence_counter` bị loại, thay bằng `show_progress` (đọc
   counter thật ở `h2` "Câu 2/4" của player). Highlight s1–s5 không còn luôn `null`: rect đo
   từ `getBoundingClientRect()` tại thời điểm capture, map vào app-region space của canvas
   1920×1080, lưu trong scene props. Camera: tĩnh theo cảnh, hard cut theo nhịp hành động;
   slow push-in 1.0→1.05 chỉ trên cảnh có highlight mục tiêu lớn (`push_in`, s2-progress),
   scale quanh tâm điểm nhấn, app-region `overflow:hidden` nên không tràn sang panel phụ đề.
5. **Verify V2**: ffprobe 1920×1080, đúng 1 audio stream, duration ≈ Σ thời lượng đo thật
   ±2s, không cảnh im lặng; evidence = frame trích tại điểm giữa từng cảnh từ mp4 cuối,
   đối chiếu cột purpose trước merge. Ngoài phạm vi (không đổi so với ADR 0165 §5):
   publishing/upload, multi-topic, entry point trong app, chạy video trong CI,
   `tap_grade_not_ok` thành cảnh riêng.
