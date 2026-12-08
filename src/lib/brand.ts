// KwanTalk brand tokens (ADR 0025): the single source for name, tagline and palette.
// scripts/sync-brand.mjs renders these into brand-tokens.css; components must not hardcode the hexes.

export const BRAND_NAME = "KwanTalk";

/** Default-language tagline, used in page metadata. The about page carries both languages. */
export const BRAND_TAGLINE_VI = "Nghe và nói, nhẹ như mây.";

export const BRAND_MINT = "#8FE3CF";
export const BRAND_BLUSH = "#FFB3C7";
export const BRAND_LAVENDER = "#C4B5FD";
export const BRAND_HORN = "#FFD98A";

export type BrandPalette = {
  /** Page canvas. */
  bg: string;
  /** Raised surfaces on the canvas. */
  surface: string;
  /** Soft secondary fills: chips, tracks, badge backgrounds that also read as badges. */
  chip: string;
  ink: string;
  muted: string;
  line: string;
  /** Deep mint: the primary accent in this theme. */
  primary: string;
  onPrimary: string;
  highlightBg: string;
  highlightInk: string;
  badgeBg: string;
  danger: string;
  shadow: string;
};

export const BRAND_PALETTES: Record<"light" | "dark" | "contrast", BrandPalette> = {
  light: {
    bg: "#F6F6F5",
    surface: "#FFFFFF",
    chip: "#EFEFED",
    ink: "#0B0B0B",
    muted: "rgba(11, 11, 11, 0.62)",
    line: "rgba(11, 11, 11, 0.08)",
    primary: "#1C9C85",
    onPrimary: "#FFFFFF",
    highlightBg: "#DCF5EE",
    highlightInk: "#0B0B0B",
    badgeBg: "#ECECE9",
    danger: "#B0402F",
    shadow: "0 8px 30px rgb(11 11 11 / 0.12)",
  },
  dark: {
    bg: "#111312",
    surface: "#191C1B",
    chip: "#222624",
    ink: "#F4F5F4",
    muted: "rgba(244, 245, 244, 0.68)",
    line: "rgba(244, 245, 244, 0.12)",
    primary: "#6EE7CF",
    onPrimary: "#06231C",
    highlightBg: "#173B33",
    highlightInk: "#F4F5F4",
    badgeBg: "#222624",
    danger: "#EF7D6B",
    shadow: "0 8px 30px rgb(0 0 0 / 0.5)",
  },
  contrast: {
    bg: "#FFFFFF",
    surface: "#FFFFFF",
    chip: "#F3F4F6",
    ink: "#000000",
    muted: "#222222",
    line: "#000000",
    primary: "#0F766E",
    onPrimary: "#FFFFFF",
    highlightBg: "#E6F4F1",
    highlightInk: "#000000",
    badgeBg: "#F3F4F6",
    danger: "#B00020",
    shadow: "0 8px 30px rgb(0 0 0 / 0.18)",
  },
};

export const BRAND_RADII = {
  card: "18px",
  banner: "20px",
  pill: "999px",
  badge: "12px",
} as const;

/** Theme-invariant sizes (ADR 0033, extended by ADR 0034): one role scale for Home, Library and shared chrome. */
export const BRAND_SIZES = {
  pageTitle: "32px",
  sectionTitle: "22px",
  cardTitle: "20px",
  textActionPrimary: "18px",
  textAction: "17px",
  textEssential: "16px",
  touchMin: "48px",
  touchPrimary: "56px",
  progressCard: "8px",
  miniProgress: "6px",
} as const;
