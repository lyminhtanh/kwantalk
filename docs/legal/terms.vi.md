# Điều khoản sử dụng KwanTalk

Cập nhật lần cuối: 08/12/2026

## 1. Dịch vụ là gì

KwanTalk là ứng dụng web học ngoại ngữ chạy trong trình duyệt, lưu bài học và tiến độ ngay trên thiết bị của người dùng. KwanTalk không vận hành máy chủ lưu bài học hay tiến độ của người dùng, không có tài khoản KwanTalk và không thu phí sử dụng ứng dụng.

## 2. Ngoại lệ Directory

Một thư mục công cộng do chủ sở hữu KwanTalk duy trì chỉ liệt kê thông tin mô tả của các bài được chia sẻ công khai, như tiêu đề, chủ đề, cấp độ và địa chỉ nơi bài được đăng. Thư mục này không chứa nội dung câu của bài. Người dùng tìm và thêm bài công khai thông qua trợ lý hướng dẫn trong ứng dụng.

## 3. Dữ liệu của người dùng

Bài học, tiến độ học, bản ghi âm và các câu đã đánh dấu thuộc về người dùng và được lưu trên thiết bị của họ. Người dùng tự chịu trách nhiệm sao lưu dữ liệu của mình; ứng dụng có chức năng xuất file sao lưu. Dữ liệu sẽ bị mất khi người dùng xóa dữ liệu trình duyệt hoặc đổi thiết bị mà chưa sao lưu hay đồng bộ.

## 4. Tính năng qua tài khoản của chính người dùng

Một số tính năng chạy qua tài khoản và dịch vụ của chính người dùng, nếu người dùng tự bật và cấu hình: giọng đọc đám mây và các tính năng AI qua Cloudflare Worker của người dùng, đồng bộ qua Worker đó hoặc qua Google Drive của người dùng, nhận dạng giọng nói và dịch của trình duyệt. Khi đó dữ liệu đi tới các bên trên theo điều khoản và hạn mức của họ. KwanTalk không giữ app key, token hay khóa của người dùng; các giá trị này do trình duyệt của người dùng giữ.

## 5. Nội dung người dùng tự chia sẻ

Khi đăng bài công khai, người dùng xác nhận mình có quyền chia sẻ nội dung đó và tự chịu trách nhiệm về quyền đối với nội dung, kể cả các câu trích từ video. Xem thêm mục Chia sẻ công khai bên dưới.

## 6. Bài nhập về

Bài được thêm từ nguồn công khai là bản sao do người khác đăng, có thể không chính xác hoặc không có quyền chia sẻ đầy đủ. Việc sử dụng lại bài nhập về là quyết định và rủi ro của người thêm bài.

## 7. Hành vi không được phép

Người dùng không được: đăng nội dung mà mình không có quyền chia sẻ; gửi rác hoặc lạm dụng cơ chế Report và Directory; giả mạo thương hiệu KwanTalk; hoặc dùng app key hay token của người khác.

## 8. Không bảo hành và giới hạn trách nhiệm

Ứng dụng được cung cấp "như hiện có". Giọng đọc, tính năng AI và nhận dạng giọng nói phụ thuộc vào trình duyệt và các dịch vụ thứ ba mà người dùng tự cấu hình. Dữ liệu bị mất hoặc chưa được đồng bộ khi chưa bật đồng bộ không thuộc trách nhiệm của đội ngũ KwanTalk.

## 9. Thay đổi điều khoản

Phiên bản hiện hành của điều khoản và ngày cập nhật hiển thị tại trang này. Phiên bản cập nhật áp dụng từ ngày đăng.

## 10. Liên hệ và gỡ nội dung

Liên hệ về quyền chủ và yêu cầu gỡ nội dung qua địa chỉ liên hệ của Directory, hiển thị tại trang /about của Directory, và qua cơ chế Report của bài công khai như mô tả ở mục Chia sẻ công khai.

## Quyền riêng tư

Phần này liệt kê các luồng dữ liệu rời máy hiện có trong ứng dụng. Ứng dụng không có analytics hay telemetry trong code ứng dụng, không có tài khoản KwanTalk và không bán dữ liệu.

- Giọng đám mây: khi bật giọng đám mây, nội dung câu tiếng Anh và giọng đã chọn được gửi tới Cloudflare Worker của người dùng để đọc.
- Tính năng AI: câu người dùng dán để soát bản dịch, phiên âm từ bản ghi âm, và câu hỏi kèm các đoạn hướng dẫn được gửi tới Worker của người dùng khi dùng các tính năng AI tương ứng.
- Đồng bộ: bài học và tiến độ được gửi tới Worker của người dùng hoặc Google Drive của người dùng khi bật đồng bộ; bản ghi âm chỉ được gửi khi người dùng bật đồng bộ âm thanh riêng.
- Nguồn bài từ feed: token của nguồn feed được gửi tới máy chủ feed mà người dùng đã cấu hình khi tải bài.
- Tìm kiếm và Report: từ khóa tìm kiếm bài công khai và nội dung Report được gửi tới Directory. Directory lưu mã băm IP theo ngày cho Report và không lưu địa chỉ IP gốc.
- Nhận dạng giọng nói: âm thanh và phiên âm được xử lý trong trình duyệt; âm thanh chỉ đi qua mạng khi người dùng chọn chế độ mạng và đồng ý, mặc định ứng dụng ưu tiên xử lý trên thiết bị.
- Máy chủ phục vụ trang: đơn vị lưu trữ tĩnh phục vụ trang web thấy địa chỉ IP và thông tin trình duyệt của request như mọi trang web khác. Service worker của ứng dụng chỉ lấy dữ liệu cùng origin để xem ngoại tuyến.

App key và token do người dùng cấu hình chỉ được trình duyệt của người dùng giữ; ứng dụng không có máy chủ nào của KwanTalk nhận các giá trị này.

## Chia sẻ công khai

Chỉ khi người dùng đánh dấu ô xác nhận "Tôi có quyền chia sẻ nội dung này" thì bài mới được đăng lên Worker của chính người đó. Phần được chia sẻ gồm tiêu đề, ngôn ngữ, chủ đề, cấp độ, tên hiển thị, các cặp câu và liên kết video nếu bài có; bản ghi âm, tiến độ học và giọng đã lưu không được chia sẻ. Bài đã được người khác thêm về máy là bản sao riêng; việc gỡ đăng không thu hồi được các bản sao đó, và người thêm bài tự chịu trách nhiệm khi sử dụng lại.

Bất kỳ ai cũng có thể Report một bài công khai với một trong bốn lý do: vi phạm bản quyền, nội dung nguy hại, rác hoặc quảng cáo, bài bị lỗi; kèm ghi chú tùy chọn tối đa 200 ký tự. Một Report về bản quyền hoặc nội dung nguy hại sẽ ẩn bài ngay; lý do rác hoặc bài lỗi cần ba người khác nhau mới ẩn bài. Người Report được nhận diện bằng mã băm IP theo ngày; địa chỉ IP gốc không được lưu.

Chủ Directory xem xét các Report bằng công cụ riêng trên máy của họ và có thể ẩn, khôi phục hoặc cấm một nguồn bài; họ cũng nhận thông báo Report qua một kênh liên lạc nội bộ. Địa chỉ liên hệ về quyền chủ được hiển thị qua trang /about của Directory. Chủ Directory có thể ẩn hoặc gỡ bài mà không cần báo trước. Người đăng chịu trách nhiệm về quyền đối với nội dung mình chia sẻ, kể cả câu lấy từ video có thể có bản quyền.
