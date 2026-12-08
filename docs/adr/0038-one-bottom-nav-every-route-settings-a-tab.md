# One bottom nav on every route, Settings as its last tab

The bottom tab bar is one component (`AppChrome`) rendered on every route, but until now the Library route swapped it for a visually different bar through the `.tabbar-lib` override: text-only tabs, no icons, no active pill, a full-bleed blurred frame, while every other route used the generic `.tabbar`. Settings was reachable only from an icon-only gear in the topbar. This ADR makes the nav a single visual and structural object on every route, with exactly one entry to Settings.

## Portable core

- One nav, one shape: every route renders `class="tabbar"` with the generic tab styling — icons visible, the active tab carrying the chip background at weight 600, the existing generic sizes after the ADR 0035 revert. No route gets a different bar, and no new size or font token is introduced for this.
- Tab order is Học (`/`) → Lịch ôn (`/schedule`, only when the schedule preference is on) → Thư viện (`/my-lessons`) → Cài đặt (`/settings`, icon ⚙). The Settings glyph is the old topbar gear, kept as the tab icon so the habit survives with a text label attached.
- The topbar gear is removed on every route: Settings has the single entry point of its bottom-nav tab. Links to `/settings` elsewhere (for example the About page button, or the Drive cloud icon's error state) are unchanged.
- Active-tab matching is one rule for every tab: exact comparison against a single normalized route. The normalization drops trailing slashes (except the root, which is Home) and strips the Pages basePath segment when present. The same normalized value drives the Library shell class and the rule that hides the topbar "Thêm bài" button on Import. A route that is not a tab (Import, About) marks no tab current and keeps the same bar.
- The mini-player and guide offsets are unchanged: they were sized against the generic bar's height, which is now the only bar. They are a measured gate at 390px (schedule on and off, light and dark, Home/Library/Settings), not a licence to shrink tab text or tabs if they ever collide.

## Platform adapters

- In this stack the whole decision lands in `AppChrome` (`src/app/app-chrome.tsx`): one `normalizeRoutePath` feeds the shell class, the Import add-button rule and every tab's `aria-current`; the tab list gains the Settings entry using the existing `settings.title` i18n key (no new key, `src/lib/i18n.ts` untouched), and the gear link leaves the topbar. The Google Drive cloud icon from ADR 0036 stays in the topbar beside "Thêm bài" — this change removes only the gear.
- The two builds differ only in deployment prefix: the Vercel build has no basePath; the Pages static export adds basePath `/kwantalk` and trailing slashes (`next.config.ts`). Next.js `usePathname()` already strips the basePath (verified in `next/dist/client/components/app-router.js` of next 16.5.0: `removeBasePath(url.pathname)`), but it retains the trailing slash, which is what actually broke exact matching on Pages. The segment strip in `normalizeRoutePath` is therefore an idempotent no-op on real Pages URLs and stays correct for any pathname that still carries the prefix; acceptance is the eight-case route table (four Vercel routes, the same four under `/kwantalk/`) run on both builds.
- The Library content shell is deliberately not part of this unification: `.shell-library` and its `--lib-*` content tokens (including hiding the topbar add button inside the Library) stay as the Library content adapter. Only the nav override goes: the whole `.tabbar-lib` block and its dark variant (including their private `--lib-*` hex values) are deleted from `src/app/globals.css`.

## Supersession

- ADR 0035 is superseded only in its `.tabbar-lib` sentence ("`.tabbar-lib` returns to text-only tabs at 12px with no icon or chip background") and in the settings-gear part of its round-two-chrome sentence: the override it restored is deleted, and the topbar gear it restored is replaced by the Settings tab. ADR 0035's revert itself — the pre-elder look and feel, the generic sizes, the removed size tokens — stands unchanged, as do ADR 0029/0032/0033/0034 as history.
- No other ADR is superseded. ADR 0030/0031 (Pages fallback, this repository), ADR 0036 (Drive sync triggers and its topbar cloud icon), and the brand-token rules of ADR 0025 change no sentence.

## Consequences

- Library loses its distinct bar: the tab area gains the generic bar's height and pill, and waypoint collisions are re-measured rather than assumed (PO-4 gate). The Library content layout is untouched.
- Losing the topbar gear removes a familiar corner target; the mitigation is the retained ⚙ glyph plus a written "Cài đặt"/"Settings" label in the bar every screen already shows.
- 4 tabs fit 390px (4 × 76px minimum = 304px plus bar padding); below that width labels may crowd — an accepted, recorded limit of this round, not a reason to add responsive tab behaviour now.
