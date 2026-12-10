# ADR 0102: Upload Vercel deployment as a single archive

## Status
Accepted

## Context
The `deploy` job in `.github/workflows/kwantalk.yml` runs
`vercel deploy --prebuilt`, which uploads the prebuilt output file-by-file.
With a large prebuilt tree this exceeds Vercel's free-plan upload request
quota and the deployment fails:

```
Too many requests - try again in 24 hours (more than 5000, code: api-upload-free)
```

The quota counts upload requests, not bytes, so many small files exhaust it
even when the total size is modest.

## Compatibility check
`npx -y vercel@latest deploy --help` was inspected on this branch:

- `--archive <FORMAT>` — "Compress the deployment code into an archive
  before uploading it"
- `--prebuilt` — "Use in combination with `vc build`. Deploy prebuilt outputs"

The help lists both flags with no stated mutual exclusion, and `--prebuilt`
is documented as a deploy-time mode over artifacts produced by `vc build`.
Nothing in the CLI output indicates `--archive` requires source upload or
conflicts with `--prebuilt`, so both flags are kept together:
`vercel deploy --prebuilt --archive=tgz`.

Note: parallel sessions may be working on this repo and ADR numbering may
collide; if another ADR 0102 lands first, renumber this file to the next
free number on rebase.

## Decision
Add `--archive=tgz` to the Deploy step in `.github/workflows/kwantalk.yml`:

```yaml
url=$(vercel deploy --prebuilt --archive=tgz ${{ env.PROD == 'true' && '--prod' || '' }} --token="$VERCEL_TOKEN")
```

The deployment files are compressed into one `.tgz` archive and uploaded as
a single request, collapsing thousands of per-file upload requests into one.

## Consequences / risks
- Upload request count drops from one-per-file to one-per-deployment, so the
  `api-upload-free` quota is no longer consumed by normal deploys.
- Upload time shifts slightly: the CLI archives (and server extracts) the
  tree instead of streaming files. Expected impact is neutral-to-positive
  for many small files.
- If a future CLI version rejects `--archive` together with `--prebuilt`,
  the fallback is to drop `--prebuilt` and let `vercel deploy --archive=tgz`
  upload sources for a remote build, accepting a slower remote build in
  exchange for the single-archive upload. Verify on the next deploy run
  that this combination is accepted; revert this change if the combination
  errors.
