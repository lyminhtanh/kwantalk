import { Annotation, END, START, StateGraph } from "@langchain/langgraph/web";
import type { RunnableConfig } from "@langchain/core/runnables";
import {
  type CommunityEvent,
  type CommunityFlow,
  type CommunityServices,
  type CommunityState,
  type CommunityStep,
  INITIAL_COMMUNITY,
  describeFailure,
} from "./community-types.ts";
import type { DirectoryEntry } from "../../community.ts";

const Graph = Annotation.Root({
  flow: Annotation<CommunityFlow | null>(),
  step: Annotation<CommunityStep>(),
  error: Annotation<string>(),
  message: Annotation<string>(),
  lessonId: Annotation<string>(),
  query: Annotation<string>(),
  level: Annotation<string>(),
  offset: Annotation<number>(),
  total: Annotation<number>(),
  results: Annotation<DirectoryEntry[]>(),
  reportKey: Annotation<string>(),
  event: Annotation<CommunityEvent | null>(),
});
type G = typeof Graph.State;
type Update = Partial<G>;

const servicesOf = (config: RunnableConfig) => config.configurable?.services as CommunityServices;
const clear: Update = { error: "", message: "" };
/** A cleared state without the version field, which is not part of the graph's state. */
const CLEARED: Partial<typeof INITIAL_COMMUNITY> = { ...INITIAL_COMMUNITY };
delete CLEARED.v;

const BLOCKED = {
  "no-worker": "Bạn chưa cài Worker. Gõ “cài cloudflare từng bước” để cài.",
  "no-kv": "Worker của bạn chưa gắn KV tên LESSONS, hoặc là bản cũ. Chạy lại bước gắn KV (hoặc script cài), rồi thử lại.",
  rejected: "Worker từ chối app key hoặc domain của app. Kiểm tra lại phần cài Cloudflare.",
  offline: "Không kết nối được Worker của bạn. Bạn thử lại sau.",
} as const;

const graph = new StateGraph(Graph)
  .addNode("startPublish", async (_s: G, config: RunnableConfig): Promise<Update> => {
    const readiness = await servicesOf(config).readiness();
    if (readiness !== "ok") return { ...CLEARED, flow: "publish", step: "blocked", error: BLOCKED[readiness] };
    return { ...CLEARED, flow: "publish", step: "pick" };
  })
  .addNode("startUnpublish", async (_s: G, config: RunnableConfig): Promise<Update> => {
    const readiness = await servicesOf(config).readiness();
    if (readiness === "no-worker" || readiness === "rejected") return { ...CLEARED, flow: "unpublish", step: "blocked", error: BLOCKED[readiness] };
    return { ...CLEARED, flow: "unpublish", step: "pick" };
  })
  .addNode("choose", (s: G): Update => {
    const event = s.event;
    if (s.step !== "pick" || event?.type !== "CHOOSE" || !event.lessonId) return {};
    return { ...clear, step: "confirm", lessonId: event.lessonId };
  })
  .addNode("confirm", async (s: G, config: RunnableConfig): Promise<Update> => {
    const event = s.event;
    if (s.step !== "confirm" || event?.type !== "CONFIRM" || !s.lessonId) return {};
    const services = servicesOf(config);
    try {
      if (s.flow === "publish") {
        // The tick is checked here as well as on the card, so the rule holds whatever sends the event.
        if (!event.rights) return { error: "Bạn cần xác nhận mình có quyền chia sẻ nội dung này." };
        const result = await services.publish(s.lessonId, event.meta);
        return { ...clear, step: "done", message: result.registered ? `Đã đăng “${result.title}”. Mọi người sẽ tìm thấy bài trong vài giây.` : `Đã đăng “${result.title}” lên Worker của bạn. Chưa báo được Directory, nên bài sẽ hiện trong danh sách chậm hơn, tối đa một ngày.` };
      }
      const result = await services.unpublish(s.lessonId);
      return { ...clear, step: "done", message: result.registered ? `Đã gỡ “${result.title}”. Bản đã có trên máy người khác vẫn còn.` : `Đã gỡ “${result.title}” khỏi Worker của bạn. Chưa báo được Directory, nên bài có thể còn hiện trong danh sách tối đa một ngày. Bản đã có trên máy người khác vẫn còn.` };
    } catch (error) {
      return { step: "failed", error: describeFailure(error), message: "" };
    }
  })
  .addNode("startSearch", async (s: G, config: RunnableConfig): Promise<Update> => {
    const event = s.event;
    if (event?.type !== "START_SEARCH") return {};
    const services = servicesOf(config);
    const base = { ...CLEARED, flow: "search" as const, query: event.query, level: event.level };
    if (!services.directoryReady()) return { ...base, step: "blocked", error: describeFailure({ code: "no_directory" }) };
    try {
      const found = await services.search(event.query, event.level, 0);
      return { ...base, step: "results", results: found.items, total: found.total, offset: found.items.length };
    } catch (error) {
      return { ...base, step: "failed", error: describeFailure(error) };
    }
  })
  .addNode("more", async (s: G, config: RunnableConfig): Promise<Update> => {
    if (s.flow !== "search" || s.step !== "results" || s.results.length >= s.total) return {};
    try {
      const found = await servicesOf(config).search(s.query, s.level, s.offset);
      const have = new Set(s.results.map((item) => item.key));
      return { ...clear, results: [...s.results, ...found.items.filter((item) => !have.has(item.key))], total: found.total, offset: s.offset + found.items.length };
    } catch (error) {
      return { error: describeFailure(error), message: "" };
    }
  })
  .addNode("importOne", async (s: G, config: RunnableConfig): Promise<Update> => {
    const event = s.event;
    const entry = event?.type === "IMPORT" ? s.results.find((item) => item.key === event.key) : undefined;
    if (s.flow !== "search" || s.step !== "results" || !entry) return {};
    try {
      const outcome = await servicesOf(config).importEntry(entry);
      return outcome === "added" ? { ...clear, message: `Đã thêm “${entry.title}” vào Thư viện.` } : { ...clear, message: `“${entry.title}” đã có trong Thư viện của bạn.` };
    } catch (error) {
      return { error: describeFailure(error), message: "" };
    }
  })
  .addNode("report", (s: G): Update => {
    const event = s.event;
    if (s.flow !== "search" || s.step !== "results" || event?.type !== "REPORT" || !s.results.some((item) => item.key === event.key)) return {};
    return { ...clear, step: "reason", reportKey: event.key };
  })
  .addNode("reason", async (s: G, config: RunnableConfig): Promise<Update> => {
    const event = s.event;
    if (s.step !== "reason" || event?.type !== "REASON") return {};
    try {
      await servicesOf(config).report(s.reportKey, event.reason, event.note);
      // The learner does not see a reported lesson again, whatever the Directory decides.
      const results = s.results.filter((item) => item.key !== s.reportKey);
      return { ...clear, step: "results", reportKey: "", results, total: Math.max(0, s.total - 1), message: "Đã gửi báo cáo. Bài này sẽ không hiện lại với bạn." };
    } catch (error) {
      return { error: describeFailure(error), message: "" };
    }
  })
  .addNode("back", (s: G): Update => {
    if (s.step === "confirm") return { ...clear, step: "pick", lessonId: "" };
    if (s.step === "reason") return { ...clear, step: "results", reportKey: "" };
    return { ...CLEARED };
  })
  .addNode("cancel", (): Update => ({ ...CLEARED }))
  .addNode("ignore", (): Update => ({}))
  .addConditionalEdges(START, (s: G) => {
    const idle = s.step === "idle" || s.step === "done" || s.step === "failed" || s.step === "blocked";
    switch (s.event?.type) {
      case "START_PUBLISH": return idle ? "startPublish" : "ignore";
      case "START_UNPUBLISH": return idle ? "startUnpublish" : "ignore";
      case "START_SEARCH": return idle || s.step === "results" ? "startSearch" : "ignore";
      case "CHOOSE": return "choose";
      case "CONFIRM": return "confirm";
      case "MORE": return "more";
      case "IMPORT": return "importOne";
      case "REPORT": return "report";
      case "REASON": return "reason";
      case "BACK": return s.step === "idle" ? "ignore" : "back";
      case "CANCEL": return "cancel";
      default: return "ignore";
    }
  })
  .addEdge("startPublish", END)
  .addEdge("startUnpublish", END)
  .addEdge("choose", END)
  .addEdge("confirm", END)
  .addEdge("startSearch", END)
  .addEdge("more", END)
  .addEdge("importOne", END)
  .addEdge("report", END)
  .addEdge("reason", END)
  .addEdge("back", END)
  .addEdge("cancel", END)
  .addEdge("ignore", END)
  .compile();

/** Apply one event to the saved state and return the new state. Outside calls happen only through the services. */
export async function runCommunity(state: CommunityState, event: CommunityEvent, services: CommunityServices): Promise<CommunityState> {
  const out = await graph.invoke({ ...state, event }, { configurable: { services } });
  return {
    v: 1,
    flow: out.flow,
    step: out.step,
    error: out.error,
    message: out.message,
    lessonId: out.lessonId,
    query: out.query,
    level: out.level,
    offset: out.offset,
    total: out.total,
    results: out.results,
    reportKey: out.reportKey,
  };
}
