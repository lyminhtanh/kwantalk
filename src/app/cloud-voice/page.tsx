import checksums from "@/lib/cloud-voice-checksums.json";
import { OpenSetupAssistant } from "./assistant-button";

export const metadata = { title: "Cài giọng đám mây · KwanTalk" };

export default function CloudVoiceGuidePage() {
  return (
    <>
      <h1 className="page-title">Cài giọng đám mây</h1>
      <p className="page-sub">Giọng tiếng Anh tự nhiên hơn, miễn phí, chạy trong tài khoản Cloudflare của chính bạn. Tiếng Việt vẫn dùng giọng trình duyệt.</p>

      <div className="card">
        <h3>Trước khi cài</h3>
        <p>Script gửi các câu tiếng Anh bạn học tới Worker trong tài khoản Cloudflare của bạn. Không có máy chủ nào của KwanTalk nằm giữa. Gói miễn phí của Cloudflare cho khoảng 7.000 ký tự mỗi ngày. Đừng bật gói Workers Paid nếu muốn giữ miễn phí.</p>
      </div>

      <div className="section-head"><h2>Chọn máy của bạn</h2></div>
      <ol className="steps">
        <li>
          <strong>macOS, Linux hoặc Windows qua WSL:</strong> bấm nút dưới đây. Trợ lý trong app dẫn bạn tải script, kiểm tra mã SHA-256, chạy script trong Terminal và dán kết quả về app, mỗi bước một lệnh sẵn để chép.
          <div className="card-actions"><OpenSetupAssistant label="Cài bằng script cùng trợ lý" query="cài bằng script" /></div>
        </li>
        <li>
          <strong>Điện thoại hoặc máy khác:</strong> không cần Terminal. Trợ lý trong app sẽ dẫn bạn cài từng bước ngay trên trang Cloudflare bằng trình duyệt.
          <div className="card-actions"><OpenSetupAssistant label="Cài từng bước cùng trợ lý" /></div>
          <p className="hint">Đường này chưa thử trên máy thật, nên nếu một nút trên trang Cloudflare khác chữ trong hướng dẫn, cứ làm theo ý của bước rồi quay lại trợ lý để kiểm tra.</p>
        </li>
      </ol>

      <div className="section-head"><h2>Script</h2></div>
      <div className="card">
        <p>
          <a className="btn primary" href="/setup/cloud-voice-macos.sh" download>Tải cloud-voice-macos.sh</a>
        </p>
        <p className="hint">SHA-256: <code data-testid="script-sha">{checksums.script}</code></p>
        <p>Bạn có thể đọc mã Worker tại <a href="/setup/cloud-voice-worker.js">/setup/cloud-voice-worker.js</a> trước khi chạy. Các bước kiểm tra và chạy script nằm trong trợ lý, để bạn làm tiếp ngay tại đó.</p>
      </div>
      <p className="limits-note">Gỡ bỏ: <code>cd ~/.kwankii-cloud-voice &amp;&amp; npx wrangler delete kwankii-cloud-voice</code></p>
    </>
  );
}
