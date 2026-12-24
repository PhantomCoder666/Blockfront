import { Container, getContainer } from '@cloudflare/containers';

interface Env {
  BLOCKFRONT_SERVER: DurableObjectNamespace<BlockfrontServer>;
  ASSETS: Fetcher;
}

export class BlockfrontServer extends Container {
  defaultPort = 3000;
  sleepAfter = '10m';
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Route WebSocket multiplayer and API requests to the single shared global game server container
    if (url.pathname === '/ws' || url.pathname.startsWith('/api/')) {
      const container = getContainer(env.BLOCKFRONT_SERVER, 'global');
      return container.fetch(request);
    }

    // Serve the static Vite React app for all other requests
    return env.ASSETS.fetch(request);
  },
};
