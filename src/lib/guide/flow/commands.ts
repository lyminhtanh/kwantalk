import { tokenize } from "../tokenize.ts";

export type FlowCommand = "cancel" | "back" | "help";

const WORDS: Record<string, FlowCommand> = {
  huy: "cancel",
  cancel: "cancel",
  thoat: "cancel",
  stop: "cancel",
  "quay lai": "back",
  lai: "back",
  back: "back",
  truoc: "back",
  "tro giup": "help",
  giup: "help",
  help: "help",
};

/** A learner's message that is only a command, such as "hủy" or "quay lại". Longer sentences are never commands. */
export function parseCommand(text: string): FlowCommand | null {
  const key = text
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
  if (!key || tokenize(key).length > 2) return null;
  return WORDS[key] ?? null;
}
