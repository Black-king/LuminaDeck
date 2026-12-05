import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import drawHandler from './api/draw';
import imageHandler from './api/image';
import sessionHandler from './api/auth/session';
import verifyHandler from './api/auth/verify';
import { loadPrivateManifest } from './server/galleryService';

/**
 * Local development middleware mirroring Vercel Serverless Functions
 * (`/api/auth/session`, `/api/auth/verify`, `/api/draw`, `/api/image`).
 */
function localVercelApiPlugin(): Plugin {
  return {
    name: 'lumina-local-vercel-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || '';
        const pathname = rawUrl.split('?')[0];

        if (pathname === '/api/auth/session') {
          await sessionHandler(req, res);
          return;
        }

        if (pathname === '/api/auth/verify') {
          await verifyHandler(req, res);
          return;
        }

        if (pathname === '/api/draw') {
          await drawHandler(req, res);
          return;
        }

        if (pathname === '/api/image') {
          await imageHandler(req, res);
          return;
        }

        if (pathname === '/api/dev-manifest' && req.method === 'GET') {
          try {
            const manifest = await loadPrivateManifest(true);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(JSON.stringify(manifest));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: (err as Error).message }));
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localVercelApiPlugin()],
  server: {
    port: 5173,
    open: false,
  },
});
