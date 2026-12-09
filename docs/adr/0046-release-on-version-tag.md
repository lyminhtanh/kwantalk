# Release on a version tag

A `v*` tag (for example `v1.0.1`) now triggers the same pipeline as a push to `main`: the `test` job, then the GitHub Pages and Vercel production deploys, then a draft GitHub Release whose notes are generated from the merged pull requests since the previous tag (`generate_release_notes`). The release job uses the built-in `GITHUB_TOKEN` via `softprops/action-gh-release` — no new secret is added. Push-to-`main` and pull-request flows are unchanged: PRs still test and preview-deploy, `main` still deploys production without creating a release.

## Version source of truth

The tag is the release version. On a tagged run the workflow stamps `package.json` from the tag (`npm pkg set version`, stripping the leading `v`) inside the CI checkout only — nothing is committed back, so `package.json` in the repo is not auto-bumped by the release. The `test` job also rejects a `v*` tag that is not `v<semver>`.

This PR additionally bumps `package.json` from `0.1.0` to `1.0.0` to match the already-existing `v1.0.0` tag, which previously matched nothing in the repo. For future releases the maintainer may bump `package.json` in the release commit before tagging; the stamped CI copy is what any version-aware build output sees either way.

## How to cut a release

1. Merge the work to `main` and wait for the normal CI to pass.
2. Tag the merge commit: `git tag v1.0.1 && git push origin v1.0.1`.
3. The workflow tests, deploys production (Pages + Vercel), and opens a draft Release with generated notes. Review the notes, then publish the draft when ready.

A failed test job blocks the deploys and the release, so a broken tag never reaches production. Re-running a failed tagged run retries the same tag; a draft release left over from a failed run should be deleted before retrying the release job.
