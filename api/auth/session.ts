import type { IncomingMessage, ServerResponse } from 'node:http';
import { getTurnstileConfig, verifySessionRequest } from '../../server/sessionAuth.js';

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }

  const cfg = getTurnstileConfig();
  const session = cfg.gateEnabled ? verifySessionRequest(req) : { valid: true };

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(
    JSON.stringify({
      gateEnabled: cfg.gateEnabled,
      authenticated: !cfg.gateEnabled || session.valid,
      siteKey: cfg.gateEnabled ? cfg.siteKey : '',
      isTestMode: cfg.isTestMode,
      ttlHours: cfg.ttlHours,
      expiresAt: session.expiresAt ?? null,
    })
  );
}
