# Deploying Blockfront + Live Multiplayer on Cloudflare (Free Plan)

Your project is configured to run **both** the static game website and the real-time WebSocket multiplayer server inside a single Cloudflare Worker (`blockfront.cabox.workers.dev`) using **Cloudflare Durable Objects (SQLite backend — available on the Free plan!)**.

## Step-by-Step Setup
1. **Push this updated project to GitHub** (`worker/index.ts` and `wrangler.jsonc`).
2. In **Cloudflare Dashboard → Workers & Pages → `blockfront` → Settings → Build**:
   - **Build command**: `npm run build`
   - **Deploy command**: `npx wrangler deploy`
3. Trigger a deploy — no paid plan, no Docker build, and no `VITE_WS_URL` needed!
4. **Authorize sign-in in Firebase**:
   - Open **Firebase Console → Authentication → Settings → Authorized domains**
   - Add **`blockfront.cabox.workers.dev`**

## Notes
- Verify live server status at `https://blockfront.cabox.workers.dev/api/health` and `https://blockfront.cabox.workers.dev/api/status`.
- All players connect to the shared `'global'` Durable Object so everyone joins the same 1v1/2v2/TDM/FFA matchmaking queues and private room codes.
- The 20Hz simulation loop stops automatically when there are no active rooms or queued players to stay well within Cloudflare's free tier quota.
