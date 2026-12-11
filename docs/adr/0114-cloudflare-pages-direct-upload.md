# ADR 0114 — Cloudflare Pages via Direct Upload from GitHub Actions

Status: Accepted (pending user setup of Cloudflare project + secrets before merge)

## Context

KwanTalk already deploys in parallel to GitHub Pages (`pages`, base path `/kwantalk`)
and Vercel (`deploy`). We want a third production target on Cloudflare Pages served
from the domain root, without disturbing the existing jobs.

## Decision

- Add a new `cloudflare-pages` job in `.github/workflows/kwantalk.yml`, beside the
  existing `pages` job. GitHub Pages and Vercel jobs are unchanged; all three deploys
  run in parallel on push to `main` or a `v*` tag.
- Use **Direct Upload**, not Cloudflare's Git integration: the GitHub Actions job builds
  the static export itself (`PAGES_STATIC=1 PAGES_BASE_PATH= npm run build`) and deploys
  with `cloudflare/wrangler-action@v4` running
  `pages deploy out --project-name=kwantalk --branch=main`.
  Direct Upload keeps the build (Node 22, npm cache, tag version stamping, test gate
  via `needs: test`) in the same pipeline as the other deploys, instead of a second
  build system inside Cloudflare. Git integration would duplicate that setup and drift.
- Build with an **empty base path** (`PAGES_BASE_PATH=`): Cloudflare Pages serves from
  the root of `kwantalk.pages.dev` (or its custom domain), unlike GitHub Pages which
  serves under `/kwantalk`. The GitHub Pages artifact (built with `/kwantalk`) must not
  be reused for Cloudflare.
- Same gates/permissions shape as `pages`: `needs: test`, runs only on push to `main`
  or a tag, `contents: read` + `deployments: write`, checkout/setup-node 22/npm cache,
  and tag version stamping identical to the `pages` job.

## Secrets and project the user must create BEFORE merge

The job fails until these exist:

1. Create a Cloudflare Pages project named `kwantalk` (Direct Upload; do not connect a
   Git provider) with production branch `main`.
2. Create a Cloudflare API token with **Cloudflare Pages Edit** permission for the account.
3. Add GitHub repo secrets:
   - `CLOUDFLARE_API_TOKEN` — the Pages Edit token above.
   - `CLOUDFLARE_ACCOUNT_ID` — the Cloudflare account ID.

## Consequences / deferred

- Until secrets/project exist, the `cloudflare-pages` job will fail on `main` pushes.
  Do not merge until setup is complete (orchestrator merges after user confirms).
- Preview deployments for pull requests are deferred: this job only deploys production
  (`--branch=main`) on push/tag. PR preview via `pages deploy --branch=<pr>` is a
  follow-up if wanted.
- If Cloudflare becomes the primary host later, GitHub Pages/Vercel can be retired by
  follow-up ADRs; this ADR only adds the third target in parallel.
