# KwanTalk lives in its own repository

The app used to live as the `pimsleur-webapp/` subtree of the private `home-lab` monorepo, which also carries unrelated projects and internal runbooks that must never become public. The subtree is now the root of `lyminhtanh/kwantalk`, split out with its history intact. Before the first push, the one internal tailnet address in the subtree (README and compose port binding) was replaced with the `$TS_IP` placeholder in history, so the new history can be public once a rescan is clean. `home-lab` itself is untouched: it stays private, its history is not rewritten, and other sessions keep working there on the other projects.

## How the Pages build is switched on

- ADR 0030 stands, with the address changed: the fallback site is now `https://lyminhtanh.github.io/kwantalk/`.
- `next.config.ts` still defaults to the standalone build Vercel uses. Only with `PAGES_STATIC=1` does it become a static export, and its `basePath` now reads the `PAGES_BASE_PATH` environment variable, defaulting to `/kwantalk` (the repository name, because Pages serves a project site under `/<repo>/`). The workflow sets both variables explicitly.
- The known limitations from ADR 0030 carry over: the Pages origin has a separate localStorage store from Vercel, and the hand-written absolute paths (`/sw.js`, `/manifest.webmanifest`, `/icon.svg`, `/icons/...`, `/setup/...`) still do not take the `/kwantalk` prefix.

## Consequences

- GitHub secrets are per-repository: `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` must be added again under Settings → Secrets and variables → Actions in `kwantalk`. Until they are, the `deploy` job fails while `test` and `pages` can still pass; that failure is a missing-secret signal, not a code failure.
- From now on, changes to the app land in `kwantalk`. The `pimsleur-webapp/` subtree in `home-lab` is frozen and should not gain new app work.
- The feed setup script still tells the operator to restart JP Tutor v3 from a `home-lab` checkout. That is an instruction about the separate JP Tutor project, which stays in `home-lab`; it is not a link to this repository and does not change with this move.
