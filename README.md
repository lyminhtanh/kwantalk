# Pimsleur Webapp

Webapp học tiếng Anh cho người Việt mới bắt đầu, theo PRD Pimsleur v3.

## Chạy bằng Docker

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f web
```

Mở `http://$TS_IP:18120` từ thiết bị đã nối tailnet.
Cổng chỉ nghe trên địa chỉ Tailscale của máy chủ.
Quyền truy cập phụ thuộc ACL của tailnet; mọi thiết bị được phép đều mở được app.

```bash
docker compose down
```

## Bản hiện tại

- Màn hình nghe trước, dùng giọng đọc có sẵn trong trình duyệt.
- Có nút nghe, câu trước/sau, đánh dấu câu khó, xem câu và chỉnh thời gian đáp.
- Có web manifest và service worker lưu trang đã mở để xem lại khi mất mạng.
- Bài nghe, đăng nhập, Supabase, R2 và nội dung 30 bài chưa được nối.

Đây là bản khởi đầu; giọng đọc thử không thay cho audio TTS đã kiểm duyệt.

## Chạy local

```bash
npm ci
npm run dev
npm run lint
npm run typecheck
npm run build
```

## Giấy phép

Code được cấp theo [Apache License 2.0](LICENSE). Tên và logo KwanTalk không thuộc giấy phép đó — xem [TRADEMARKS.md](TRADEMARKS.md). Điều khoản sử dụng và quyền riêng tư nằm tại `/terms` (nguồn: `docs/legal/`).
