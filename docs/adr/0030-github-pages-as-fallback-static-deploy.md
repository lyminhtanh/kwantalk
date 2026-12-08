# GitHub Pages is a fallback static deploy beside Vercel

Vercel's free daily deployment quota can block the production `deploy` job even when every check passes, so the repository gains a second production path: a `pages` job in the pimsleur-webapp workflow that publishes the app to GitHub Pages on every push to `main`. Vercel stays the primary deploy — the `test` and `deploy` jobs keep their current behaviour — and Pages only runs when `test` is green, so a broken change reaches neither address.

## How the static build is switched on

- `next.config.ts` is unchanged by default (`output: "standalone"`, no `basePath`), which is what Vercel builds. Only with `PAGES_STATIC=1` does it become a static export: `output: "export"`, `basePath: "/home-lab"` (the repository name, because Pages serves a project site under `/<repo>/`), `trailingSlash: true`, and image optimisation off. Cache Components and partial prefetching stay on for the Vercel build and are off only in the static build, because `output: "export"` does not yet support them. The app has no route handlers, server actions or `next/image` use, and its data lives in browser localStorage, so the exported tree is the whole app.
- The `pages` job checks out, installs with `npm ci`, builds with `PAGES_STATIC=1 npm run build`, then `actions/configure-pages`, `actions/upload-pages-artifact` (the `out/` directory) and `actions/deploy-pages`, under the `github-pages` environment. It never runs for pull requests.

## Consequences

- `https://lyminhtanh.github.io/home-lab/` is a different origin from the Vercel address, so its localStorage is a separate store: lessons saved on Vercel do not appear on Pages and vice versa. Pages is a fallback for reaching the app, not a mirror of the learner's data, and learners are not invited to install the PWA from the Pages address.
- A few hand-written absolute paths (`/sw.js`, `/manifest.webmanifest`, `/icon.svg`, `/icons/...`, `/setup/...`) do not take the `/home-lab` prefix, so the service worker and those links do not resolve under Pages. Nothing breaks the static build (Next `Link` navigation and assets do carry the basePath), and the service-worker registration failure is already swallowed, but offline support effectively belongs to the Vercel address until those paths are prefix-aware.
- Remaining work, not done here: adding the Pages origin to Worker `ALLOWED_ORIGINS` (CORS) so cloud voice/sync/feed calls succeed from the Pages address. Until then those paths work only from the Vercel origin.
- If the free Vercel quota stops blocking deploys, the `pages` job can be removed without touching app code: the fallback is entirely the `PAGES_STATIC` flag plus the one workflow job.
