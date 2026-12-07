# KwanTalk Directory

A Cloudflare Worker with a D1 database that lists public lessons (title, topic, level, link) published by other learners' Workers. It holds no lesson text. Design: `docs/adr/0014-public-lessons-discovered-through-a-directory.md`.

## Owner setup

Run these from the `directory/worker` folder. You need a Cloudflare account and `npx wrangler login` done once.

1. Create the database, then copy the printed `database_id` into `wrangler.toml`:

   ```sh
   npx wrangler d1 create kwankii-directory
   ```

2. Create the tables:

   ```sh
   npx wrangler d1 execute kwankii-directory --remote --file schema.sql
   ```

3. Set the secrets (each command asks for the value; use a long random string for the first two):

   ```sh
   npx wrangler secret put ADMIN_KEY
   npx wrangler secret put REPORT_SALT
   npx wrangler secret put DISCORD_WEBHOOK   # optional: a private channel's webhook URL
   ```

4. Put your public contact address (shown at `/about` for rights holders) in `wrangler.toml`: `CONTACT = "you@example.com"`.

5. Deploy. The daily resync (03:17 UTC) is set up by the `[triggers]` section:

   ```sh
   npx wrangler deploy
   ```

6. Test it (replace the address with the one `deploy` printed):

   ```sh
   curl https://kwankii-directory.<you>.workers.dev/about
   curl "https://kwankii-directory.<you>.workers.dev/search?q=cafe"
   ```

## Moderation

```sh
export DIRECTORY_URL=https://kwankii-directory.<you>.workers.dev
export DIRECTORY_ADMIN_KEY=<the ADMIN_KEY from step 3>
node directory/admin.mjs list-reports
node directory/admin.mjs hide <host>/<id>
node directory/admin.mjs restore <host>/<id>
node directory/admin.mjs ban <name>.workers.dev
node directory/admin.mjs unban <name>.workers.dev
```

## Point the app at it

The app learns the Directory address from the build setting `NEXT_PUBLIC_DIRECTORY_URL` (set it in the Vercel project and redeploy). Until it is set, "Tìm bài cộng đồng" tells the learner the Directory is not set up. For one device, setting `localStorage["kwankii.directory.url"]` to the address overrides the build setting.

## Tests

`npm run test:worker` runs `worker/index.test.mjs`. It loads `schema.sql` into SQLite (`node:sqlite`) behind a small D1-shaped shim and stubs `fetch` for publisher feeds.

## Not verified against real Cloudflare

Steps 1 to 6 and `admin.mjs` against a deployed Worker have not been run. The tests use SQLite through a shim, not real D1, so D1 specifics (the `RETURNING` clause, batch limits, cron delivery, `CF-Connecting-IP`) are untested. Check them with the curl calls in step 6 after deploying.
