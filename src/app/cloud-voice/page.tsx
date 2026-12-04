import Link from "next/link";
import checksums from "@/lib/cloud-voice-checksums.json";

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

      <div className="section-head"><h2>macOS</h2></div>
      <ol className="steps">
        <li>
          Tải script:{" "}
          <a className="btn primary" href="/setup/cloud-voice-macos.sh" download>Tải cloud-voice-macos.sh</a>
        </li>
        <li>
          Kiểm tra file bằng lệnh sau. Kết quả phải trùng mã dưới đây.
          <pre><code>shasum -a 256 ~/Downloads/cloud-voice-macos.sh</code></pre>
          <p className="hint">SHA-256: <code data-testid="script-sha">{checksums.script}</code></p>
        </li>
        <li>
          Chạy script và làm theo từng bước trên màn hình:
          <pre><code>bash ~/Downloads/cloud-voice-macos.sh</code></pre>
        </li>
        <li>Dán địa chỉ Worker và app key vào <Link href="/settings">Cài đặt</Link>, bật “Bật giọng đám mây”, rồi bấm “Thử kết nối”.</li>
      </ol>

      <div className="section-head"><h2>Script làm gì</h2></div>
      <ul className="steps">
        <li>Kiểm tra Node.js, cài bằng Homebrew nếu bạn đồng ý.</li>
        <li>Mở trang đăng ký Cloudflare, rồi chạy <code>wrangler login</code> (không cần API token).</li>
        <li>Tải mã Worker từ <a href="/setup/cloud-voice-worker.js">/setup/cloud-voice-worker.js</a> và kiểm tra SHA-256 <code>{checksums.worker.slice(0, 12)}…</code> trước khi triển khai. Bạn có thể đọc mã trước.</li>
        <li>Triển khai Worker, tạo app key ngẫu nhiên và lưu làm secret của Worker.</li>
        <li>Gọi thử một câu và phát âm thanh thử.</li>
      </ul>
      <p className="limits-note">Gỡ bỏ: <code>cd ~/.kwankii-cloud-voice &amp;&amp; npx wrangler delete kwankii-cloud-voice</code></p>
    </>
  );
}
