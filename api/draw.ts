import type { IncomingMessage, ServerResponse } from 'node:http';
import { drawServerBatch } from '../server/galleryService.js';
import { isRequestAuthorized } from '../server/sessionAuth.js';

interface DrawRequestBody {
  seenIds?: unknown;
  currentBatchIds?: unknown;
  count?: unknown;
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<DrawRequestBody> {
  if (req.body && typeof req.body === 'object') {
    return req.body as DrawRequestBody;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as DrawRequestBody;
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
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as DrawRequestBody);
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
  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }

  if (!isRequestAuthorized(req)) {
    sendJson(res, 401, {
      error: 'HUMAN_VERIFICATION_REQUIRED',
      message: '请先完成人机验证后再访问画廊',
    });
    return;
  }

  try {
    const body = req.method === 'POST' ? await readJsonBody(req) : {};

    const seenIds = Array.isArray(body.seenIds)
      ? body.seenIds.filter((id): id is string => typeof id === 'string').slice(0, 500)
      : [];

    const currentBatchIds = Array.isArray(body.currentBatchIds)
      ? body.currentBatchIds.filter((id): id is string => typeof id === 'string').slice(0, 20)
      : [];

    const requestedSize =
      typeof body.count === 'number' && Number.isFinite(body.count) ? body.count : undefined;

    const payload = await drawServerBatch({
      seenIds,
      currentBatchIds,
      requestedSize,
    });

    sendJson(res, 200, payload);
  } catch (err) {
    console.error('[api/draw] failed:', err);
    sendJson(res, 500, {
      error: '服务端抽取图库失败，请检查 server/images.json 或环境变量配置',
    });
  }
}
