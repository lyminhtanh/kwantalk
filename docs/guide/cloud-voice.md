---
title: Cài giọng đám mây tiếng Anh
keywords: cloudflare, mã qr, qr, điện thoại, chuyển máy, giọng đám mây, giọng tự nhiên, voice, worker, token, api key, app key, miễn phí, wrangler, tts, đọc tiếng Anh hay hơn, set up, setup, cloud voice, natural voice, free, worker, app key, script, install worker
actions: Mở hướng dẫn cài và tải script|/cloud-voice; Mở Cài đặt giọng đám mây|/settings
---
Giọng đám mây là giọng tiếng Anh tự nhiên hơn giọng trình duyệt. Nó chạy trong tài khoản Cloudflare miễn phí của chính bạn, nên không tốn tiền và không ai khác giữ khóa của bạn.
1. Mở trang hướng dẫn, tải script cho macOS, Linux hoặc Windows qua WSL và kiểm tra mã SHA-256.
2. Chạy script bằng Terminal. Nó dẫn bạn đăng nhập Cloudflare và tự tạo Worker. Bạn không cần API token.
3. Dán địa chỉ Worker và app key vào Cài đặt → Nâng cao → Cloudflare của bạn, bật giọng đám mây, rồi bấm Thử kết nối.
Không dùng Terminal được? Gõ "cài cloudflare từng bước" hoặc bấm Cài Cloudflare từng bước ở đầu trợ lý. Trợ lý dẫn bạn làm ngay trên trang Cloudflare, tự tạo app key trên máy bạn và kiểm tra Worker ở cuối.
Khi giọng đám mây bật, trợ lý còn nhờ AI viết một câu trả lời ngắn từ chính các hướng dẫn, đặt phía trên thẻ hướng dẫn. Tính năng này cần Worker bản mới (chạy lại script, hoặc dán mã Worker mới ở bước Edit code). Không có AI thì bạn vẫn thấy đủ các thẻ hướng dẫn.
Câu đã đọc được lưu trên máy (công tắc Lưu câu đã đọc trên máy, tối đa 100 MB), nên nghe lại không tốn hạn mức. Ở Thư viện, nút Tải giọng cho cả bài tạo sẵn mọi câu của bài. Câu đã lưu phát được cả khi mất mạng hoặc trên máy chưa cài Worker, ví dụ điện thoại vừa nhập file zip. Muốn điện thoại tạo được câu mới, trên máy tính bấm Chuyển sang điện thoại bằng mã QR rồi quét bằng camera điện thoại. Chỉ tiếng Anh dùng giọng này. Tiếng Việt vẫn dùng giọng trình duyệt. Hết hạn mức miễn phí trong ngày thì app tự quay về giọng trình duyệt. Script chạy trên macOS, Linux và Windows qua WSL2. Trên điện thoại thì gõ "cài cloudflare từng bước" ngay trong trợ lý này, trợ lý dẫn từng bước trong app.
