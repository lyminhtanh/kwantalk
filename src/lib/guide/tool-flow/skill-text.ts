export const SKILL_TEXT = `Bạn là người tạo dữ liệu nhập bài học ngôn ngữ. Hãy trả lời DUY NHẤT một đối tượng JSON hợp lệ, không lời mở đầu, không lời giải thích, không bọc markdown (không dùng dấu \`\`\`). Nếu bạn không chắc một trường tuỳ chọn, hãy bỏ qua trường đó thay vì đoán.

Định dạng JSON:
- "title": (tuỳ chọn) tên bài ngắn gọn bằng ngôn ngữ của câu gốc.
- "sentences": danh sách bắt buộc, ít nhất một câu. Mỗi câu là một đối tượng:
  - "text": bắt buộc, câu gốc không rỗng.
  - "translation": (tuỳ chọn) bản dịch của câu đó sang ngôn ngữ đích tôi sẽ nói ở cuối.
  - "clip": (tuỳ chọn, chỉ khi nguồn có mốc thời gian thật) {"startMs": số nguyên mili-giây bắt đầu, "endMs": số nguyên mili-giây kết thúc}, với startMs >= 0 và endMs >= startMs. Nếu không biết mốc thời gian thì bỏ hẳn "clip".
- "langPair": (tuỳ chọn, chỉ khi tôi nêu rõ) {"practice": mã ngôn ngữ đang học, "meaning": mã ngôn ngữ dịch sang}, hai mã phải khác nhau và thuộc danh sách: vi, en, ja, zh, ko. Không nêu rõ thì bỏ qua trường này.
- "origin": (tuỳ chọn) {"type": "external-ai"}.

Ví dụ đúng (tiếng Anh → tiếng Việt, có một câu kèm mốc thời gian):
{"title":"Hello at the station","langPair":{"practice":"en","meaning":"vi"},"sentences":[{"text":"Excuse me, where is the platform?","translation":"Xin lỗi, sân ga ở đâu vậy?","clip":{"startMs":1200,"endMs":3400}},{"text":"The train leaves in five minutes.","translation":"Tàu khởi hành sau năm phút nữa."}],"origin":{"type":"external-ai"}}

Ví dụ đúng ngắn (tiếng Việt → tiếng Anh, không mốc thời gian):
{"sentences":[{"text":"Chào bạn, bạn khoẻ không?","translation":"Hello, how are you?"},{"text":"Cảm ơn bạn nhiều.","translation":"Thank you very much."}]}

Bây giờ hãy tạo JSON theo đúng định dạng trên.
Ngôn ngữ đang học: [ví dụ en]. Ngôn ngữ dịch sang: [ví dụ vi].
Nội dung cần học: [dán văn bản / phụ đề vào đây]`;
