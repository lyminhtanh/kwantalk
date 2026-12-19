// Host ports for optional feature packages (PO-C2, ADR 0040). A package
// imports only these interfaces (types) plus the speech contract in
// `src/lib/speech/engine.ts`; the host implements them and never imports
// package code beyond the dynamic loader in the registry. The port surface
// follows the real seams of the pilot package: engine registration, the
// cloud config the core owns, the voice clip store, synced clips and the
// notice mechanism. No palette/chip/panel slots: KwanTalk has no host slot
// for them (unlike the Kwanmind sample this shape is mirrored from).

import type { CloudConfig } from "../speech/cloud";
import type { SpeechEngine } from "../speech/engine";

export interface FeaturePorts {
  speech: {
    /** Register an engine ahead of the browser engine in the fallback chain. */
    registerEngine(engine: SpeechEngine): void;
    /** Remove a previously registered engine by id (dispose path). */
    unregisterEngine(engineId: string): void;
  };
  config: {
    /** The saved cloud config. The core owns the storage key; the package
     * never reads localStorage itself. */
    get(): CloudConfig;
    /** Whether the saved Worker last reported the "tts" feature. Unknown
     * health keeps the old config-only behavior (ADR 0037). */
    voiceOffered(): boolean;
    /** Normalized Worker origin for the saved config, or "" when invalid. */
    workerOrigin(): string;
  };
  clipStore: {
    /** Storage key for one speaker+language+sentence pair (voice-cache format). */
    clipKey(speaker: string, text: string, lang: string): string;
    /** Stored clip for the sentence: chosen speaker first, then the others. */
    find(text: string, speakers: string[], lang: string): Promise<Blob | undefined>;
    put(key: string, blob: Blob): Promise<void>;
    has(key: string): Promise<boolean>;
    hasStorage(): boolean;
    hasAny(): Promise<boolean>;
    storedSpeakers(): Promise<string[]>;
  };
  syncedClip: {
    /** Clip synced from another device, or undefined when unavailable. */
    fetchClip(key: string): Promise<Blob | undefined>;
  };
  /** Ask the host to show a notice by i18n key; the host translates/renders. */
  notify(messageKey: string): void;
}

export interface FeatureHandle {
  /** Cancel any in-flight speech and unregister the package's engine.
   * Stored config and clips are untouched. */
  dispose(): void;
  /** Fetch and store missing sentence clips (cloud-voice: English; edge-voice: every language). */
  prefetchSentences?: (
    sentences: string[],
    lang: string,
    speakerId: string | undefined,
    onProgress: (done: number, total: number) => void,
    signal?: AbortSignal,
  ) => Promise<import("../speech/engine").PrefetchResult>;
}

export interface FeatureModule {
  create(ports: FeaturePorts): FeatureHandle;
}

// --- Pomodoro package ports (ADR 0042, PO-O3) ----------------------------
// Narrow host ports for the second package. The package imports only these
// types; the host (Settings) implements them over its own clock,
// storage key and lesson store. No DOM, network or direct store access.

export interface PomodoroSelection {
  id: string;
  text: string;
}

export type PomodoroWriteDoneResult = { ok: true } | { ok: false; reason: "missing" };

export interface PomodoroPorts {
  lesson: {
    /** Lesson open at call time (snapshot), or null when none is open. */
    selection(): PomodoroSelection | null;
    /** Explicit mark-done through the host commit path (PO-O6). */
    writeDone(lessonId: string, done: boolean): PomodoroWriteDoneResult;
  };
  clock: {
    now(): number;
    every(ms: number, cb: () => void): () => void;
  };
  storage: {
    get(): unknown;
    set(value: unknown): void;
  };
  notify(message: { vi: string; en: string }): void;
}

export interface PomodoroModule {
  /** React panel component receiving host ports + UI language. */
  Panel: unknown;
  create(ports: PomodoroPorts): PomodoroHandle;
}

export interface PomodoroHandle {
  dispose(): void;
}
