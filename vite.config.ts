import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import parseTimetableImageHandler from './api/parse-timetable-image';

interface LocalCommunityDb {
  reports: Array<{
    id: string;
    roomId: string;
    expiresAt: string;
    upvotes: number;
    reporterToken: string;
    [key: string]: unknown;
  }>;
  schedules: Array<{
    id: string;
    creatorToken: string;
    [key: string]: unknown;
  }>;
}

/** Same rule as the `char_length(token) between 16 and 128` check in supabase/schema.sql. */
function isValidOwnerToken(token: unknown): token is string {
  return typeof token === 'string' && token.length >= 16 && token.length <= 128;
}

function localCommunityApiPlugin(): Plugin {
  const dbPath = path.resolve(__dirname, 'data', 'community-local.json');

  const readDb = (): LocalCommunityDb => {
    try {
      if (!fs.existsSync(dbPath)) return { reports: [], schedules: [] };
      const parsed = JSON.parse(fs.readFileSync(dbPath, 'utf-8')) as LocalCommunityDb;
      const now = Date.now();
      return {
        reports: (parsed.reports ?? []).filter((r) => {
          const exp = Date.parse(r.expiresAt);
          return Number.isNaN(exp) || exp > now;
        }),
        schedules: parsed.schedules ?? [],
      };
    } catch {
      return { reports: [], schedules: [] };
    }
  };

  const writeDb = (db: LocalCommunityDb): void => {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf-8');
  };

  const readJsonBody = (req: IncomingMessage): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          resolve(body ? (JSON.parse(body) as Record<string, unknown>) : {});
        } catch (e) {
          reject(e);
        }
      });
      req.on('error', reject);
    });

  const sendJson = (res: ServerResponse, status: number, data: unknown): void => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(data));
  };

  return {
    name: 'ajou-local-community-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      if (!process.env.GEMINI_API_KEY && env.GEMINI_API_KEY) {
        process.env.GEMINI_API_KEY = env.GEMINI_API_KEY;
      }
      if (!process.env.GEMINI_VISION_MODEL && env.GEMINI_VISION_MODEL) {
        process.env.GEMINI_VISION_MODEL = env.GEMINI_VISION_MODEL;
      }

      server.middlewares.use(async (req, res, next) => {
        const urlStr = req.url ?? '';
        const parsedUrl = new URL(urlStr, 'http://localhost');
        const pathname = parsedUrl.pathname;

        if (pathname === '/api/parse-timetable-image') {
          await parseTimetableImageHandler(req, res);
          return;
        }

        if (!urlStr.startsWith('/api/community')) {
          return next();
        }

        const method = req.method ?? 'GET';

        try {
          if (pathname === '/api/community' && method === 'GET') {
            return sendJson(res, 200, readDb());
          }

          if (pathname === '/api/community/reports' && method === 'POST') {
            const body = (await readJsonBody(req)) as LocalCommunityDb['reports'][number];
            // Mirror supabase/schema.sql: server controls upvotes/createdAt,
            // expiry must be within 3 hours, owner token is required.
            const nowMs = Date.now();
            const expMs = Date.parse(String(body.expiresAt));
            if (
              !isValidOwnerToken(body.reporterToken) ||
              Number.isNaN(expMs) ||
              expMs <= nowMs ||
              expMs > nowMs + 3 * 60 * 60_000
            ) {
              return sendJson(res, 400, { error: 'Invalid report' });
            }
            const payload = { ...body, upvotes: 1, createdAt: new Date(nowMs).toISOString() };
            const db = readDb();
            db.reports = [
              payload,
              ...db.reports.filter(
                (r) => !(r.roomId === payload.roomId && r.reporterToken === payload.reporterToken),
              ),
            ];
            writeDb(db);
            return sendJson(res, 200, payload);
          }

          if (pathname === '/api/community/reports/upvote' && method === 'POST') {
            const payload = await readJsonBody(req);
            const id = String(payload.id ?? '');
            const db = readDb();
            db.reports = db.reports.map((r) =>
              r.id === id ? { ...r, upvotes: (r.upvotes ?? 1) + 1 } : r,
            );
            writeDb(db);
            return sendJson(res, 200, { ok: true });
          }

          if (pathname.startsWith('/api/community/reports/') && method === 'DELETE') {
            const id = decodeURIComponent(pathname.replace('/api/community/reports/', ''));
            const token = parsedUrl.searchParams.get('token') ?? '';
            if (!isValidOwnerToken(token)) {
              return sendJson(res, 403, { error: 'Owner token required' });
            }
            const db = readDb();
            db.reports = db.reports.filter((r) => !(r.id === id && r.reporterToken === token));
            writeDb(db);
            return sendJson(res, 200, { ok: true });
          }

          if (pathname === '/api/community/schedules' && method === 'POST') {
            const body = (await readJsonBody(req)) as LocalCommunityDb['schedules'][number];
            if (!isValidOwnerToken(body.creatorToken)) {
              return sendJson(res, 400, { error: 'Invalid schedule' });
            }
            const payload = {
              ...body,
              confirmations: 1,
              status: 'PENDING' as const,
              createdAt: new Date().toISOString(),
            };
            const db = readDb();
            db.schedules = [payload, ...db.schedules.filter((s) => s.id !== payload.id)];
            writeDb(db);
            return sendJson(res, 200, payload);
          }

          if (pathname === '/api/community/schedules/confirm' && method === 'POST') {
            const payload = await readJsonBody(req);
            const id = String(payload.id ?? '');
            const db = readDb();
            db.schedules = db.schedules.map((s) => {
              if (s.id !== id) return s;
              const nextCount = Number((s as { confirmations?: number }).confirmations ?? 1) + 1;
              return {
                ...s,
                confirmations: nextCount,
                status: nextCount >= 2 ? 'APPROVED' : 'PENDING',
              };
            });
            writeDb(db);
            return sendJson(res, 200, { ok: true });
          }

          if (pathname.startsWith('/api/community/schedules/') && method === 'DELETE') {
            const id = decodeURIComponent(pathname.replace('/api/community/schedules/', ''));
            const token = parsedUrl.searchParams.get('token') ?? '';
            if (!isValidOwnerToken(token)) {
              return sendJson(res, 403, { error: 'Owner token required' });
            }
            const db = readDb();
            db.schedules = db.schedules.filter((s) => !(s.id === id && s.creatorToken === token));
            writeDb(db);
            return sendJson(res, 200, { ok: true });
          }

          return sendJson(res, 404, { error: 'Not found' });
        } catch (err) {
          return sendJson(res, 400, {
            error: err instanceof Error ? err.message : 'Bad request',
          });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localCommunityApiPlugin()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
