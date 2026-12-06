"use client";

import { GUIDE_EVENT } from "../guide-chat";

/** Opens the assistant and starts the matching guide flow right here, instead of sending the learner to another page. */
export function OpenSetupAssistant({ label, query = "cài cloudflare từng bước" }: { label: string; query?: string }) {
  return (
    <button
      type="button"
      className="btn"
      onClick={() => window.dispatchEvent(new CustomEvent(GUIDE_EVENT, { detail: { query } }))}
    >
      {label}
    </button>
  );
}
