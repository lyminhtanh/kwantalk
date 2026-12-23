// KwanTalk brand tokens (ADR 0025): the single source for name, tagline and palette.
// scripts/sync-brand.mjs renders these into brand-tokens.css; components must not hardcode the hexes.

export const BRAND_NAME = "KwanTalk";

/** Default-language tagline, used in page metadata. The about page carries both languages. */
export const BRAND_TAGLINE_VI = "Nghe và nói, nhẹ như mây.";

export const BRAND_MINT = "#8FE3CF";
export const BRAND_BLUSH = "#FFB3C7";
export const BRAND_LAVENDER = "#C4B5FD";
export const BRAND_HORN = "#FFD98A";

// Quiet Editorial Utility design tokens (ADR 0185): dual-polarity surfaces
// applied through one uniform theme toggle, identical across the whole app.
export const QE_BG_CANVAS = "#FBFBF9";
export const QE_BG_SURFACE_SUBTLE = "#F3F2EE";
export const QE_BG_SURFACE_CARD = "#FFFFFF";
export const QE_TEXT_PRIMARY = "#141414";
export const QE_TEXT_SECONDARY = "#666560";
export const QE_TEXT_TERTIARY = "#9A9994";
export const QE_TEXT_INVERSE = "#FFFFFF";
export const QE_ACCENT_SOLID = "#111111";
export const QE_ACCENT_AVATAR = "#DF3B26";
export const QE_ACCENT_SUCCESS = "#49B675";
export const QE_HIGHLIGHT_SENTENCE = "rgba(52, 138, 69, 0.42)";
export const QE_HIGHLIGHT_WORD = "#54C955";
export const QE_ACCENT_INFO = "#4E7BE8";
export const QE_BORDER_SUBTLE = "rgba(0, 0, 0, 0.06)";
export const QE_BORDER_ACTIVE = "#111111";
export const QE_DIVIDER_FOCUS = "rgba(255, 255, 255, 0.14)";
export const QE_SIZE_PAGE_TITLE = "28px";
export const QE_SIZE_SECTION = "20px";
export const QE_SIZE_ROW_TITLE = "16px";
export const QE_SIZE_META = "13px";
export const QE_LEADING_FOCUS = "1.55";
export const QE_TRACKING_TIGHT = "-0.02em";
export const QE_SPACE_SCREEN_X = "16px";
export const QE_SPACE_SECTION_GAP = "24px";
export const QE_SPACE_CARD_GAP = "12px";
export const QE_SPACE_ROW_Y = "12px";
export const QE_RADIUS_COVER = "8px";
export const QE_RADIUS_TILE = "14px";
export const QE_RADIUS_CARD = "18px";
export const QE_RADIUS_SHEET = "28px";
export const QE_RADIUS_PILL = "9999px";
export const QE_SHADOW_FLOATING = "0 8px 24px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.04)";
export const QE_SHADOW_MENU = "0 12px 32px rgba(0, 0, 0, 0.12)";
export const QE_ORB_SKY = "radial-gradient(circle at 30% 30%, #B8DCFA, #5380B5)";
export const QE_ORB_BLUSH = "radial-gradient(circle at 30% 30%, #F4C4C4, #B87B7B)";
export const QE_ORB_SAGE = "radial-gradient(circle at 30% 30%, #B6E3C6, #4C8C68)";
export const QE_ORB_SUNSET = "radial-gradient(circle at 30% 30%, #F6C1A0, #8A5D4F)";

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
  /** Stronger border for inputs/selects/buttons; meets 3:1 against the theme background (WCAG 1.4.11). */
  lineStrong: string;
  /** Deep mint: the primary accent in this theme. */
  primary: string;
  /** Primary colour darkened/lightened for text on the theme background; meets 4.5:1 (WCAG 1.4.3). */
  primaryInk: string;
  /** Focus indicator colour, semantically separate from the primary accent. */
  focusRing: string;
  onPrimary: string;
  highlightBg: string;
  highlightInk: string;
  badgeBg: string;
  danger: string;
  /** Text on a filled danger button; meets 4.5:1 against `danger` (WCAG 1.4.3). */
  onDanger: string;
  /** Hard sentence star; icon/status colour, at least 3:1 against the theme background. */
  warning: string;
  shadow: string;
};

export const BRAND_PALETTES: Record<"light" | "dark" | "contrast", BrandPalette> = {
  light: {
    bg: "#F6F6F5",
    surface: "#FFFFFF",
    chip: "#EFEFED",
    ink: "#0B0B0B",
    muted: "rgba(11, 11, 11, 0.74)",
    line: "rgba(11, 11, 11, 0.08)",
    lineStrong: "#767676",
    primary: "#0F766E",
    primaryInk: "#0F766E",
    focusRing: "#0F766E",
    onPrimary: "#FFFFFF",
    highlightBg: "#DCF5EE",
    highlightInk: "#0B0B0B",
    badgeBg: "#ECECE9",
    danger: "#B0402F",
    onDanger: "#FFFFFF",
    warning: "#8A5E0B",
    shadow: "0 8px 30px rgb(11 11 11 / 0.12)",
  },
  dark: {
    bg: "#111312",
    surface: "#191C1B",
    chip: "#222624",
    ink: "#F4F5F4",
    muted: "rgba(244, 245, 244, 0.76)",
    line: "rgba(244, 245, 244, 0.12)",
    lineStrong: "#8E9793",
    primary: "#6EE7CF",
    primaryInk: "#6EE7CF",
    focusRing: "#6EE7CF",
    onPrimary: "#06231C",
    highlightBg: "#173B33",
    highlightInk: "#F4F5F4",
    badgeBg: "#222624",
    danger: "#EF7D6B",
    onDanger: "#111312",
    warning: "#F2C14E",
    shadow: "0 8px 30px rgb(0 0 0 / 0.5)",
  },
  contrast: {
    bg: "#FFFFFF",
    surface: "#FFFFFF",
    chip: "#F3F4F6",
    ink: "#000000",
    muted: "#222222",
    line: "#000000",
    lineStrong: "#404040",
    primary: "#0F766E",
    primaryInk: "#0F766E",
    focusRing: "#0F766E",
    onPrimary: "#FFFFFF",
    highlightBg: "#E6F4F1",
    highlightInk: "#000000",
    badgeBg: "#F3F4F6",
    danger: "#B00020",
    onDanger: "#FFFFFF",
    warning: "#7A4D00",
    shadow: "0 8px 30px rgb(0 0 0 / 0.18)",
  },
};

export const BRAND_RADII = {
  card: "18px",
  banner: "20px",
  pill: "999px",
  badge: "12px",
} as const;

export const BRAND_SPACE = {
  1: "4px",
  2: "8px",
  3: "12px",
  6: "24px",
  8: "32px",
  14: "56px",
} as const;

export const BRAND_SIZE = {
  hairline: "1px",
  touchPrimary: "52px",
  touchMin: "48px",
  fab: "72px",
  // ADR 0120: bottom-nav box — tab row (touchMin 48px) + 8px top pad +
  // navBottomMin bottom pad; FAB and shell clearance derive from these.
  navHeight: "72px",
  navBottomMin: "16px",
  navFabGap: "16px",
  switchThumb: "28px",
  switchTrackWidth: "56px",
  iconSm: "16px",
  iconMd: "20px",
  iconLg: "24px",
  // ADR 0152: assistant sheet is narrower/shorter on desktop, still near-full-height.
  assistantPanelWidth: "560px",
  // Desktop audit A 2026-12-15 (VĐ-3/VĐ-4): width of the centred content
  // column (.shell) the assistant pill and panel anchor to on wide screens.
  contentColumn: "720px",
  // R5: player stage content column widens past 720px on wide screens
  // (readable lines kept: text blocks cap below this in globals.css).
  playerStageColumn: "960px",
  sentenceImageMaxWidth: "560px",
  sentenceImageMaxHeight: "320px",
  sentenceImageAspectRatio: "16 / 9",
  sentenceCardImage: "96px",
  contentWide: "1180px",
  // Settings r5: closed assistant pill minimum width on wide screens; the
  // outside-column anchor offset derives from it (globals.css ≥720px block).
  assistantPillWidth: "120px",
  voiceSelectWidth: "260px",
  assistantPanelHeight: "640px",
} as const;

export const BRAND_FONT = {
  body: "16px",
  caption: "14px",
  meta: "12px",
  input: "16px",
  countdown: "40px",
  // ADR 0152: assistant chips/labels/body text at the app regular-text size.
  assistant: "17px",
  // ADR 0129: break long unspaced words inside learning text instead of overflowing.
  wrapLong: "anywhere",
} as const;
