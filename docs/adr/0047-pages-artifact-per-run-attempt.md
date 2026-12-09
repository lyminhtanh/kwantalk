# Pages artifact name is unique per run attempt

On a re-run of a failed workflow run, `actions/upload-pages-artifact` uploads a second artifact named `github-pages` while the first attempt's artifact is still retained (1 day). `actions/deploy-pages` then fails with "Multiple artifacts named \"github-pages\" were unexpectedly found for this workflow run" even though the current attempt uploaded successfully — artifacts are run-scoped across attempts, not attempt-scoped. This broke run 48349483125 attempt 2 on `main` (attempt 1's `pages` job had already uploaded).

The `pages` job now names its artifact `github-pages-${{ github.run_attempt }}` in both `upload-pages-artifact` (`name`) and `deploy-pages` (`artifact_name`), so a re-run deploys only its own attempt's artifact. First attempts are unchanged (`github-pages-1`); no other job or trigger changes.
