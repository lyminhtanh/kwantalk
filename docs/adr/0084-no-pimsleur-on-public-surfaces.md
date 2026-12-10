# 0084 — No Pimsleur name on public surfaces

Context: the owner asked that the public-facing surface of the project not mention "Pimsleur" (the app is KwanTalk; README and the GitHub repo description were already cleaned outside this PR). A repo-wide case-insensitive scan on `origin/main` (`db6ea7c`) found the remaining mentions in four buckets, and they do not all have the same answer.

## Decision

1. **Renamed (public/visible identifiers):**
   - `GLOSSARY.md` title `# Pimsleur Webapp` → `# KwanTalk`.
   - `package.json` name `pimsleur-webapp` → `kwantalk`, with the matching root `name` fields in `package-lock.json` updated to the same value (verified by a clean `npm ci`, lint, typecheck, and unit tests).
   - `compose.yaml` local image tag `pimsleur-webapp:local` → `kwantalk:local`.
   - `scripts/vercel-setup.sh` operator-facing strings and the Vercel project it links/creates: `pimsleur-webapp` → `kwantalk`, token name `pimsleur-ci` → `kwantalk-ci` (the Vercel project was already renamed to `kwantalk` per ADR 0027; this script was stale).
2. **Kept deliberately — storage keys:** `pimsleur.custom-lessons.v1` in `src/lib/lessons.ts:80` and the e2e specs that seed/read it (`e2e/drive-sync.spec.ts`, `guide-community.spec.ts`, `home-onboarding.spec.ts`, `lich-on.spec.ts`, `my-lessons.spec.ts`, `player-mini.spec.ts`). Renaming a persisted localStorage key strands existing learners' lessons; the key is internal, never shown in the UI. A future rename needs a read-old/write-new migration, which is out of scope here.
3. **Kept deliberately — legacy origin compatibility:** `https://pimsleur-webapp.vercel.app` in `cloud-voice/worker/index.js:12` (`LEGACY_ORIGIN`, mirrored in the generated `public/setup/cloud-voice-worker.js` and covered by `cloud-voice/worker/index.test.mjs`), `src/lib/drive/auth.ts:105` (Drive origin allow-list, covered by `src/lib/drive/drive.test.mjs`), and `feed/worker/wrangler.toml:11` (`ALLOWED_ORIGINS`). ADR 0027 kept accepting the pre-rename address while installed apps and deployed Workers migrate; removing it now would break those installs. The string is a hostname the code accepts, not a brand shown to learners.
4. **Kept deliberately — historical record:** mentions inside existing `docs/adr/*.md` (0021, 0027, 0030, 0031, 0035, 0039, 0042) and `docs/research/pimsleur-logic-and-timeline-data.md` (which studies the Pimsleur method itself) are left untouched. They record why decisions were made at the time; rewriting them would falsify the history. This ADR is the forward-looking statement: new public surfaces use KwanTalk only.

## Out of scope

Migrating the `pimsleur.custom-lessons.v1` storage key (needs a data migration); retiring the legacy Vercel origin (needs evidence that no installed app or deployed Worker still depends on it); renaming the research file, whose subject is the Pimsleur method.
