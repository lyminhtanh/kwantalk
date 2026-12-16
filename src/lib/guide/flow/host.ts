/**
 * FlowHost: the one hand-wiring every guide flow used to repeat in guide-chat.tsx
 * (ADR 0181). It owns per-flow state, the single shared busy flag, the generation
 * guard, persistence, reload restore, single-open, and cancel/back dispatch.
 * Flow cores stay pure; each registration supplies its lazy loader and services
 * factory, so dynamic-import sites stay explicit (ADR 0161 perf note).
 *
 * This module is framework-free: React mirrors host snapshots through onChange,
 * and the UI spinner through onBusyChange. No imports of React or next/dynamic.
 */

export type FlowRun<S, E> = (state: S, event: E, services: never) => Promise<S>;

export interface FlowDef<S = never, E = never> {
  id: string;
  initial: S;
  isIdle: (state: S) => boolean;
  load: (raw: string | null) => { state: S; reset: boolean };
  save: (state: S) => string;
  storageKey: string;
  loadRun: () => Promise<FlowRun<S, E>>;
  makeServices?: (state: S, event: E) => unknown | Promise<unknown>;
  /** Persist the restored state too (setup's old update() did). Default false. */
  persistOnRestore?: boolean;
  /** Event dispatched by the host for a typed "cancel" command. */
  cancelEvent?: E;
  /** Event dispatched by the host for a typed "back" command (may depend on state). */
  backEvent?: (state: S) => E;
  /** start() refuses (and closes nothing) while this returns false — setup resumes mid-flow instead. */
  startGuard?: (state: S) => boolean;
  /** Per-flow timeout in ms (tool draft only today); on expiry timeoutState is committed. */
  timeoutMs?: number;
  timeoutSay?: string;
  timeoutState?: (previous: S) => S;
  /** Extra guide line after a transition, e.g. the tool flow's done announcement. */
  onDone?: (previous: S, next: S) => string | null;
  /** Generic error line; defaults to the shared guide-chat wording. */
  errorSay?: string;
  /** console.error label, matching the old per-flow labels. */
  errorLabel?: string;
}

export interface FlowHostDeps {
  storage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
  say: (text: string) => void;
  onError?: (flowId: string, error: unknown) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onChange?: (flowId: string, state: any) => void;
  onBusyChange?: (busy: boolean) => void;
}

interface Entry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  def: FlowDef<any, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  state: any;
  generation: number;
}

const DEFAULT_ERROR_SAY = "Có lỗi khi chạy bước này. Bạn thử lại, hoặc gõ “hủy” để dừng.";

export class FlowHost {
  private readonly deps: FlowHostDeps;
  private readonly entries = new Map<string, Entry>();
  private readonly order: string[] = [];
  private busyOwner: { id: string; token: number } | null = null;
  private tokenCounter = 0;

  constructor(deps: FlowHostDeps) {
    this.deps = deps;
  }

  register<S, E>(def: FlowDef<S, E>): void {
    if (this.entries.has(def.id)) throw new Error(`FlowHost: duplicate flow "${def.id}"`);
    this.entries.set(def.id, { def, state: def.initial, generation: 0 });
    this.order.push(def.id);
  }

  ids(): string[] {
    return [...this.order];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  state<S = any>(id: string): S {
    return this.entry(id).state as S;
  }

  isBusy(): boolean {
    return this.busyOwner !== null;
  }

  /** First registered non-idle flow that knows cancel/back commands (single-open keeps this unambiguous in practice). */
  activeId(command: "cancel" | "back" = "cancel"): string | null {
    for (const id of this.order) {
      const entry = this.entries.get(id)!;
      const knows = command === "cancel" ? entry.def.cancelEvent !== undefined : entry.def.backEvent !== undefined;
      if (knows && !entry.def.isIdle(entry.state)) return id;
    }
    return null;
  }

  /** Reload restore for every registered flow, in one place. Returns ids whose saved state was reset. */
  restore(): { resets: string[] } {
    const resets: string[] = [];
    for (const id of this.order) {
      const entry = this.entries.get(id)!;
      const loaded = entry.def.load(this.deps.storage.getItem(entry.def.storageKey));
      entry.state = loaded.state;
      if (loaded.reset) resets.push(id);
      this.deps.onChange?.(id, entry.state);
      if (entry.def.persistOnRestore) this.persist(entry);
    }
    return { resets };
  }

  /**
   * Sends one event to a flow. Returns false when the event was dropped because
   * another step is still running (busy-drop is observable, never silent), or
   * when the result was discarded by the generation guard (force-cancel/start).
   * Returns true once the event ran — including when the core threw and the
   * generic error line was shown, matching the old behaviour.
   */
  async send<E>(id: string, event: E): Promise<boolean> {
    const entry = this.entry(id);
    if (this.busyOwner) return false;
    const token = ++this.tokenCounter;
    this.busyOwner = { id, token };
    this.deps.onBusyChange?.(true);
    const generation = entry.generation;
    const before = entry.state;
    try {
      const run = await entry.def.loadRun();
      const services = entry.def.makeServices ? await entry.def.makeServices(before, event) : undefined;
      const running = run(before, event, services as never);
      const next: unknown = entry.def.timeoutMs
        ? await Promise.race([
            running,
            new Promise<never>((_resolve, reject) =>
              setTimeout(() => reject(new Error("timeout")), entry.def.timeoutMs),
            ),
          ]).catch((error: unknown) => {
            if (generation !== entry.generation) return before;
            if (error instanceof Error && error.message === "timeout" && entry.def.timeoutState) {
              if (entry.def.timeoutSay) this.deps.say(entry.def.timeoutSay);
              return entry.def.timeoutState(before);
            }
            throw error;
          })
        : await running;
      if (generation !== entry.generation) return false;
      entry.state = next;
      this.persist(entry);
      this.deps.onChange?.(id, entry.state);
      const doneSay = entry.def.onDone?.(before, entry.state);
      if (doneSay) this.deps.say(doneSay);
      return true;
    } catch (error) {
      if (generation !== entry.generation) return false;
      const label = entry.def.errorLabel ?? `${id} flow failed`;
      // The old per-flow handlers each logged a distinct label via console.error.
      (this.deps.onError ?? ((_fid, err) => console.error(label, err)))(id, error);
      this.deps.say(entry.def.errorSay ?? DEFAULT_ERROR_SAY);
      return true;
    } finally {
      if (this.busyOwner?.token === token) {
        this.busyOwner = null;
        this.deps.onBusyChange?.(false);
      }
    }
  }

  /** Single-open start: puts away every other card, then sends. A failing startGuard refuses before closing anything. */
  async start<E>(id: string, event: E): Promise<boolean> {
    const entry = this.entry(id);
    if (entry.def.startGuard && !entry.def.startGuard(entry.state)) return false;
    entry.generation++;
    this.closeOthers(id);
    return this.send(id, event);
  }

  /** Resets every non-idle flow except `exceptId` to its initial state (and persists that). */
  closeOthers(exceptId: string): void {
    for (const id of this.order) {
      if (id === exceptId) continue;
      const entry = this.entries.get(id)!;
      if (entry.def.isIdle(entry.state)) continue;
      entry.generation++;
      if (this.busyOwner?.id === id) {
        this.busyOwner = null;
        this.deps.onBusyChange?.(false);
      }
      entry.state = entry.def.initial;
      this.persist(entry);
      this.deps.onChange?.(id, entry.state);
    }
  }

  /**
   * Dispatches a typed cancel/back command to the active flow.
   * Returns true when a flow took it, false when no flow is active.
   */
  cancelActive(command: "cancel" | "back"): boolean {
    const id = this.activeId(command);
    if (!id) return false;
    const entry = this.entries.get(id)!;
    const event = command === "cancel" ? entry.def.cancelEvent : entry.def.backEvent!(entry.state);
    void this.send(id, event);
    return true;
  }

  /**
   * Force-stops a flow (any flow, not just tool): bumps its generation so a late
   * result can never resurrect it, clears busy at once, resets and persists.
   */
  forceCancel(id: string): void {
    const entry = this.entry(id);
    entry.generation++;
    if (this.busyOwner?.id === id) {
      this.busyOwner = null;
      this.deps.onBusyChange?.(false);
    }
    entry.state = entry.def.initial;
    this.persist(entry);
    this.deps.onChange?.(id, entry.state);
  }

  private entry(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) throw new Error(`FlowHost: unknown flow "${id}"`);
    return entry;
  }

  private persist(entry: Entry): void {
    this.deps.storage.setItem(entry.def.storageKey, entry.def.save(entry.state));
  }
}
