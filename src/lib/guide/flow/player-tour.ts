import { Annotation, END, START, StateGraph } from "@langchain/langgraph/web";

/**
 * Player first-run tour graph (novice PO finding #1 follow-up).
 *
 * Same shape as the guide flows (`setup-flow.ts`, ADR 0017): steps are graph
 * nodes, learner taps are events routed from START, and `runPlayerTour` is a
 * pure `state + event -> state` reduction the UI can unit-test without a DOM.
 * LangGraph.js (`@langchain/langgraph/web`) already runs in the browser for
 * the guide flows, so the tour uses the real graph — loaded lazily with the
 * player tour component, never in the initial bundle. The stable player UI
 * is untouched: this machine only decides which coachmark (if any) shows.
 */

export const TOUR_STEPS = ["idle", "listen", "speak", "settings", "done", "skipped"] as const;
export type TourStep = (typeof TOUR_STEPS)[number];

export type TourEvent =
  | { type: "START" }
  | { type: "NEXT" }
  | { type: "BACK" }
  | { type: "SKIP" }
  | { type: "DONE" }
  | { type: "REPLAY" };

export type PlayerTourState = {
  v: 1;
  step: TourStep;
  /** Steps already passed, so "back" returns to the step before. */
  history: TourStep[];
};

export const INITIAL_TOUR: PlayerTourState = { v: 1, step: "idle", history: [] };

const Graph = Annotation.Root({
  step: Annotation<TourStep>(),
  history: Annotation<TourStep[]>(),
  event: Annotation<TourEvent | null>(),
});
type G = typeof Graph.State;
type Update = Partial<G>;

const FORWARD: Partial<Record<TourStep, TourStep>> = { listen: "speak", speak: "settings", settings: "done" };

/** Move to another step and remember where the learner came from. */
const go = (s: G, to: TourStep): Update => ({ step: to, history: [...s.history, s.step] });

const graph = new StateGraph(Graph)
  .addNode("start", (): Update => ({ step: "listen", history: [] }))
  .addNode("next", (s: G): Update => {
    const to = FORWARD[s.step];
    return to ? go(s, to) : {};
  })
  .addNode("back", (s: G): Update => {
    if (s.step === "idle" || s.step === "done" || s.step === "skipped") return {};
    const history = [...s.history];
    const to = history.pop() ?? "idle";
    return { step: to, history };
  })
  .addNode("skip", (): Update => ({ step: "skipped", history: [] }))
  .addNode("done", (s: G): Update => (s.step === "settings" ? { step: "done", history: [] } : {}))
  .addNode("ignore", (): Update => ({}))
  .addConditionalEdges(START, (s: G) => {
    switch (s.event?.type) {
      case "START":
        return s.step === "idle" ? "start" : "ignore";
      case "REPLAY":
        return "start";
      case "NEXT":
        return "next";
      case "BACK":
        return "back";
      case "SKIP":
        return s.step === "idle" || s.step === "done" || s.step === "skipped" ? "ignore" : "skip";
      case "DONE":
        return "done";
      default:
        return "ignore";
    }
  })
  .addEdge("start", END)
  .addEdge("next", END)
  .addEdge("back", END)
  .addEdge("skip", END)
  .addEdge("done", END)
  .addEdge("ignore", END)
  .compile();

/** Apply one learner tap to the tour state. Terminal steps (done/skipped) ignore everything except REPLAY. */
export async function runPlayerTour(state: PlayerTourState, event: TourEvent): Promise<PlayerTourState> {
  const out = await graph.invoke({ step: state.step, history: state.history, event });
  return { v: 1, step: out.step, history: out.history };
}
