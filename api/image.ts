import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolveTrustedImageUrl } from '../server/galleryService.js';
import { isRequestAuthorized } from '../server/sessionAuth.js';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end('Method Not Allowed');
    return;
  }

  if (!isRequestAuthorized(req)) {
    res.statusCode = 401;
    res.setHeader('Cache-Control', 'no-store');
    res.end('Human verification required');
    return;
  }

  try {
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const id = urlObj.searchParams.get('id')?.trim() ?? '';
    const variantParam = urlObj.searchParams.get('variant');
    const variant = variantParam === 'thumb' ? 'thumb' : 'full';

    if (!id) {
      res.statusCode = 400;
      res.end('Missing image id');
      return;
    }

    // Strict allowlist lookup from private server manifest (prevents open proxy / SSRF)
    const targetUrl = await resolveTrustedImageUrl(id, variant);
    if (!targetUrl) {
      res.statusCode = 404;
      res.end('Artwork not found');
      return;
    }

    const upstream = await fetch(targetUrl, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });

    if (!upstream.ok) {
      res.statusCode = 502;
      res.end('Failed to load upstream artwork');
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    // Private cache when gated so proxies never serve gated artwork to unverified users
    res.setHeader(
      'Cache-Control',
      'private, max-age=86400, stale-while-revalidate=604800'
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Length', String(buffer.length));
    res.end(buffer);
  } catch (err) {
    console.error('[api/image] proxy error:', err);
    res.statusCode = 500;
    res.end('Image proxy error');
  }
}
