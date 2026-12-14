## Cổng tự kiểm `agent_review` trước `human_review` (PO 2026-12-14)

Batch này thêm node `agent_review` (`tools/video-pipeline/video_pipeline/review_gate.py`,
nối vào `graph.py`) chạy **sau** `generate_script` và **trước** `human_review`, chấm cặp
**(brief, scenes)** theo 10 tiêu chí C1–C10. Quyết định PO đầy đủ: bảng PO-R1..R10 trong
phiên PO 2026-12-14; nguồn 10 tiêu chí:
`tools/video-pipeline/docs/research-10-criteria-review-gate.md`.

1. **Hai cổng khác nhau, không gộp (PO-R1/R10)**: `agent_review` là cổng tự kiểm có ngưỡng;
   `human_review` (interrupt trong `graph.py`) vẫn là cổng cuối của người — sửa/duyệt/hủy
   tại đó. `agent_review=pass` chỉ mở đường tới `human_review`, **không bao giờ** tự ghi
   `review_status=approved` (PO-R7).
2. **10 tiêu chí C1–C10**: C1 `ui_action` thuộc enum đóng (máy); C2 id/kind/narration/overlay
   hợp lệ (máy); C3 `purpose` tồn tại + đúng phần tử highlight (máy+agent); C4 lời thoại neo
   đúng phần tử nhìn thấy (agent); C5 hook 3 giây đầu — brand trước + câu hỏi đau, không mở
   bằng hướng dẫn bấm nút (agent); C6 cấu trúc ABCD hook→beats→CTA (máy đếm + agent);
   C7 đúng 1 CTA cuối nhất quán narration/overlay (máy+agent); C8 tổng
   `planned_duration_sec` ≈ `target_duration_sec` trong dung sai 20% (máy); C9 callout đủ
   kicker/title/body và không mâu thuẫn lời thoại (máy+agent); C10 brief hợp lệ qua
   `validate_brief` (máy). Phần máy dùng lại `validate_brief`/`validate_script` hiện có.
3. **Veto máy (PO-R4)**: tiêu chí máy-đo là veto cứng — agent pass nhưng máy fail thì gate
   vẫn fail, không override. Phần agent qua adapter `AgentReviewer`
   (`review_gate.py`); adapter mặc định là heuristic tất định đọc narration/callout/purpose,
   test bơm fake (PO-R8) — không gọi LLM/mạng trong unit test.
4. **Trích dẫn bắt buộc (PO-R6)**: verdict agent phải kèm `evidence` (trích đoạn lời
   thoại/callout/purpose). Thiếu trích dẫn = chưa chấm xong: chấm lại 1 lần; vẫn thiếu thì
   tính fail và đi vào vòng sửa/escalate như fail thường — không tự cho qua.
5. **Vòng sửa tối đa 3 vòng + escalate (PO-R3)**: fail → quay lại `generate_script` sửa theo
   danh sách tiêu chí trượt, chấm lại; tối đa `review_gate_max_rounds=3` vòng chấm. Hết vòng
   → interrupt `agent_review_exhausted` kèm report vòng cuối (node
   `agent_review_escalate`), không hạ chuẩn, không sang capture. State mới:
   `review_gate_round`, `review_gate {verdict, criteria[{id,kind,pass,score?,evidence,detail}], scenes_hash}`,
   `review_gate_max_rounds`, `review_gate_passing_hash`; bằng chứng ghi
   `review-gate-round-{n}.json` mỗi vòng và `review-gate-report.json` ở vòng đạt/vòng cuối.

## Supersession một phần (phạm vi hẹp)

Câu "Exhaustion escalates to interrupt, **never loops**" trong docstring `graph.py` và quyết
định lõi tương ứng của ADR 0165–0166 bị supersede **một phần, đúng tại điểm này**: vòng lặp
tự kiểm `agent_review ⇄ generate_script` có giới hạn cứng 3 vòng là ngoại lệ có kiểm soát
duy nhất. Mọi đường exhaustion khác (capture/TTS/render) giữ nguyên escalate-mà-không-loop.
Các quyết định còn lại của ADR 0166 giữ nguyên không đổi: 16:9 1920×1080, phụ đề nằm ngoài
app region, seed trước capture, verify ffprobe.

Ngoài phạm vi batch này: chấm sau TTS/render (giọng/SRT/ảnh thật), gộp cổng vào
`human_review`, publishing; bản scenes người sửa ở `human_review` không quay lại
`agent_review` (vẫn qua `validate_script` như hiện tại).
