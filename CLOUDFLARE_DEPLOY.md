# Deploying Blockfront + Live Multiplayer on Cloudflare Containers

Your project is pre-configured to run **both** the static game website and the real-time WebSocket multiplayer server (`server.ts`) inside a single Cloudflare Worker (`blockfront.cabox.workers.dev`) using **Cloudflare Containers**.

## Requirements
- **Workers Paid plan ($5/mo)** enabled in your Cloudflare account (required for Cloudflare Containers).

## Step-by-Step Setup
1. **Push this updated project to GitHub** (includes `worker/index.ts`, `wrangler.jsonc`, `Dockerfile`, `.dockerignore`, and `@cloudflare/containers`).
2. In the **Cloudflare Dashboard** → **Workers & Pages** → open **`blockfront`** → **Settings** → **Build**:
   - **Build command**: `npm run build`
   - **Deploy command**: `npx wrangler deploy`
3. **Trigger a deploy** (pushing to GitHub automatically triggers Cloudflare Builds to build your `dist/` frontend, build the `Dockerfile` container image, and attach the `BlockfrontServer` Durable Object).
4. **Leave `VITE_WS_URL` blank** — because `/ws` is hosted on the exact same domain (`wss://blockfront.cabox.workers.dev/ws`), the frontend connects automatically!
5. **Authorize sign-in in Firebase**:
   - Go to **Firebase Console** → **Authentication** → **Settings** → **Authorized domains**
   - Add **`blockfront.cabox.workers.dev`**

## Notes
- Check health anytime at `https://blockfront.cabox.workers.dev/api/health` and live room count at `https://blockfront.cabox.workers.dev/api/status`.
- All players connect to the same `'global'` container (`max_instances: 1`) so everyone shares the same 1v1/2v2/TDM/FFA matchmaking queues and private room codes.
- After `10m` of no traffic, the container sleeps automatically to save compute and wakes on the next WebSocket connection.
