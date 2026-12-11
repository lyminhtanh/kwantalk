# 0123 — Tạm gỡ deploy Vercel

- Trạng thái: Chấp nhận (tạm thời)
- Ngày: 2026-12-11

## Bối cảnh

Job `deploy` trong workflow gửi build lên Vercel. Gói miễn phí của Vercel
đã hết quota tải lên trong ngày (lỗi `api-upload-free`), khiến job đỏ
thường xuyên. Đường public chính hiện là Cloudflare Pages
(`kwantalk.pages.dev`, ADR 0122), GitHub Pages giữ vai trò dự phòng tĩnh.

## Quyết định

Xoá job `deploy` khỏi `.github/workflows/kwantalk.yml`. Các job `test`,
`pages`, `cloudflare-pages`, `release` giữ nguyên; `release` không còn
phụ thuộc `deploy`.

## Hệ quả

- Không còn bản deploy Vercel cho tới khi bật lại. Muốn bật lại: khôi
  phục job `deploy` từ lịch sử git và đặt lại các secrets `VERCEL_TOKEN`,
  `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.
- ADR lịch sử nhắc Vercel giữ nguyên văn, không sửa.
