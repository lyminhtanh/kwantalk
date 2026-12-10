import { BRAND_SIZE } from "@/lib/brand";

export type IconName =
  | "play" | "pause" | "prev" | "next" | "replay" | "close" | "loop" | "moon";

const FILLED: ReadonlySet<IconName> = new Set(["play", "pause"]);

const PATHS: Record<IconName, React.ReactNode> = {
  play: <path d="M8 5v14l11-7z" />,
  pause: <><path d="M7 5h3.5v14H7z" /><path d="M13.5 5H17v14h-3.5z" /></>,
  prev: <><path d="M6 5v14" /><path d="M19 5v14L9 12z" /></>,
  next: <><path d="M18 5v14" /><path d="M5 5v14l10-7z" /></>,
  replay: <><path d="M4.5 9a8 8 0 1 1-.6 5" /><path d="M4 4v5h5" /></>,
  close: <><path d="M6 6l12 12" /><path d="M18 6L6 18" /></>,
  loop: <><path d="M17 3l3 3-3 3" /><path d="M20 6H8a4 4 0 0 0-4 4" /><path d="M7 21l-3-3 3-3" /><path d="M4 18h12a4 4 0 0 0 4-4" /></>,
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z" />,
};

/** Shared icon set (ADR 0073): 24px grid, stroke 1.8 round caps/joins,
 *  fill none except play/pause; colour inherits `currentColor`. */
export function Icon({ name, size = 24 }: { name: IconName; size?: 16 | 20 | 24 }) {
  const px = size === 16 ? BRAND_SIZE.iconSm : size === 20 ? BRAND_SIZE.iconMd : BRAND_SIZE.iconLg;
  const filled = FILLED.has(name);
  return (
    <svg aria-hidden="true" focusable="false" width={px} height={px} viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"} stroke={filled ? "none" : "currentColor"}
      strokeWidth={filled ? undefined : 1.8} strokeLinecap="round" strokeLinejoin="round"
      style={{ display: "block", flex: "none" }}>
      {PATHS[name]}
    </svg>
  );
}
