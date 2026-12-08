# Apache-2.0 for the code, brand kept separate, terms that match real operation

The repository has been public with no LICENSE file and no license field in package.json: an Apache grant needs to be stated to exist, and silence about the brand would let readers assume the license also covers the KwanTalk name and logo. This ADR publishes Apache-2.0 for the code, separates the brand layer from the code and from user content, and adds user terms whose statements follow what the app actually does (a data-flow inventory verified against the code: no analytics, no KwanTalk account or fees, no KwanTalk server holding user lessons — the one exception being the Directory, which lists metadata only).

## Portable core

- The code is Apache License 2.0 (`LICENSE` at the repo root, appendix copyright `lyminhtanh`, `license` in package.json; `"private": true` stays only as an npm-publish guard). Apache-2.0 is compatible with the MIT runtime dependencies, and its Section 6 grants no trademark rights by default.
- Three layers are kept apart: code and project-written documents under Apache-2.0; brand assets (the KwanTalk name and tagline, the unicorn logo, profile icons, the brand tokens in `src/lib/brand.ts`) all-rights-reserved via `TRADEMARKS.md`, linked from the end of `LICENSE`, from `NOTICE` and from the README; and user content, which the repository license does not purport to grant (including the third-party fixture text in `e2e/fixtures/discord-paste.txt`, test-only). The unused create-next-app sample SVGs are deleted rather than licensed.
- `NOTICE` carries attribution in four parts: the Apache grant, the brand exclusion, the MIT dependencies by name and link (full texts stay in their packages), and the Inter font fetched at build time by `next/font/google`.
- Terms of use are a single page with a privacy section at anchor `#privacy` (no separate `/privacy`), written from the verified data flows: data leaves the device only to the user's own Worker/Drive/browser/feed when the user enables those features, to the Directory for search keys and reports, and to the static host as request metadata. Public-sharing duties mirror ADR 0014 exactly (rights checkbox before publish; only title/language/topic/level/display name/sentence pairs/video link shared; four report reasons; one copyright/harmful report or three distinct spam/broken reporters hides a lesson, counted by daily IP hash with no raw IP stored; owner review by a private script and Discord webhook; contact via the Directory `/about`). Nothing deeper (fees, accounts, SLAs, legal-process timelines) is promised, because none of it exists.

## Platform adapters

- GitHub recognises `LICENSE` at the root automatically; `NOTICE` is the Apache-suggested attribution surface.
- The long bilingual texts live one per language in `docs/legal/terms.vi.md` and `docs/legal/terms.en.md` (same structure, same update date line). `src/app/terms/page.tsx` reads both sources at build/render time, fails the build if their update dates differ, and passes both texts to a client view that picks by the current `uiLang` (VI default). Button labels go through `src/lib/i18n.ts` (`terms.title`, `terms.settingsDesc`, `terms.updated`); the legal prose itself is not stuffed into the UI string table.
- Links to `/terms` sit on always-visible surfaces: the About page action row and a Settings row beside the existing About row (both core under ADR 0037, so no new gated block is created). `/terms` joins `PAGES` in `public/sw.js` in the existing entry style.

## Supersession

- No operational ADR is superseded: 0001 (local-first), 0014 (directory and public lessons), 0018/0023/0036 (sync), 0025 (brand and tokens), 0027 (stable address) and 0037 (Settings gating) all stand unchanged; this ADR only publishes the license posture they imply and stops the terms from claiming anything they contradict.
- 0025's keep-the-old-package-name decision is unchanged (`package.json` name stays `pimsleur-webapp`); only the `license` field is added beside it.
