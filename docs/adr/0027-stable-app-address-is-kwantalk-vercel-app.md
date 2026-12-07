# The stable app address is kwantalk.vercel.app

ADR 0025 renamed the app to KwanTalk everywhere a learner looks, but kept the deployment address `pimsleur-webapp.vercel.app` as an internal boundary: changing it would strand installed apps and already-deployed Workers. The app has since matured under its real name, so the stable address now follows the brand: the Vercel project is renamed to `kwantalk`, making `https://kwantalk.vercel.app` the production address, and that is the default origin new setups write into a learner's Worker.

The old address is not switched off in code. The Worker template always accepts both stable origins (the new default plus the legacy one) on top of whatever `ALLOWED_ORIGINS` adds, the feed Worker's template lists both, and the Drive sign-in origin check allows both hostnames. Installed apps keep working from either address while learners move over; a learner whose Worker predates the rename redeploys it by re-running setup, which is also how their `ALLOWED_ORIGINS` picks up the new address. Data keys (`kwankii.*` in localStorage), the package name and the repository stay as they are — they are invisible to learners and changing them would cost data for no visible gain.

## Consequences

- New links, the feed's home page and setup defaults point at kwantalk.vercel.app; the guide and README links follow the code.
- The Vercel rename itself is a dashboard step by the owner (project name change; deploy secrets use the project ID, which a rename does not change), and Google Drive needs the new origin added to the OAuth client's authorized JavaScript origins. Until those two steps happen, the old address keeps serving the new code unchanged.
- Removing the legacy origin from the always-allowed list is a later cleanup once no installed app or Worker still uses it.
