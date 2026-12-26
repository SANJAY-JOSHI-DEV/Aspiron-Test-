# Public pictures from Cloudflare (Workers + KV, free plan, no card)

Store item, banner, poster and review pictures are served by `media-worker.js` so that new visitors do not download them
from Supabase each time. Since v143 also test pictures, covers, notice pictures, schedules and demo files, only by a code that
cannot be guessed. Question text, answers and student data never go through it.

## Set up (phone, Chrome desktop mode)
1. dash.cloudflare.com → Storage & Databases → Workers KV → Create namespace: `aspiron-media`.
2. Workers & Pages → Create → Start with Hello World → name `aspiron-media` → Deploy.
3. Worker → Settings → Builds → Connect → this repository. Root directory `cloudflare`, build command empty, deploy command
   `npx wrangler deploy`, builds for non-production branches off. The first build starts with the next push to the chosen branch.
   Notice "This project is disconnected from your Git account": Manage → GitHub → Repository access → choose this repository → Save. (Pasting in the web editor does not work on a phone.)
4. The KV binding `MEDIA` comes from `wrangler.jsonc`; nothing to add by hand.
5. Copy the Worker address (`https://aspiron-media.<name>.workers.dev`).
6. In the repository: put it in `MEDIA_URL` (`config.js`), add it to `connect-src` in `index.html` and `store.html`,
   and raise the `?v=` number of `config.js`.

Never choose a paid plan. Free limits: 100,000 requests a day, KV 1 GB and 1,000 writes a day. Past a limit the Worker
stops (no bill) and the site takes the pictures from Supabase again.

Turn off: set `MEDIA_URL` back to `""`.

Test: `node tests/worker/media_worker.test.mjs`
