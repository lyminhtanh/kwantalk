import { Annotation, END, START, StateGraph } from "@langchain/langgraph/web";
import type { RunnableConfig } from "@langchain/core/runnables";
import {
  type Feature,
  INITIAL_SETUP,
  REQUIRED_WORKER_FEATURE,
  type ScriptDevice,
  type SetupEvent,
  type SetupPath,
  type SetupServices,
  type SetupState,
  type Step,
  isWorkerAddress,
  neededBindings,
} from "./types.ts";

const Graph = Annotation.Root({
  step: Annotation<Step>(),
  path: Annotation<SetupPath | null>(),
  device: Annotation<ScriptDevice | null>(),
  features: Annotation<Feature[]>(),
  url: Annotation<string>(),
  error: Annotation<string>(),
  history: Annotation<Step[]>(),
  event: Annotation<SetupEvent | null>(),
});
type G = typeof Graph.State;
type Update = Partial<G>;

const FORWARD: Partial<Record<Step, Step>> = { key: "cloudflare", cloudflare: "secret", secret: "bindings", bindings: "url", download: "run", run: "paste" };
const FEATURES: readonly Feature[] = ["voice", "ai", "publish"];
const DEVICES: readonly ScriptDevice[] = ["mac", "linux", "windows"];
/** The learner feature each Worker health name turns on, for the script path where nothing was picked in the card. */
const FROM_HEALTH: readonly (readonly [string, Feature])[] = [["tts", "voice"], ["ai-review", "ai"], ["public", "publish"]];

/** Move to another step and remember where the learner came from. */
const go = (s: G, to: Step): Update => ({ step: to, history: [...s.history, s.step], error: "" });

const servicesOf = (config: RunnableConfig) => config.configurable?.services as SetupServices;

const graph = new StateGraph(Graph)
  .addNode("start", (s: G): Update => go({ ...s, history: [] }, "method"))
  .addNode("startScript", (s: G): Update => ({ ...go({ ...s, history: [] }, "device"), path: "script", device: null, features: [], url: "" }))
  .addNode("pickPath", (s: G): Update => {
    const event = s.event;
    if (s.step !== "method" || event?.type !== "PICK_PATH") return {};
    if (event.path === "script") return { ...go(s, "device"), path: "script", features: [] };
    if (event.path === "manual") return { ...go(s, "features"), path: "manual" };
    return {};
  })
  .addNode("pickDevice", (s: G): Update => {
    const event = s.event;
    if (s.step !== "device" || event?.type !== "PICK_DEVICE") return {};
    if (!DEVICES.includes(event.device)) return { error: "Chọn máy của bạn trước." };
    return { ...go(s, "download"), device: event.device };
  })
  .addNode("pick", async (s: G, config: RunnableConfig): Promise<Update> => {
    const event = s.event;
    if (s.step !== "features" || event?.type !== "PICK") return {};
    const features = FEATURES.filter((feature) => event.features.includes(feature));
    if (!features.length) return { error: "Chọn ít nhất một tính năng." };
    try {
      await servicesOf(config).ensureKey();
    } catch {
      return { error: "Chưa tạo được app key trên máy này. Thử lại sau." };
    }
    return { ...go(s, "key"), features };
  })
  .addNode("next", (s: G): Update => {
    const to = FORWARD[s.step];
    return to ? go(s, to) : {};
  })
  .addNode("back", (s: G): Update => {
    const history = [...s.history];
    const to = history.pop() ?? "idle";
    return { step: to, history, error: "" };
  })
  .addNode("setUrl", (s: G): Update => {
    const event = s.event;
    if ((s.step !== "url" && s.step !== "paste" && s.step !== "failed") || event?.type !== "SET_URL") return {};
    if (!isWorkerAddress(event.url)) return { error: "Địa chỉ phải có dạng https://tên-của-bạn.workers.dev" };
    // The script made its own key in the terminal; the card must hand it back for the check. It rides this event only and is never kept in state.
    const key = event.key?.trim() ?? "";
    if (s.path === "script" && key.length < 16) return { error: "Dán app key script đã in ở cuối Terminal. Lấy lại bằng lệnh grep APP_KEY." };
    const url = event.url.trim().replace(/\/$/, "");
    // From "failed" the history already ends with "url" (or "paste"), so a retry does not add to it.
    return s.step === "failed" ? { step: "checking", url, error: "" } : { ...go(s, "checking"), url };
  })
  .addNode("check", async (s: G, config: RunnableConfig): Promise<Update> => {
    const services = servicesOf(config);
    const pastedKey = s.event?.type === "SET_URL" ? s.event.key?.trim() : undefined;
    const script = s.path === "script";
    const health = await services.health(s.url, script ? pastedKey : undefined).catch(() => null);
    if (!health) return { step: "failed", error: "Worker chưa trả lời. Worker mới có thể cần một hai phút, bạn thử lại sau." };
    if (health.problem === "key") return { step: "failed", error: script ? "Worker từ chối app key. Dán lại đúng key script in ở cuối Terminal (lệnh grep APP_KEY), rồi thử lại trên bước này." : "Worker từ chối app key. Kiểm tra secret APP_KEY ở bước 4: nó phải giống hệt key ở bước 2." };
    if (health.problem === "origin") return { step: "failed", error: "Worker từ chối domain của app này. Nếu bạn dùng domain riêng, thêm nó vào biến ALLOWED_ORIGINS của Worker." };
    if (script && !health.features.includes("tts")) return { step: "failed", error: "Worker trả lời nhưng chưa có giọng AI. Script bản mới luôn gắn binding AI; chạy lại script để cập nhật Worker." };
    const missing = s.features.filter((feature) => !health.features.includes(REQUIRED_WORKER_FEATURE[feature]));
    if (missing.length) return { step: "failed", error: `Worker chưa sẵn sàng cho: ${missing.join(", ")}. Kiểm tra lại phần gắn ${neededBindings(missing).join(" và ")}.` };
    const doneFeatures = script ? FROM_HEALTH.filter(([name]) => health.features.includes(name)).map(([, feature]) => feature) : s.features;
    try {
      await services.saveWorker(s.url, doneFeatures, script ? pastedKey : undefined);
    } catch {
      return { step: "failed", error: "Worker đã trả lời nhưng chưa lưu được địa chỉ vào Cài đặt." };
    }
    return { step: "done", features: doneFeatures, error: "" };
  })
  .addNode("cancel", (): Update => ({ ...INITIAL_SETUP }))
  .addNode("ignore", (): Update => ({}))
  .addConditionalEdges(START, (s: G) => {
    switch (s.event?.type) {
      case "START": return s.step === "idle" || s.step === "done" || s.step === "failed" ? "start" : "ignore";
      case "START_SCRIPT": return s.step === "idle" || s.step === "done" || s.step === "failed" ? "startScript" : "ignore";
      case "PICK_PATH": return "pickPath";
      case "PICK_DEVICE": return "pickDevice";
      case "PICK": return "pick";
      case "NEXT": return "next";
      case "BACK": return s.step === "idle" || s.step === "checking" ? "ignore" : "back";
      case "SET_URL": return "setUrl";
      case "CANCEL": return "cancel";
      default: return "ignore";
    }
  })
  .addConditionalEdges("setUrl", (s: G) => (s.step === "checking" ? "check" : END))
  .addEdge("start", END)
  .addEdge("startScript", END)
  .addEdge("pickPath", END)
  .addEdge("pickDevice", END)
  .addEdge("pick", END)
  .addEdge("next", END)
  .addEdge("back", END)
  .addEdge("check", END)
  .addEdge("cancel", END)
  .addEdge("ignore", END)
  .compile();

/** Apply one event to the saved state and return the new state. Nothing outside the services is touched. */
export async function runSetup(state: SetupState, event: SetupEvent, services: SetupServices): Promise<SetupState> {
  const out = await graph.invoke(
    { step: state.step, path: state.path ?? null, device: state.device ?? null, features: state.features, url: state.url, error: state.error, history: state.history, event },
    { configurable: { services } },
  );
  return { v: 1, step: out.step, path: out.path ?? null, device: out.device ?? null, features: out.features, url: out.url, error: out.error, history: out.history };
}
