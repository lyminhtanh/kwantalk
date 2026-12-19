import assert from "node:assert/strict";
import { test } from "node:test";
import { FlowHost } from "./host.ts";

function fakeStorage() {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, v) };
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
function makeHost(overrides = {}) {
  const storage = fakeStorage();
  const said = [];
  const changes = [];
  const busyLog = [];
  const host = new FlowHost({
    storage,
    say: (t) => said.push(t),
    onError: (...a) => overrides.errors?.push(a),
    onChange: (id, s) => changes.push([id, s]),
    onBusyChange: (b) => busyLog.push(b),
  });
  return { host, storage, said, changes, busyLog };
}
function def(id, run, extra = {}) {
  return {
    id,
    initial: { step: "idle", n: 0 },
    isIdle: (s) => s.step === "idle",
    load: (raw) => {
      if (!raw) return { state: { step: "idle", n: 0 }, reset: false };
      try { const v = JSON.parse(raw); if (!v || typeof v.step !== "string") throw new Error("bad"); return { state: v, reset: false }; }
      catch { return { state: { step: "idle", n: 0 }, reset: true }; }
    },
    save: (s) => JSON.stringify(s),
    storageKey: `k:${id}`,
    loadRun: async () => run,
    ...extra,
  };
}
const tick = async (run) => ({ ...run.state });

test("send commits, persists, notifies, clears busy", async () => {
  const { host, storage, changes, busyLog } = makeHost();
  host.register(def("a", async (s, e) => ({ step: "run", n: s.n + e.by })));
  assert.equal(await host.send("a", { by: 2 }), true);
  assert.deepEqual(host.state("a"), { step: "run", n: 2 });
  assert.equal(storage.m.get("k:a"), JSON.stringify({ step: "run", n: 2 }));
  assert.deepEqual(changes.at(-1), ["a", { step: "run", n: 2 }]);
  assert.equal(host.isBusy(), false);
  assert.deepEqual(busyLog, [true, false]);
});

test("busy send is dropped observably: returns false, core not called twice", async () => {
  const { host } = makeHost();
  const d = deferred();
  let calls = 0;
  host.register(def("a", async () => { calls++; return d.promise; }));
  const first = host.send("a", {});
  assert.equal(await host.send("a", {}), false);
  assert.equal(calls, 1);
  d.resolve({ step: "run", n: 1 });
  assert.equal(await first, true);
  assert.equal(calls, 1);
});

test("throw: generic say once, busy cleared in finally, state unchanged", async () => {
  const errs = [];
  const { host, said } = makeHost({ errors: errs });
  host.register(def("a", async () => { throw new Error("boom"); }, { errorSay: "Có lỗi khi chạy bước này. Bạn thử lại, hoặc gõ “hủy” để dừng.", errorLabel: "A failed" }));
  assert.equal(await host.send("a", {}), true);
  assert.deepEqual(said, ["Có lỗi khi chạy bước này. Bạn thử lại, hoặc gõ “hủy” để dừng."]);
  assert.equal(errs[0][0], "a");
  assert.equal(host.isBusy(), false);
  assert.deepEqual(host.state("a"), { step: "idle", n: 0 });
});

test("single-open: start(B) while A mid-flow resets+persist A, all ordered pairs", async () => {
  for (const [x, y] of [["a", "b"], ["b", "a"]]) {
    const { host, storage } = makeHost();
    host.register(def("a", async () => ({ step: "run", n: 1 })));
    host.register(def("b", async () => ({ step: "run", n: 2 })));
    await host.start(x, {});
    assert.equal(host.state(x).step, "run");
    await host.start(y, {});
    assert.deepEqual(host.state(x), { step: "idle", n: 0 }, `${x} reset by start(${y})`);
    assert.equal(storage.m.get(`k:${x}`), JSON.stringify({ step: "idle", n: 0 }));
    assert.equal(host.state(y).step, "run");
  }
});

test("closeOthers resets every non-idle other, keeps excepted", async () => {
  const { host } = makeHost();
  host.register(def("a", async () => ({ step: "run", n: 1 })));
  host.register(def("b", async () => ({ step: "run", n: 2 })));
  host.register(def("c", async () => ({ step: "run", n: 3 })));
  await host.send("a", {}); await host.send("b", {}); await host.send("c", {});
  host.closeOthers("b");
  assert.deepEqual(host.state("a"), { step: "idle", n: 0 });
  assert.deepEqual(host.state("b"), { step: "run", n: 2 });
  assert.deepEqual(host.state("c"), { step: "idle", n: 0 });
});

test("generation guard: forceCancel during pending run discards late result, no persist, busy cleared", async () => {
  const { host, storage } = makeHost();
  const d = deferred();
  host.register(def("a", async () => d.promise));
  const pending = host.send("a", {});
  host.forceCancel("a");
  assert.equal(host.isBusy(), false);
  assert.deepEqual(host.state("a"), { step: "idle", n: 0 });
  const persistedAtCancel = storage.m.get("k:a");
  d.resolve({ step: "run", n: 99 });
  assert.equal(await pending, false);
  assert.deepEqual(host.state("a"), { step: "idle", n: 0 });
  assert.equal(storage.m.get("k:a"), persistedAtCancel);
});

test("generation guard on start: start() bumps generation of the started flow", async () => {
  const { host } = makeHost();
  const d = deferred();
  let calls = 0;
  host.register(def("a", async (s, e) => { calls++; return e.late ? d.promise : { step: "run", n: calls }; }));
  const first = host.send("a", { late: true });
  host.forceCancel("a");
  assert.equal(await host.start("a", {}), true);
  d.resolve({ step: "run", n: 99 });
  assert.equal(await first, false);
  assert.deepEqual(host.state("a"), { step: "run", n: 2 });
});

test("restore: loads each flow, reports resets, corrupt -> initial", () => {
  const { host, storage } = makeHost();
  storage.setItem("k:a", JSON.stringify({ step: "mid", n: 5 }));
  storage.setItem("k:b", "{not json");
  host.register(def("a", async (s) => s));
  host.register(def("b", async (s) => s));
  const { resets } = host.restore();
  assert.deepEqual(host.state("a"), { step: "mid", n: 5 });
  assert.deepEqual(host.state("b"), { step: "idle", n: 0 });
  assert.deepEqual(resets, ["b"]);
});

test("cancelActive sends mapped event to first active flow with command events", async () => {
  const { host } = makeHost();
  const seen = [];
  host.register(def("a", async (s, e) => { seen.push(["a", e.type]); return e.type === "GO" ? { step: "confirm", n: 1 } : { step: "idle", n: 0 }; }, {
    cancelEvent: { type: "CANCEL" }, backEvent: (s) => ({ type: s.step === "confirm" ? "BACK_TO_COLLECT" : "CANCEL" }),
  }));
  host.register(def("b", async (s, e) => { seen.push(["b", e.type]); return { step: "idle", n: 0 }; }, { cancelEvent: { type: "CANCEL" }, backEvent: () => ({ type: "BACK" }) }));
  await host.send("a", { type: "GO" });
  assert.equal(host.cancelActive("back"), true);
  await Promise.resolve();
  // fire-and-forget send completes async; flush microtasks
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(seen.at(-1), ["a", "BACK_TO_COLLECT"]);
  assert.equal(host.activeId(), null);
  assert.equal(host.cancelActive("cancel"), false);
});

test("timeout: named timeout state + say, busy cleared", async () => {
  const { host, said } = makeHost();
  host.register(def("t", () => new Promise(() => {}), {
    timeoutMs: 20,
    timeoutSay: "chậm quá",
    timeoutState: (prev) => ({ ...prev, step: "failed", error: "timeout-err" }),
  }));
  assert.equal(await host.send("t", {}), true);
  assert.deepEqual(said, ["chậm quá"]);
  assert.deepEqual(host.state("t"), { step: "failed", n: 0, error: "timeout-err" });
  assert.equal(host.isBusy(), false);
});

test("onDone say fires only on transition into done", async () => {
  const { host, said } = makeHost();
  host.register(def("a", async (s, e) => ({ step: e.to, n: 0 }), { onDone: (prev, next) => (next.step === "done" && prev.step !== "done" ? "xong" : null) }));
  await host.send("a", { to: "done" });
  await host.send("a", { to: "done" });
  assert.deepEqual(said, ["xong"]);
});

test("startGuard: start() no-ops (returns false, no closeOthers) when guard fails", async () => {
  const { host } = makeHost();
  host.register(def("a", async () => ({ step: "run", n: 1 })));
  host.register(def("b", async () => ({ step: "run", n: 2 }), { startGuard: (s) => s.step === "idle" || s.step === "done" }));
  await host.send("a", {});
  await host.send("b", {}); // b mid-flow
  await host.send("a", {});
  assert.equal(await host.start("b", {}), false);
  assert.equal(host.state("a").step, "run"); // untouched: guard failed before closeOthers
});

test("lazy loadRun + makeServices async are awaited with current state/event", async () => {
  const { host } = makeHost();
  let loaded = 0;
  host.register(def("a", async (s, e, svc) => ({ step: "run", n: svc.base + e.by }), {
    loadRun: async () => { loaded++; return async (s, e, svc) => ({ step: "run", n: svc.base + e.by }); },
    makeServices: async (s, e) => ({ base: s.n + 10 }),
  }));
  assert.equal(loaded, 0);
  await host.send("a", { by: 1 });
  assert.equal(loaded, 1);
  assert.deepEqual(host.state("a"), { step: "run", n: 11 });
});
