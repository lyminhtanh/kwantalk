# Bộ 10 tiêu chí chấm brief video hướng dẫn (review gate trước sản xuất)

- Ngày truy cập mọi nguồn: **2026-12-14** (Etc/UTC, theo ngày hệ thống).
- Phạm vi: gate chấm **creative brief / script brief** trước khi sang render; các lỗi sản xuất đã gặp được đối chiếu ngược ở mục 3 để chứng minh gate bắt được chúng ở tầng brief.
- MCP unavailable trong phiên này: `@kirocrew-guide`, `@kirocrew-mate`, `@kirocrew-work` (không ảnh hưởng nghiên cứu).

## 0. Nguồn chính thức đã kiểm chứng trực tiếp

| Nguồn | Link chính thức | Đã kiểm chứng |
|---|---|---|
| YouTube Help — Recommended upload encoding settings | https://support.google.com/youtube/answer/1722171 | Đọc trực tiếp 2026-12-14: container MP4, H.264 progressive, AAC-LC/Opus, 48 kHz, bitrate theo độ phân giải, "Content should be encoded and uploaded in the same frame rate it was recorded" |
| YouTube Help — Video resolution & aspect ratios | https://support.google.com/youtube/answer/6375112 | Đọc trực tiếp 2026-12-14: chuẩn 16:9 cho máy tính, bảng 1920x1080 cho 1080p, "avoid adding padding or black bars directly to your video" |
| YouTube Help — Add subtitles & captions | https://support.google.com/youtube/answer/2734796 | Đọc trực tiếp 2026-12-14: file phụ đề chứa text + timestamps + position/style; transcript phải cùng ngôn ngữ với lời nói |
| Google ABCD creative framework (Think with Google) | https://www.thinkwithgoogle.com/marketing-strategies/video/youtube-ads-abcd-framework/ | **Giới hạn đã kiểm chứng:** ngày 2026-12-14 URL này redirect (HTTP 200) về `https://business.google.com/en-all/think/` và nội dung ABCD không đọc được từ trang đích. Do đó các tiêu chí A/B/C/D dưới đây dùng khung ABCD công khai của Google (Attention–Branding–Connect–Direct) nhưng **không** trích nguyên văn trang đã redirect; ngưỡng cụ thể là quy ước vận hành của pipeline, không gán cho Google |
| LangGraph — Interrupts / human-in-the-loop | https://docs.langchain.com/oss/python/langgraph/human-in-the-loop | Đọc trực tiếp 2026-12-14: `interrupt()` tạm dừng graph, chờ input ngoài; dùng conditional edge để loop lại node thay vì `while True` + `interrupt()` trong một node; approve/reject pattern; resume bằng `Command(resume=...)` |
| LangGraph — Graph API (conditional edges) | https://docs.langchain.com/oss/python/langgraph/graph-api | Kiểm chứng HTTP 200 ngày 2026-12-14 (`add_conditional_edges` dùng để route approve→proceed/cancel như trong trang interrupts ở trên) |

Không tìm thấy tiêu chuẩn creative-brief số hoá của IAB/agency với ngưỡng đo được công khai để làm bằng chứng chính trong lần truy cập này; vì vậy không dùng blog không rõ nguồn làm bằng chứng.

## 1. Bảng 10 tiêu chí

Quy ước: **Máy** = kiểm được bằng metadata/ffmpeg/ASS-parser không cần đọc hiểu; **Hỗn hợp** = máy kiểm hình thức, người/LLM kiểm nội dung; **Người** = cần đọc hiểu. Ngưỡng là ngưỡng gate của pipeline (đánh dấu [quy ước pipeline] khi không có nguồn chính thức cho con số), trừ tiêu chí thuộc spec YouTube.

| # | Tiêu chí | Định nghĩa một câu | Cách kiểm | Ngưỡng đạt | Nguồn |
|---|---|---|---|---|---|
| 1 | **Hook 3 giây đầu (A – Attention)** | 3 giây đầu nêu vấn đề/lợi ích cụ thể của video, không mở đầu bằng logo/chào chung chung | Hỗn hợp: máy xác định timestamp câu hook đầu tiên; người/LLM xác nhận hook chứa động từ hành động hoặc câu hỏi | Câu hook nằm trong `[0s, 3s]`; không chứa câu chào/`welcome` đứng một mình [quy ước pipeline cho mốc 3s; khung A thuộc ABCD] | ABCD (A) |
| 2 | **Nhận diện sản phẩm sớm (B – Branding)** | Tên app/KwanTalk xuất hiện bằng hình hoặc lời trong 5 giây đầu | Máy: OCR/visual hoặc text-search trong transcript 5s đầu | Tên sản phẩm xuất hiện ≤5s [quy ước pipeline] | ABCD (B) |
| 3 | **Kết nối / trình tự kể (C – Connect)** | Mỗi bước nối bước trước bằng quan hệ nguyên nhân–kết quả, không liệt kê rời rạc | Người/LLM đọc script | Mọi scene có trường `because/then` nối scene trước; 0 scene mồ côi | ABCD (C) |
| 4 | **CTA cuối rõ ràng (D – Direct)** | 5 giây cuối có một hành động duy nhất người xem phải làm tiếp theo | Hỗn hợp: máy tìm từ/câu CTA ở 5s cuối; người xác nhận đúng một CTA | Đúng 1 CTA trong 5s cuối, không fade-out trước khi đọc xong CTA | ABCD (D) |
| 5 | **Spec encode đạt chuẩn YouTube** | File đầu ra đúng container/codec/bitrate khuyến nghị của YouTube | Máy: `ffprobe` | MP4/H.264 progressive, AAC-LC, ≥ bitrate khuyến nghị cho độ phân giải đã chọn (VD 1080p SDR: 8 Mbps ở 24/25/30fps) | YouTube encoding settings |
| 6 | **Độ phân giải & tỉ lệ khung hình** | Khung đúng tỉ lệ đích, không thêm padding/black bar vào video | Máy: `ffprobe` width/height | 1920×1080 (16:9) cho bản ngang; 0 cột padding đen tự thêm | YouTube resolution & aspect ratios |
| 7 | **Đồng bộ tốc độ lời–hình (AV tempo parity)** | Tốc độ phát lời nói và hình ảnh phải bằng nhau (cùng hệ số tempo), và fps encode bằng fps ghi | Máy: metadata tempo của audio track vs video track; ffprobe | Chênh tempo = 0 (cùng 1.0x, hoặc cả hai cùng 0.75x); fps đầu ra = fps nguồn | YouTube encoding ("same frame rate it was recorded") áp dụng theo nguyên tắc đồng bộ; ngưỡng "chênh = 0" [quy ước pipeline] |
| 8 | **Phụ đề có, đúng nhịp, không che nội dung chính** | Mỗi câu có phụ đề có timestamp khớp lời, đặt ở vùng không che nút/UI đang hướng dẫn | Máy: parse ASS/SRT, kiểm timestamp nằm trong khoảng lời; Hỗn hợp: kiểm vùng phụ đề giao với vùng UI chính trong brief (bounding box) | 100% câu có phụ đề; giao nhau phụ đề∩UI-chính = 0 khi UI đó đang được highlight | YouTube captions (text+timestamps+position/style) |
| 9 | **Highlight đúng đối tượng** | Khung sáng/vòng tròn bao đúng nút/thành phần được nhắc trong lời tại đúng thời điểm | Hỗn hợp: đối chiếu bounding box trong brief với timestamp lời nhắc; mắt người xác nhận trên storyboard | IoU(box highlight, box nút) ≥ 0.8 theo toạ độ brief; lệch thời điểm ≤ 0.5s [quy ước pipeline] | ABCD (A) về hướng sự chú ý, vận hành hoá thành IoU |
| 10 | **Đóng vòng / kết thúc không cụt** | Video kết bằng CTA + hình ảnh sản phẩm cố định, không cắt giữa câu giữa chừng | Máy: độ dài câu cuối khớp thời lượng; Người: khung cuối có logo/app | Câu cuối kết thúc trước `duration − 0.3s`; frame cuối tĩnh ≥1s [quy ước pipeline] | ABCD (D) |

Gate rule: brief **đạt** khi 10/10 đạt; thiếu bất kỳ tiêu chí nào = chưa đạt, kèm danh sách tiêu chí trượt + dòng bằng chứng (timestamp/field) để vòng sửa sửa đúng chỗ.

## 2. Tiêu chí đã xét và loại

| Tiêu chí loại | Vì sao loại |
|---|---|
| Điểm "viral"/CTR dự đoán | Không có nguồn chính thức cho ngưỡng tiền-sản xuất; CTR chỉ đo được sau khi đăng. Đưa vào gate = bịa số |
| "Dùng màu ấm để thu hút" / tâm lý màu | Không có ngưỡng đo được từ nguồn chính thức; không kiểm được bằng máy hay người một cách lặp lại |
| Nhạc nền "gây cảm xúc" theo thang điểm | Không có thang chính thức; thay bằng tiêu chí 3 (cấu trúc câu chuyện kiểm được) |
| Độ dài video cố định (VD "≤60s") | YouTube không đặt trần này cho video thường trong nguồn đã kiểm; độ dài phụ thuộc nội dung. Gate chỉ kiểm kết thúc không cụt (tiêu chí 10) |
| Lượt xem/engagement mục tiêu trong brief | Là chỉ số hậu-kiểm (post-publish analytics), không phải thuộc tính của brief |
| Lặp lại logo mỗi 10 giây | ABCD (B) chỉ yêu cầu nhận diện thương hiệu, không quy định tần suất; quy định tần suất là bịa ngưỡng |

## 3. Đối chiếu 5 lỗi thật đã gặp

| Lỗi thật | Tiêu chí bắt được (tại tầng brief, trước render) | Cách gate phát hiện |
|---|---|---|
| Lời nói 0.75x nhưng hình 1x | **#7 AV tempo parity** | Brief bắt buộc khai `audio_tempo` và `video_tempo` riêng; gate so sánh hai trường — lệch nhau là trượt ngay ở brief, không cần render xong mới nghe thấy lệch |
| Khung sáng lệch nút | **#9 Highlight đúng đối tượng** (+ #1 nếu lệch ở hook) | Brief bắt buộc khai bounding box nút và box highlight theo toạ độ chuẩn; IoU < 0.8 = trượt |
| Thiếu CTA cuối | **#4 CTA (D)** và #10 | Máy quét 5s cuối của script: không có câu hành động/từ khoá CTA → trượt #4; đồng thời #10 trượt vì kết thúc không có vòng đóng |
| Thiếu hook 3s đầu | **#1 Hook (A)** | Câu đầu tiên của script nằm ngoài `[0s,3s]` hoặc chỉ là lời chào → trượt #1 |
| Phụ đề che app | **#8 Phụ đề** | Brief khai vùng phụ đề (theo ASS style/`alignment` + vị trí) và vùng UI chính; giao nhau > 0 tại thời điểm highlight → trượt #8 |

Cả 5 lỗi đều bị bắt ở tầng brief vì gate kiểm ở **trường dữ liệu của brief** (tempo, bounding box, timestamp câu, vùng phụ đề), không đợi xem video render.

## 4. Khuyến nghị vòng lặp sửa và xử lý khi hết vòng

- **Tối đa 3 vòng sửa brief** [quy ước pipeline — LangGraph không quy định con số vòng]: vòng 1–2 sửa theo danh sách tiêu chí trượt; mỗi vòng gate chấm lại toàn bộ 10 tiêu chí.
- **Hết 3 vòng mà còn tiêu chí trượt → dừng tự động, chuyển người duyệt** (không tự nới ngưỡng, không tự cho qua). Đây đúng mẫu "Approve or reject" của LangGraph: `interrupt()` tạm dừng graph chờ quyết định ngoài và route approve→tiếp tục / reject→dừng (`Command(goto=...)`), nguồn: https://docs.langchain.com/oss/python/langgraph/human-in-the-loop (mục "Approve or reject", truy cập 2026-12-14).
- Loop sửa dùng **conditional edge** quay lại node review (đạt → sản xuất; chưa đạt & còn vòng → sửa; hết vòng → interrupt xin người), đúng pattern "Validating human input" của LangGraph: gọi `interrupt()` đúng một lần mỗi lần vào node và dùng `add_conditional_edges` để loop, **không** dùng `while True` + `interrupt()` trong một node vì node chạy lại từ đầu mỗi lần resume gây lặp lũy tiến. Nguồn: cùng trang interrupts ở trên (mục "Validating human input" + "Rules of interrupts"), truy cập 2026-12-14.
- Trạng thái giữ qua các vòng bằng checkpointer + `thread_id` (cùng thread = nối đúng phiên gate), theo cùng trang interrupts.
