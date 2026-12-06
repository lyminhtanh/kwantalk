import checksums from "@/lib/cloud-voice-checksums.json";
import { OpenSetupAssistant } from "./assistant-button";

export const metadata = { title: "Cài giọng đám mây · Kwankii" };

export default function CloudVoiceGuidePage() {
  return (
    <>
      <h1 className="page-title">Cài giọng đám mây</h1>
      <p className="page-sub">Giọng tiếng Anh tự nhiên hơn, miễn phí, chạy trong tài khoản Cloudflare của chính bạn. Tiếng Việt vẫn dùng giọng trình duyệt.</p>

      <div className="card">
        <h3>Trước khi cài</h3>
        <p>Script gửi các câu tiếng Anh bạn học tới Worker trong tài khoản Cloudflare của bạn. Không có máy chủ nào của Kwankii nằm giữa. Gói miễn phí của Cloudflare cho khoảng 7.000 ký tự mỗi ngày. Đừng bật gói Workers Paid nếu muốn giữ miễn phí.</p>
      </div>

      <div className="section-head"><h2>Chọn máy của bạn</h2></div>
      <ol className="steps">
        <li>
          <strong>macOS hoặc Linux:</strong> tải script ở mục bên dưới và chạy trong Terminal.
        </li>
        <li>
          <strong>Windows:</strong> cài WSL2 trước — mở PowerShell bằng quyền quản trị, gõ <code>wsl --install</code> rồi mở Ubuntu. Sau đó chạy script trong Ubuntu như Linux.
        </li>
        <li>
          <strong>Điện thoại hoặc máy khác:</strong> không cần Terminal. Bấm nút dưới đây, trợ lý trong app sẽ dẫn bạn cài từng bước ngay trên trang Cloudflare bằng trình duyệt.
          <div className="card-actions"><OpenSetupAssistant label="Cài từng bước cùng trợ lý" /></div>
          <p className="hint">Đường này chưa thử trên máy thật, nên nếu một nút trên trang Cloudflare khác chữ trong hướng dẫn, cứ làm theo ý của bước rồi quay lại trợ lý để kiểm tra.</p>
        </li>
      </ol>

      <div className="section-head"><h2>Script cho macOS, Linux và Windows qua WSL</h2></div>
      <ol className="steps">
        <li>
          Tải script:{" "}
          <a className="btn primary" href="/setup/cloud-voice-macos.sh" download>Tải cloud-voice-macos.sh</a>
        </li>
        <li>
          Kiểm tra file bằng lệnh sau. Kết quả phải trùng mã dưới đây.
          <p>macOS: <code>shasum -a 256 ~/Downloads/cloud-voice-macos.sh</code></p>
          <p>Linux / WSL: <code>sha256sum ~/Downloads/cloud-voice-macos.sh</code></p>
          <p className="hint">SHA-256: <code data-testid="script-sha">{checksums.script}</code></p>
        </li>
        <li>Chạy script và làm theo từng bước trên màn hình:
          <pre><code>bash ~/Downloads/cloud-voice-macos.sh</code></pre>
        </li>
        <li>Dán địa chỉ Worker và app key vào Cài đặt → Nâng cao → Cloudflare của bạn, bật “Bật giọng đám mây”, rồi bấm “Thử kết nối”.</li>
      </ol>

      <div className="section-head"><h2>Script làm gì</h2></div>
      <ul className="steps">
        <li>Kiểm tra Node.js. Thiếu thì trên macOS script gợi ý cài Node 22 bằng Homebrew, trên Linux và WSL nó mở trang tải Node.js.</li>
        <li>Mở trang đăng ký Cloudflare, rồi chạy <code>wrangler login</code> (không cần API token).</li>
        <li>Tải mã Worker từ <a href="/setup/cloud-voice-worker.js">/setup/cloud-voice-worker.js</a> và kiểm tra SHA-256 <code>{checksums.worker.slice(0, 12)}…</code> trước khi triển khai. Bạn có thể đọc mã trước.</li>
        <li>Triển khai Worker, tạo app key ngẫu nhiên và lưu làm secret của Worker.</li>
        <li>Gọi thử một câu và phát âm thanh thử.</li>
      </ul>
      <p className="limits-note">Gỡ bỏ: <code>cd ~/.kwankii-cloud-voice &amp;&amp; npx wrangler delete kwankii-cloud-voice</code></p>
    </>
  );
}
