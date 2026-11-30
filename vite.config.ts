import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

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
      server.middlewares.use(async (req, res, next) => {
        const urlStr = req.url ?? '';
        if (!urlStr.startsWith('/api/community')) {
          return next();
        }

        const parsedUrl = new URL(urlStr, 'http://localhost');
        const pathname = parsedUrl.pathname;
        const method = req.method ?? 'GET';

        try {
          if (pathname === '/api/community' && method === 'GET') {
            return sendJson(res, 200, readDb());
          }

          if (pathname === '/api/community/reports' && method === 'POST') {
            const payload = (await readJsonBody(req)) as LocalCommunityDb['reports'][number];
            const db = readDb();
            db.reports = [
              payload,
              ...db.reports.filter(
                (r) =>
                  !(r.roomId === payload.roomId && r.reporterToken === payload.reporterToken),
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
            const db = readDb();
            db.reports = db.reports.filter(
              (r) => !(r.id === id && (!token || r.reporterToken === token)),
            );
            writeDb(db);
            return sendJson(res, 200, { ok: true });
          }

          if (pathname === '/api/community/schedules' && method === 'POST') {
            const payload = (await readJsonBody(req)) as LocalCommunityDb['schedules'][number];
            const db = readDb();
            db.schedules = [payload, ...db.schedules.filter((s) => s.id !== payload.id)];
            writeDb(db);
            return sendJson(res, 200, payload);
          }

          if (pathname.startsWith('/api/community/schedules/') && method === 'DELETE') {
            const id = decodeURIComponent(pathname.replace('/api/community/schedules/', ''));
            const token = parsedUrl.searchParams.get('token') ?? '';
            const db = readDb();
            db.schedules = db.schedules.filter(
              (s) => !(s.id === id && (!token || s.creatorToken === token)),
            );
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
