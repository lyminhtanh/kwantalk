"use client";

import { useState } from "react";
import checksums from "@/lib/cloud-voice-checksums.json";
import { type Feature, type ScriptDevice, type SetupEvent, type SetupState, neededBindings } from "@/lib/guide/flow/types";

const NUMBER: Partial<Record<SetupState["step"], number>> = { features: 1, key: 2, cloudflare: 3, secret: 4, bindings: 5, url: 6, device: 1, download: 2, run: 3, paste: 4 };
const SCRIPT_FILE = "cloud-voice-macos.sh";
const SHA_COMMAND: Record<ScriptDevice, string> = {
  mac: `shasum -a 256 ~/Downloads/${SCRIPT_FILE}`,
  linux: `sha256sum ~/Downloads/${SCRIPT_FILE}`,
  windows: `sha256sum ~/Downloads/${SCRIPT_FILE}`,
};
const RUN_COMMAND = `bash ~/Downloads/${SCRIPT_FILE}`;
const KEY_COMMAND = "grep APP_KEY ~/.kwankii-cloud-voice/.env";
const WSL_COMMAND = "wsl --install";
const FEATURE_LABEL: Record<Feature, string> = { voice: "Giọng đám mây", ai: "AI kiểm tra câu", publish: "Đăng bài cho người khác" };
const BINDING_STEP = {
  AI: "Trong Worker, mở Bindings, chọn Add, chọn Workers AI. Đặt tên biến là AI.",
  KV: "Trong Cloudflare, mở Storage & Databases, chọn KV, tạo một namespace (tên tùy bạn, ví dụ kwankii-lessons). Rồi trong Worker mở Bindings, chọn Add, chọn KV namespace. Đặt tên biến là LESSONS và chọn namespace vừa tạo.",
} as const;

const sha256Hex = async (buffer: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", buffer))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** Copies the Worker code after checking it against the SHA-256 the app was built with. Returns a short message for the learner. */
async function copyWorkerCode(): Promise<string> {
  try {
    const response = await fetch("/setup/cloud-voice-worker.js", { cache: "no-store" });
    if (!response.ok) return "Không tải được mã Worker. Kiểm tra mạng rồi thử lại.";
    const buffer = await response.arrayBuffer();
    if ((await sha256Hex(buffer)) !== checksums.worker) return "Mã tải về không khớp mã kiểm tra SHA-256. Đừng dán nó. Tải lại trang rồi thử lại.";
    await navigator.clipboard.writeText(new TextDecoder().decode(buffer));
    return "Đã sao chép mã Worker (đã kiểm tra SHA-256).";
  } catch (error) {
    console.error("Could not copy the Worker code", error);
    return "Không sao chép được. Cho phép app dùng bộ nhớ tạm rồi thử lại.";
  }
}

async function copyText(text: string): Promise<string> {
  try {
    await navigator.clipboard.writeText(text);
    return "Đã sao chép.";
  } catch (error) {
    console.error("Could not copy", error);
    return "Không sao chép được. Hãy chọn và sao chép bằng tay.";
  }
}

const A = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

type Props = { state: SetupState; busy: boolean; appKey: string; onEvent: (event: SetupEvent) => void; /** r2-C N4: show the cloud-voice guide first instead of jumping into install. */ onGuideFirst?: () => void };

/** The card for the step the learner is on in the "Cài Cloudflare" guide flow. It only shows steps and sends events; the flow decides what happens. */
export function SetupCard({ state, busy, appKey, onEvent, onGuideFirst }: Props) {
  const [picked, setPicked] = useState<Feature[]>(state.features.length ? state.features : ["voice"]);
  const [url, setUrl] = useState(state.url);
  const [pastedKey, setPastedKey] = useState("");
  const [note, setNote] = useState("");
  const script = state.path === "script";
  const device: ScriptDevice = state.device ?? "linux";
  const total = script ? 4 : 6;
  const number = state.step === "failed" ? (script ? 4 : 6) : NUMBER[state.step];
  const nav = (next?: { label: string; disabled?: boolean }) => (
    <div className="card-actions">
      {next && <button className="btn primary" disabled={busy || next.disabled} onClick={() => onEvent({ type: "NEXT" })}>{next.label}</button>}
      <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "BACK" })}>Quay lại</button>
      <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy</button>
    </div>
  );
  const run = async (task: () => Promise<string>) => setNote(await task());
  const commandBlock = (command: string) => (
    <>
      <code className="guide-key" data-testid="setup-command">{command}</code>
      <div className="card-actions"><button className="btn" onClick={() => run(() => copyText(command))}>Sao chép lệnh</button></div>
    </>
  );
  const workerFields = (withKey: boolean) => (
    <>
      <input aria-label="Địa chỉ chỗ lưu trên mạng (Worker)" className="input" value={url} placeholder="https://tên-của-bạn.workers.dev" onChange={(event) => setUrl(event.target.value)} />
      {withKey && <input aria-label="App key từ script" type="password" className="input" autoComplete="off" placeholder="App key script in ở cuối Terminal" value={pastedKey} onChange={(event) => setPastedKey(event.target.value)} />}
    </>
  );

  return (
    <article className="guide-card" data-testid="setup-card" data-step={state.step}>
      <h4>Cài Cloudflare{number ? ` · Bước ${number}/${total}` : ""}</h4>
      {number && (
        <div className="guide-progress" role="progressbar" aria-label="Tiến độ cài Cloudflare" aria-valuemin={1} aria-valuemax={total} aria-valuenow={number}>
          <span style={{ width: `${(number / total) * 100}%` }} />
        </div>
      )}

      {state.step === "method" && (
        <>
          <p>Bạn muốn cài cách nào?</p>
          <div className="guide-choices">
            <button className="btn primary" disabled={busy} onClick={() => onEvent({ type: "PICK_PATH", path: "script" })}>Cài bằng script trong Terminal</button>
            <button className="btn" disabled={busy} onClick={() => onEvent({ type: "PICK_PATH", path: "manual" })}>Cài tay trên Cloudflare</button>
            {onGuideFirst && <button type="button" className="btn quiet" disabled={busy} onClick={onGuideFirst}>Xem hướng dẫn trước</button>}
          </div>
          <p className="guide-note">Script chạy trên macOS, Linux hoặc Windows qua WSL2. Cài tay làm ngay trên trang Cloudflare bằng trình duyệt, hợp với điện thoại.</p>
          <div className="card-actions">
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy</button>
          </div>
        </>
      )}

      {state.step === "device" && (
        <>
          <p>Script sẽ chạy trên máy nào?</p>
          <div className="guide-choices">
            <button className="btn" disabled={busy} onClick={() => onEvent({ type: "PICK_DEVICE", device: "mac" })}>macOS</button>
            <button className="btn" disabled={busy} onClick={() => onEvent({ type: "PICK_DEVICE", device: "linux" })}>Linux</button>
            <button className="btn" disabled={busy} onClick={() => onEvent({ type: "PICK_DEVICE", device: "windows" })}>Windows qua WSL2</button>
          </div>
          <p className="guide-note">Trên Windows, script chạy trong WSL2 (Ubuntu), không chạy trực tiếp trên Windows.</p>
          {nav()}
        </>
      )}

      {state.step === "download" && (
        <>
          {device === "windows" && (
            <>
              <p>Trên Windows, cài WSL2 trước: mở PowerShell bằng quyền quản trị, chạy lệnh này, rồi mở Ubuntu:</p>
              {commandBlock(WSL_COMMAND)}
            </>
          )}
          <p>Tải script, rồi kiểm tra mã SHA-256 trước khi chạy:</p>
          <div className="card-actions"><a className="btn primary" href="/setup/cloud-voice-macos.sh" download>Tải script</a></div>
          <p className="guide-note">Mã SHA-256 đúng:</p>
          <code className="guide-key" data-testid="script-sha">{checksums.script}</code>
          {commandBlock(SHA_COMMAND[device])}
          <p className="guide-note">Kết quả lệnh phải trùng mã trên. Sai thì tải lại, đừng chạy script.</p>
          {note && <p role="status">{note}</p>}
          <div className="card-actions">
            <button className="btn primary" disabled={busy} onClick={() => onEvent({ type: "NEXT" })}>Mã khớp, tiếp tục</button>
            <a className="btn" href="/setup/cloud-voice-macos.sh" download>Tải lại script</a>
          </div>
          {nav()}
        </>
      )}

      {state.step === "run" && (
        <>
          <p>Chạy script trong Terminal{device === "windows" ? " trong Ubuntu (WSL2)" : ""}. Script dẫn bạn đăng nhập Cloudflare, tự tạo Worker và app key, gắn thêm kho KV nếu bạn chọn đăng bài, rồi thử phát một câu.</p>
          {commandBlock(RUN_COMMAND)}
          <p className="guide-note">Script lỗi giữa chừng? Chạy lại lệnh trên. Script dùng lại thư mục và kho KV cũ, không tạo trùng.</p>
          {note && <p role="status">{note}</p>}
          <div className="card-actions">
            <button className="btn primary" disabled={busy} onClick={() => onEvent({ type: "NEXT" })}>Script chạy xong, tiếp tục</button>
          </div>
          {nav()}
        </>
      )}

      {state.step === "paste" && (
        <>
          <p>Script chạy xong sẽ in địa chỉ Worker. Dán địa chỉ đó và app key script vào đây để trợ lý kiểm tra và lưu giúp.</p>
          {workerFields(true)}
          <p className="guide-note">Chưa thấy app key? Lệnh này in nó ra:</p>
          {commandBlock(KEY_COMMAND)}
          {state.error && <p role="alert" className="guide-error">{state.error}</p>}
          {note && <p role="status">{note}</p>}
          <div className="card-actions">
            <button className="btn primary" disabled={busy} onClick={() => onEvent({ type: "SET_URL", url, key: pastedKey })}>Kiểm tra Worker</button>
          </div>
          {nav()}
        </>
      )}

      {state.step === "features" && (
        <>
          <p>Bạn muốn dùng những gì? Mỗi thứ chỉ thêm các bước nó cần.</p>
          <div className="guide-choices">
            {(Object.keys(FEATURE_LABEL) as Feature[]).map((feature) => (
              <label key={feature}>
                <input type="checkbox" checked={picked.includes(feature)} onChange={(event) => setPicked((current) => (event.target.checked ? [...current, feature] : current.filter((item) => item !== feature)))} />
                {" "}{FEATURE_LABEL[feature]}
              </label>
            ))}
          </div>
          {state.error && <p role="alert" className="guide-error">{state.error}</p>}
          <div className="card-actions">
            <button className="btn primary" disabled={busy} onClick={() => onEvent({ type: "PICK", features: picked })}>Tiếp tục</button>
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy</button>
          </div>
        </>
      )}

      {state.step === "key" && (
        <>
          <p>Đây là app key của bạn, app vừa tạo ngay trên máy này. Sao chép nó, bạn sẽ dán vào Cloudflare ở bước 4. Key cũng được lưu trong Cài đặt, mục giọng đám mây.</p>
          <code className="guide-key" data-testid="setup-key">{appKey}</code>
          <div className="card-actions"><button className="btn" onClick={() => run(() => copyText(appKey))}>Sao chép key</button></div>
          {note && <p role="status">{note}</p>}
          {nav({ label: "Đã sao chép, tiếp tục" })}
        </>
      )}

      {state.step === "cloudflare" && (
        <>
          <ol>
            <li>Đăng nhập (hoặc đăng ký miễn phí) tại <A href="https://dash.cloudflare.com/">dash.cloudflare.com</A>.</li>
            <li>Mở Workers &amp; Pages, chọn Create, chọn mẫu Hello World, rồi bấm Deploy.</li>
            <li>Bấm Edit code, xóa mã mẫu, dán mã bên dưới, rồi bấm Deploy.</li>
          </ol>
          <div className="card-actions"><button className="btn" onClick={() => run(copyWorkerCode)}>Sao chép mã Worker</button></div>
          {note && <p role="status">{note}</p>}
          <p className="guide-note">Tên các nút ở trên theo giao diện Cloudflare lúc viết. Nếu khác, cứ làm theo ý của bước, rồi dùng nút Kiểm tra ở bước cuối để biết còn thiếu gì.</p>
          {nav({ label: "Đã deploy, tiếp tục" })}
        </>
      )}

      {state.step === "secret" && (
        <>
          <ol>
            <li>Trong Worker, mở Settings, rồi Variables and Secrets.</li>
            <li>Chọn Add. Loại là Secret, tên là APP_KEY, giá trị là key bạn đã sao chép ở bước 2.</li>
            <li>Bấm Deploy.</li>
          </ol>
          <div className="card-actions"><button className="btn" onClick={() => run(() => copyText(appKey))}>Sao chép key lần nữa</button></div>
          {note && <p role="status">{note}</p>}
          {nav({ label: "Đã thêm, tiếp tục" })}
        </>
      )}

      {state.step === "bindings" && (
        <>
          <p>Gắn thêm cho Worker:</p>
          <ol>
            {neededBindings(state.features).map((binding) => <li key={binding}>{BINDING_STEP[binding]}</li>)}
          </ol>
          <p>Sau khi gắn xong, bấm Deploy lại.</p>
          {nav({ label: "Đã gắn xong, tiếp tục" })}
        </>
      )}

      {state.step === "url" && (
        <>
          <p>Dán địa chỉ Worker của bạn. Nó có dạng https://tên-của-bạn.workers.dev và hiện ở trang của Worker.</p>
          {workerFields(false)}
          {state.error && <p role="alert" className="guide-error">{state.error}</p>}
          <p className="guide-note">Worker mới có thể cần một hai phút mới trả lời. Nút Kiểm tra sẽ tự thử lại trong khoảng hai phút.</p>
          <div className="card-actions">
            <button className="btn primary" disabled={busy} onClick={() => onEvent({ type: "SET_URL", url })}>Kiểm tra</button>
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "BACK" })}>Quay lại</button>
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy</button>
          </div>
        </>
      )}

      {state.step === "failed" && (
        <>
          {script ? (
            <>
              <p>Sửa lại rồi thử ngay trên bước này, không cần chạy lại script.</p>
              {workerFields(true)}
              <p className="guide-note">Lấy lại app key bằng lệnh này, dán đúng dòng sau dấu = :</p>
              {commandBlock(KEY_COMMAND)}
              <p className="guide-note">Script vẫn lỗi? Chạy lại lệnh <code>{RUN_COMMAND}</code> trong Terminal, script dùng lại kho cũ.</p>
            </>
          ) : (
            <>
              <p>Dán địa chỉ Worker của bạn. Nó có dạng https://tên-của-bạn.workers.dev và hiện ở trang của Worker.</p>
              {workerFields(false)}
            </>
          )}
          {state.error && <p role="alert" className="guide-error">{state.error}</p>}
          {note && <p role="status">{note}</p>}
          <p className="guide-note">Worker mới có thể cần một hai phút mới trả lời. Nút kiểm tra sẽ tự thử lại trong khoảng hai phút.</p>
          <div className="card-actions">
            <button className="btn primary" disabled={busy} onClick={() => onEvent({ type: "SET_URL", url, key: script ? pastedKey : undefined })}>{script ? "Kiểm tra lại" : "Kiểm tra"}</button>
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "BACK" })}>Quay lại</button>
            <button className="btn quiet" disabled={busy} onClick={() => onEvent({ type: "CANCEL" })}>Hủy</button>
          </div>
        </>
      )}

      {state.step === "checking" && <p role="status">Đang kiểm tra Worker. Việc này có thể mất tới hai phút.</p>}

      {state.step === "done" && (
        <>
          <p role="status">Xong. Worker của bạn sẵn sàng cho: {state.features.map((feature) => FEATURE_LABEL[feature]).join(", ")}.</p>
          {state.features.includes("voice") && <p>Giọng đám mây đã được bật trong Cài đặt.</p>}
          {script && <p>Đồng bộ chưa bật. Muốn đồng bộ, bật tay trong Cài đặt → Nâng cao → Cloudflare của bạn khi bạn muốn.</p>}
          <div className="card-actions">
            <button className="btn" onClick={() => onEvent({ type: "CANCEL" })}>Đóng</button>
          </div>
        </>
      )}
    </article>
  );
}
