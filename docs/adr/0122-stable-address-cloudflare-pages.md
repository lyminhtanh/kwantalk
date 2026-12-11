# ADR 0122 — Địa chỉ ổn định chuyển sang Cloudflare Pages (kwantalk.pages.dev)

Status: Accepted

## Context

ADR 0027 đặt bản live chính trên Vercel (`kwantalk.vercel.app`), với GitHub Pages
(`lyminhtanh.github.io/kwantalk`) làm bản dự phòng tĩnh. ADR 0114 thêm Cloudflare
Pages (Direct Upload từ GitHub Actions, phục vụ từ root của `kwantalk.pages.dev`)
như một đích song song. Từ đó Cloudflare Pages là đường public ổn định, còn
Vercel và GitHub Pages tồn tại song song gây nhiễu: tài liệu, README và người
dùng không biết đâu là địa chỉ chính thức.

## Decision

- Địa chỉ public chính thức duy nhất của KwanTalk là
  <https://kwantalk.pages.dev> (Cloudflare Pages, ADR 0114).
- README và `docs/guide/*.md` chỉ được link tới `kwantalk.pages.dev`; xoá mọi
  link `kwantalk.vercel.app` và `lyminhtanh.github.io/kwantalk` khỏi tài liệu
  hướng dẫn người dùng. Các ADR lịch sử (kể cả 0027) giữ nguyên văn như hồ sơ
  quyết định cũ, không sửa ngược.
- GitHub Pages và Vercel không còn là đường public chính. Nếu các job đó còn
  chạy thì chỉ là hạ tầng dự phòng nội bộ, không được quảng bá trong README/guide.

## Consequences

- Người dùng có một địa chỉ duy nhất để quay lại và cài PWA; PWA đã cài từ
  domain cũ cần cài lại từ domain mới (dữ liệu trong trình duyệt thuộc origin cũ).
- Khi release 1.2.0, README và screenshots được làm mới theo địa chỉ này.
