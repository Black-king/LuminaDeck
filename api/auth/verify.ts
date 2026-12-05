import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  getClientIp,
  getTurnstileConfig,
  setSessionCookie,
} from '../../server/sessionAuth.js';

interface VerifyBody {
  token?: unknown;
}

async function readBody(req: IncomingMessage & { body?: unknown }): Promise<VerifyBody> {
  if (req.body && typeof req.body === 'object') {
    return req.body as VerifyBody;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as VerifyBody;
    } catch {
      return {};
    }
  }
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as VerifyBody);
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(JSON.stringify(data));
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  const cfg = getTurnstileConfig();
  if (!cfg.gateEnabled) {
    sendJson(res, 200, { authenticated: true, gateEnabled: false });
    return;
  }

  const body = await readBody(req);
  const token = typeof body.token === 'string' ? body.token.trim() : '';

  if (!token) {
    sendJson(res, 400, { error: '缺少人机验证令牌，请重新完成验证' });
    return;
  }

  try {
    const form = new URLSearchParams();
    form.set('secret', cfg.secretKey);
    form.set('response', token);
    const clientIp = getClientIp(req);
    if (clientIp && !cfg.isTestMode) {
      form.set('remoteip', clientIp);
    }

    const verifyResp = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      }
    );

    const outcome = (await verifyResp.json()) as {
      success?: boolean;
      'error-codes'?: string[];
    };

    if (!outcome.success) {
      sendJson(res, 403, {
        error: '人机验证未通过或已过期，请刷新验证重试',
        codes: outcome['error-codes'] ?? [],
      });
      return;
    }

    const { expiresAt } = setSessionCookie(req, res, cfg.ttlHours);
    sendJson(res, 200, {
      authenticated: true,
      expiresAt,
      ttlHours: cfg.ttlHours,
    });
  } catch (err) {
    console.error('[api/auth/verify] Turnstile verify error:', err);
    sendJson(res, 502, {
      error: '无法连接 Cloudflare Turnstile 校验服务，请检查网络后重试',
    });
  }
}
