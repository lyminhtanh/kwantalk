# KwanTalk

**Bản live:** [https://kwantalk.vercel.app](https://kwantalk.vercel.app) (production, ADR 0027) · dự phòng tĩnh: [https://lyminhtanh.github.io/kwantalk/](https://lyminhtanh.github.io/kwantalk/) (GitHub Pages, base path `/kwantalk`)

KwanTalk là webapp học tiếng Anh theo phương pháp nghe–lặp lại (listen-and-repeat)
dành cho người Việt mới bắt đầu và người học tự do nói chung. Nghe một câu, nhẩm
đáp án, nghe lại giọng mẫu, tự chấm Ổn/Chưa ổn; câu khó được ôn lại theo lịch
giãn cách. App lưu bài trên thiết bị nên học được cả khi mất mạng.

## Màn hình chính

Ảnh chụp thật từ app đang chạy (khổ điện thoại 390px), dữ liệu là Bài mẫu có sẵn trong app.

![Trang chủ Học](docs/screenshots/home.png)
Trang chủ Học — câu cần ôn hôm nay, câu khó và Bài mẫu.

![Màn nghe và lặp lại](docs/screenshots/player.png)
Màn nghe — nghe câu hỏi, chờ nhẩm đáp, tự chấm Ổn/Chưa ổn.

![Thư viện bài học](docs/screenshots/library.png)
Thư viện — mọi bài của bạn, lọc theo trạng thái và câu khó.

![Luyện câu khó](docs/screenshots/practice.png)
Luyện câu khó — ôn lại các câu đã đánh dấu khó hoặc chấm chưa ổn.

![Lịch ôn giãn cách](docs/screenshots/schedule.png)
Lịch ôn — xem các câu sắp tới hạn và bấm Ôn ngay.

![Cài đặt](docs/screenshots/settings.png)
Cài đặt — giọng đọc, giao diện và dữ liệu của bạn.

Trang chủ trên desktop:

![Trang chủ trên desktop](docs/screenshots/home-desktop.png)

## Mục lục

- [Màn hình chính](#màn-hình-chính)
- [Tính năng](#tính-năng)
- [Cách dùng nhanh](#cách-dùng-nhanh)
- [Chạy phát triển cục bộ](#chạy-phát-triển-cục-bộ)
- [Triển khai](#triển-khai)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục-chính)
- [Riêng tư và offline](#riêng-tư-và-offline)
- [Liên kết](#liên-kết)

## Tính năng

### Nghe và lặp lại

| Tính năng | Ghi chú |
|---|---|
| Nghe câu, chờ nhẩm đáp, nghe lại giọng mẫu | Thứ tự cố định mỗi câu; có câu trước/sau |
| Tốc độ đọc Chậm / Vừa / Nhanh (`Slow` / `Medium` / `Fast`) | Chỉnh nhanh trong khi học |
| Hẹn giờ ngủ (sleep timer) | Dừng ở biên câu, không cắt giữa câu |
| Mini player | Nghe tiếp khi chuyển màn hình khác trong app |
| Nghe giọng gốc trước khi đọc máy | Bài có ghi âm nguồn thì phát audio gốc trước TTS |

### Ôn tập và nhắc lịch

| Tính năng | Ghi chú |
|---|---|
| Luyện câu khó | Câu được đánh dấu khó hoặc <code>last &lt; LOW_SCORE</code>; mỗi phiên tối đa theo cỡ phiên đã chọn (5/10/20, mặc định 10), chấm Ổn / Chưa ổn |
| Lịch ôn giãn cách | Thang [10 phút, 1 giờ, 5 giờ, 1 ngày, 5 ngày, 25 ngày] (`REVIEW_INTERVALS_MS` trong `src/lib/review.ts`) |
| Nhớ trạng thái mở rộng lịch ôn | Tuỳ chọn "hiện tất cả" được lưu (`src/lib/review-schedule.ts`, ADR 0079) |
| Hẹn giờ tập trung (Pomodoro) | `src/features/pomodoro/` |

### Tạo bài mới

Trang **Thêm bài** (`src/app/import/`):

- Dán văn bản, hoặc dán phụ đề SRT/VTT (tự tách câu).
- Tải file lên.
- Ghi âm bằng micro: hai thẻ hướng dẫn riêng (ghi câu của bạn / ghi từ ở từng tab);
  ghi từ theo từng tab (`recording-panel.tsx`).
- Trợ lý hướng dẫn trong lúc học trả lời các bước thiết lập và xử lý lỗi thường gặp
  (`src/app/guide-chat.tsx`, `src/lib/guide/`).

### Giọng đọc, đồng bộ và cộng đồng

| Tính năng | Ghi chú |
|---|---|
| Giọng đọc máy của trình duyệt | Mặc định, không cần mạng |
| Giọng đám mây qua Worker | `cloud-voice/worker/`; có bộ kiểm tra quota, trả 429 khi hết quota |
| Đồng bộ Google Drive | `src/lib/drive/` |
| Feed cộng đồng | Worker ở `feed/worker/`, danh mục ở `directory/worker/`; thư viện bài tải về có badge "Đã tải" (ADR 0081) |

### Cài đặt và giao diện

- Cài đặt có ô tìm kiếm; nút **Thay đổi gần nhất** mở popup gom nhóm theo phiên bản
  (dữ liệu thật ở `src/lib/build-info.ts`, sinh bởi `scripts/recent-changes.mjs`, ADR 0078/0079).
- Toàn bộ màu và giá trị hình ảnh đi qua design token (`src/lib/brand.ts` →
  `brand-tokens.css`), không hardcode trong component.
- Kích thước chạm và tương phản hướng tới người lớn tuổi và người mới học;
  điều hướng bằng icon có chữ kèm theo, không chỉ dựa vào biểu tượng (`src/app/icon-set.tsx`).

## Cách dùng nhanh

1. Mở app, bấm **Thêm bài** và dán văn bản hoặc phụ đề SRT/VTT — hoặc mở một bài có sẵn.
2. Bấm phát: nghe câu hỏi, nhẩm câu trả lời trong khoảng chờ, nghe giọng mẫu.
3. Chấm **Ổn** nếu nói đúng ý, **Chưa ổn** nếu chưa — câu chưa ổn sẽ quay lại ở phiên luyện câu khó.
4. Mở **Lịch ôn** để xem các câu sắp tới hạn; mở rộng danh sách nếu muốn xem tất cả.
5. Khi mất mạng, học tiếp bài đã tải (badge "Đã tải" ở Thư viện) — app vẫn mở và phát được.

## Chạy phát triển cục bộ

Yêu cầu Node.js (project dùng `next 16.5`, `react 19`). Xem `package.json`:

```bash
npm ci            # cài dependencies
npm run dev       # chạy dev server (next dev)
npm run lint      # eslint
npm run typecheck # next typegen && tsc --noEmit
npm run build     # production build; prebuild tự đồng bộ brand token,
                  # cloud-voice, feed setup, guide và PWA
npm run test:unit # unit test (node:test, không cần trình duyệt)
npm test          # e2e (playwright)
```

Các script `sync:*` ở trên cũng chạy được riêng lẻ và có chế độ `--check` dùng trong CI
(`test:worker`).

## Triển khai

Workflow `.github/workflows/kwantalk.yml` chạy trên push/PR, gồm các job:

- **test** — bắt buộc (unit + e2e + worker checks); PR chỉ merge khi job này xanh.
- **pages** — GitHub Pages (static export, `actions/deploy-pages`).
- **deploy** — Vercel (`vercel build` + `vercel deploy --prebuilt`), production khi push `main`.
- **release** — tạo GitHub Release từ các thay đổi đã merge.

Không tự deploy cục bộ cho project đã ship qua CI ở trên: merge vào `main` rồi để
workflow triển khai.

## Cấu trúc thư mục chính

```
src/app/          # routes: trang chủ, import, schedule, settings, my-lessons, terms
src/lib/          # logic lõi: review, lessons, sync, drive, guide, speech
src/features/     # tính năng độc lập (pomodoro, ...)
cloud-voice/      # Worker giọng đám mây + trang setup
feed/, directory/ # Worker feed cộng đồng và mục lục bài
docs/adr/         # Architecture Decision Records (mốc lịch sử tính năng)
docs/legal/       # nguồn điều khoản /terms
scripts/          # build helpers: sync brand, guide, PWA, feed
public/           # assets tĩnh, manifest, service worker
```

## Riêng tư và offline

- Bài học và tiến độ lưu trong IndexedDB/local storage trên thiết bị
  (`src/lib/lessons-store.ts`, `audio-store.ts`) — xem lại được khi mất mạng.
- Dịch vụ PWA (`build-pwa`) cache trang đã mở; Thư viện đánh dấu bài đã sẵn sàng offline.
- Đồng bộ Drive và feed cộng đồng là tuỳ chọn, tắt được trong Cài đặt/trợ lý hướng dẫn.
- Điều khoản sử dụng và quyền riêng tư: `/terms` (nguồn `docs/legal/`).

## Liên kết

- Bản trực tiếp: [https://kwantalk.vercel.app](https://kwantalk.vercel.app) (production) và [https://lyminhtanh.github.io/kwantalk/](https://lyminhtanh.github.io/kwantalk/) (GitHub Pages dự phòng) — xem workflow `kwantalk.yml`, job `pages`/`deploy`.
- Các thay đổi theo phiên bản: mục **Thay đổi gần nhất** trong Cài đặt của app.
- Quyết định thiết kế: `docs/adr/`.

## Giấy phép

Code được cấp theo [Apache License 2.0](LICENSE). Tên và logo KwanTalk không thuộc
giấy phép đó — xem [TRADEMARKS.md](TRADEMARKS.md).
