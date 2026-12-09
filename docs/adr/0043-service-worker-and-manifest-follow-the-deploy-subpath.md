# 0043. Service worker and manifest follow the deploy subpath

Status: Accepted (2026-12-09)

## Context

KwanTalk deploys twice from one repo: Vercel at the root, and a GitHub Pages static export
(`PAGES_STATIC=1`) under `/kwantalk` (`next.config.ts`). The PWA layer was written for the root
only: the service worker hardcoded `/`, `/import`, `/_next/static/` and `/offline.html`,
`providers.tsx` registered `/sw.js` at the root, and `manifest.webmanifest` carried root
`id`/`start_url`/`scope`/icons. On Pages the worker could not register at the right scope, so the
offline shell never populated and PWA install was broken there. Separately the shell cache name
(`kwantalk-shell-v1`) never changed between deploys, so `activate` had nothing new to clean up.

## Decision

- The service worker derives its base path from its own registration scope
  (`self.registration.scope`) and builds every path from it. The same file therefore serves the
  root scope on Vercel and `/kwantalk/` on Pages, with no build-time path substitution. The
  asset-reference regex, the prune prefix and the cache-first static/icons checks all use the
  derived prefix. Offline lookup also tries the trailing-slash twin of the requested path,
  because the Pages export uses `trailingSlash` while the Vercel build serves bare routes.
- `scripts/build-pwa.mjs` (run from `prebuild`, checked by `test:worker`) stamps the worker's
  cache name with the build version (`PWA_BUILD_VERSION`, else `GITHUB_SHA`, else short git
  HEAD), so a new deploy's `activate` deletes the previous deploy's cache. It also renders the
  manifest for the current build: `id`/`start_url`/`scope`, icon `src`s and shortcut URLs are
  prefixed with `PAGES_BASE_PATH` on Pages builds and left at the root on Vercel. The committed
  manifest stays the root rendering; the script recovers it from a tree a Pages build stamped.
- `providers.tsx` registers the worker at `${NEXT_PUBLIC_APP_BASE_PATH}/sw.js`, where
  `next.config.ts` exposes the base path this build was made with.
- The offline strategy is unchanged: network-first navigations, cache-first static assets and
  icons, shell refresh on open, and pruning of assets the previous shell referenced while
  runtime-cached lazy chunks survive (ADR 0040).

## Consequences

PWA install and offline reload now work on both deploys from one codebase. The cost is a build
step that rewrites two committed `public/` files; `--check` in `test:worker` guards drift, and
the version stamp is normalised away there because the git sha changes with every commit. A
Pages build leaves `/kwantalk`-prefixed files in the working tree; the next root build's
`prebuild` re-renders them, and the script strips the known subpath before rendering so prefixes
never stack.
