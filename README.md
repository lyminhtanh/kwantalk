# KwanTalk

**Dùng ngay:** [https://kwantalk.pages.dev](https://kwantalk.pages.dev)

Học tiếng Anh bằng cách nghe, nhẩm lại rồi tự chấm — ngay trên điện thoại, không cần tài khoản.

![Trang chủ KwanTalk](docs/screenshots/home.png)

## Video giới thiệu

![Video giới thiệu KwanTalk](https://github.com/lyminhtanh/kwantalk/blob/main/docs/videos/kwantalk-intro.mp4)

Xem một vòng học thật trong app: nghe một câu, nhẩm lại rồi tự chấm "Ổn" / "Chưa ổn".

## App này giúp gì?

Bạn nghe một câu tiếng Anh, có thời gian nhẩm lại cách nói, rồi tự chấm “Ổn” hay “Chưa ổn”. Những câu chưa ổn sẽ quay lại ôn vào hôm sau, vài ngày sau nữa — cho đến khi bạn nói chắc. Bài học lưu trên chính thiết bị của bạn, nên mất mạng vẫn học được.

## Cách học — 3 bước mỗi câu

1. **Nghe** — nghe câu mẫu bằng giọng đọc tự nhiên, chỉnh được tốc độ chậm / vừa / nhanh.
2. **Nhẩm** — chờ một nhịp để tự nói thầm đáp án trước khi nghe lại.
3. **Tự chấm** — bấm “Ổn” nếu nói được, “Chưa ổn” nếu chưa. Câu chưa ổn được nhắc ôn lại đúng lúc.

## Các màn hình chính

![Nghe và lặp lại](docs/screenshots/player.png)
Nghe một câu, nhẩm đáp án, tự chấm.

![Thư viện bài học](docs/screenshots/library.png)
Mọi bài của bạn ở một chỗ.

![Ôn câu khó](docs/screenshots/practice.png)
Những câu bạn đã đánh dấu khó, gom lại để luyện riêng.

![Lịch ôn](docs/screenshots/schedule.png)
Xem câu nào sắp đến hạn ôn và bấm học ngay.

![Cài đặt](docs/screenshots/settings.png)
Giọng đọc, giao diện và dữ liệu của bạn.

Trên máy tính:

![Trang chủ trên desktop](docs/screenshots/home-desktop.png)

## Tính năng chính

- Tạo bài từ văn bản dán vào, phụ đề, file tải lên, hoặc ghi âm tiếng của chính bạn.
- Nghe giọng gốc của bài ghi âm trước khi nghe giọng máy đọc.
- Hẹn giờ dừng khi ngủ, nghe tiếp khi chuyển màn hình.
- Học không mạng; tự sao lưu vào Google Drive nếu bạn muốn (không bắt buộc).
- Trợ lý hướng dẫn trong app trả lời các bước cài đặt và lỗi thường gặp.
- Hẹn giờ tập trung khi học.

## Riêng tư và ngoại tuyến

Bài học, tiến độ và bản ghi âm nằm trên thiết bị của bạn. App không bán dữ liệu, không quảng cáo, và vẫn hoạt động khi không có mạng. Bạn xuất được file sao lưu bất cứ lúc nào để chuyển máy hoặc giữ riêng.

## Cài đặt như một app (PWA)

Mở [https://kwantalk.pages.dev](https://kwantalk.pages.dev) trên điện thoại rồi chọn “Thêm vào màn hình chính” (hoặc Cài đặt → Cài ứng dụng). KwanTalk hiện như một app thường, mở nhanh và học được cả khi offline.

## Cho người phát triển

```bash
npm ci
npm run dev    # phát triển cục bộ
npm run lint && npm run typecheck && npm run test:unit
npm run build
```

Ứng dụng Next.js xuất tĩnh, triển khai lên Cloudflare Pages tại
<https://kwantalk.pages.dev> (xem ADR 0114 và 0122). Các quyết định thiết kế nằm trong `docs/adr/`.

## Giấy phép

Apache License 2.0 — xem [LICENSE](LICENSE). Điều khoản sử dụng: [/terms](https://kwantalk.pages.dev/terms).
