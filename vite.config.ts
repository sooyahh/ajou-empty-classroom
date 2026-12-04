import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import parseTimetableImageHandler from './api/parse-timetable-image';
import verifyScheduleProofHandler, { verifyProofToken } from './api/verify-schedule-proof';
import { REPORT_HIDE_THRESHOLD } from './src/lib/availability';

interface LocalCommunitySchedule {
  id: string;
  creatorToken: string;
  creatorUserId?: string;
  scope?: string;
  date?: string;
  createdAt?: string;
  expiresAt?: string;
  confirmations?: number;
  status?: 'PENDING' | 'APPROVED' | 'HIDDEN';
  verificationMethod?: 'AI_PROOF' | 'PEER_CONFIRM';
  proofSummary?: string;
  reportCount?: number;
  confirmedBy?: string[];
  reportedBy?: string[];
  [key: string]: unknown;
}

interface LocalCommunityDb {
  reports: Array<{
    id: string;
    roomId: string;
    expiresAt: string;
    upvotes: number;
    reporterToken: string;
    [key: string]: unknown;
  }>;
  schedules: LocalCommunitySchedule[];
}

/** Same rule as the `char_length(token) between 16 and 128` check in supabase/schema.sql. */
function isValidOwnerToken(token: unknown): token is string {
  return typeof token === 'string' && token.length >= 16 && token.length <= 128;
}

function localCommunityApiPlugin(): Plugin {
  const dbPath = path.resolve(__dirname, 'data', 'community-local.json');

  const computeLocalExpiresAt = (scope?: string, date?: string, nowMs = Date.now()): string => {
    if (scope === 'WEEKLY') {
      return new Date(nowMs + 28 * 24 * 60 * 60_000).toISOString();
    }
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const parsed = Date.parse(`${date}T23:59:59+09:00`);
      if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
    }
    return new Date(nowMs + 2 * 24 * 60 * 60_000).toISOString();
  };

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
        schedules: (parsed.schedules ?? []).filter((s) => {
          if (s.status === 'HIDDEN') return false;
          if (!s.expiresAt) return true;
          const exp = Date.parse(s.expiresAt);
          return Number.isNaN(exp) || exp > now;
        }),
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
      if (!process.env.PROOF_SIGNING_SECRET && env.PROOF_SIGNING_SECRET) {
        process.env.PROOF_SIGNING_SECRET = env.PROOF_SIGNING_SECRET;
      }
      if (!process.env.VITE_SUPABASE_URL && env.VITE_SUPABASE_URL) {
        process.env.VITE_SUPABASE_URL = env.VITE_SUPABASE_URL;
      }
      if (!process.env.VITE_SUPABASE_ANON_KEY && env.VITE_SUPABASE_ANON_KEY) {
        process.env.VITE_SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY;
      }

      server.middlewares.use(async (req, res, next) => {
        const urlStr = req.url ?? '';
        const parsedUrl = new URL(urlStr, 'http://localhost');
        const pathname = parsedUrl.pathname;

        if (pathname === '/api/parse-timetable-image') {
          await parseTimetableImageHandler(req, res);
          return;
        }
        if (pathname === '/api/verify-schedule-proof') {
          await verifyScheduleProofHandler(req, res);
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
            const body = (await readJsonBody(req)) as LocalCommunitySchedule;
            if (!isValidOwnerToken(body.creatorToken)) {
              return sendJson(res, 400, { error: 'Invalid schedule' });
            }
            const nowMs = Date.now();
            const ownerKey =
              typeof body.creatorUserId === 'string' && body.creatorUserId.trim()
                ? body.creatorUserId.trim()
                : body.creatorToken;
            const db = readDb();
            const activeMine = db.schedules.filter(
              (s) => (s.creatorUserId || s.creatorToken) === ownerKey && s.status !== 'HIDDEN',
            );
            if (activeMine.length >= 5) {
              return sendJson(res, 429, {
                error: '동시에 유지할 수 있는 일정은 최대 5건까지예요.',
              });
            }
            const recentMine = activeMine.filter((s) => {
              const createdMs = Date.parse(String(s.createdAt ?? ''));
              return !Number.isNaN(createdMs) && nowMs - createdMs < 24 * 60 * 60_000;
            });
            if (recentMine.length >= 3) {
              return sendJson(res, 429, {
                error: '하루 최대 3건까지만 일정을 등록할 수 있어요.',
              });
            }
            const verificationMethod =
              body.verificationMethod === 'AI_PROOF' ? 'AI_PROOF' : 'PEER_CONFIRM';
            // 운영 RPC와 같은 규칙: AI_PROOF는 서명 토큰이 맞아야 인정.
            // PROOF_SIGNING_SECRET이 없는 순수 로컬 개발에서는 검증을 건너뜁니다.
            const signingSecret = (process.env.PROOF_SIGNING_SECRET ?? '').trim();
            const { proofToken, ...bodyWithoutToken } = body as LocalCommunitySchedule & {
              proofToken?: unknown;
            };
            if (verificationMethod === 'AI_PROOF' && signingSecret) {
              const ok = verifyProofToken(signingSecret, proofToken, {
                userId: String(body.creatorUserId ?? ''),
                roomId: String(body.roomId ?? ''),
                scope: body.scope === 'WEEKLY' ? 'WEEKLY' : 'ONCE',
                when: String((body.scope === 'WEEKLY' ? body.day : body.date) ?? ''),
                startMin: Number(body.startMin),
                endMin: Number(body.endMin),
                organization: String(body.organization ?? ''),
                title: String(body.title ?? ''),
                proofSummary: String(body.proofSummary ?? '').slice(0, 160),
              });
              if (!ok) {
                return sendJson(res, 400, {
                  error:
                    'AI 증빙 검수 결과가 만료됐거나 입력 내용과 달라요. 증빙을 다시 확인해 주세요.',
                });
              }
            }
            const payload: LocalCommunitySchedule = {
              ...bodyWithoutToken,
              confirmations: 1,
              status: verificationMethod === 'AI_PROOF' ? 'APPROVED' : 'PENDING',
              verificationMethod,
              proofSummary:
                verificationMethod === 'AI_PROOF'
                  ? String(body.proofSummary ?? '').slice(0, 160)
                  : '',
              reportCount: 0,
              confirmedBy: [],
              reportedBy: [],
              expiresAt: computeLocalExpiresAt(body.scope, body.date, nowMs),
              createdAt: new Date(nowMs).toISOString(),
            };
            db.schedules = [payload, ...db.schedules.filter((s) => s.id !== payload.id)];
            writeDb(db);
            return sendJson(res, 200, payload);
          }

          if (pathname === '/api/community/schedules/confirm' && method === 'POST') {
            const payload = await readJsonBody(req);
            const id = String(payload.id ?? '');
            const voterId = String(payload.voterId ?? '').trim();
            const db = readDb();
            const target = db.schedules.find((s) => s.id === id);
            if (!target || target.status === 'HIDDEN') {
              return sendJson(res, 404, { error: '일정을 찾을 수 없어요.' });
            }
            if (voterId && (target.creatorUserId === voterId || target.creatorToken === voterId)) {
              return sendJson(res, 403, { error: '본인이 등록한 일정은 직접 확인할 수 없어요.' });
            }
            const prevVoters = Array.isArray(target.confirmedBy) ? target.confirmedBy : [];
            if (voterId && prevVoters.includes(voterId)) {
              return sendJson(res, 200, { ok: true, confirmations: target.confirmations ?? 1 });
            }
            const required = target.scope === 'WEEKLY' ? 4 : 3;
            db.schedules = db.schedules.map((s) => {
              if (s.id !== id) return s;
              const nextCount = Number(s.confirmations ?? 1) + 1;
              return {
                ...s,
                confirmations: nextCount,
                confirmedBy: voterId ? [...prevVoters, voterId] : prevVoters,
                status: s.status === 'APPROVED' || nextCount >= required ? 'APPROVED' : 'PENDING',
              };
            });
            writeDb(db);
            return sendJson(res, 200, { ok: true });
          }

          if (pathname === '/api/community/schedules/report' && method === 'POST') {
            const payload = await readJsonBody(req);
            const id = String(payload.id ?? '');
            const reporterId = String(payload.reporterId ?? '').trim();
            const db = readDb();
            const target = db.schedules.find((s) => s.id === id);
            if (!target) {
              return sendJson(res, 404, { error: '일정을 찾을 수 없어요.' });
            }
            if (
              reporterId &&
              (target.creatorUserId === reporterId || target.creatorToken === reporterId)
            ) {
              return sendJson(res, 403, { error: '본인이 등록한 일정은 신고할 수 없어요.' });
            }
            const prevReporters = Array.isArray(target.reportedBy) ? target.reportedBy : [];
            if (reporterId && prevReporters.includes(reporterId)) {
              return sendJson(res, 200, {
                ok: true,
                reportCount: target.reportCount ?? 0,
                status: target.status,
              });
            }
            db.schedules = db.schedules.map((s) => {
              if (s.id !== id) return s;
              const nextReports = Number(s.reportCount ?? 0) + 1;
              return {
                ...s,
                reportCount: nextReports,
                reportedBy: reporterId ? [...prevReporters, reporterId] : prevReporters,
                status: nextReports >= REPORT_HIDE_THRESHOLD ? 'HIDDEN' : s.status,
              };
            });
            writeDb(db);
            return sendJson(res, 200, { ok: true });
          }

          if (pathname.startsWith('/api/community/schedules/') && method === 'DELETE') {
            const id = decodeURIComponent(pathname.replace('/api/community/schedules/', ''));
            const token = parsedUrl.searchParams.get('token') ?? '';
            const userId = parsedUrl.searchParams.get('userId') ?? '';
            if (!isValidOwnerToken(token) && !userId) {
              return sendJson(res, 403, { error: 'Owner token required' });
            }
            const db = readDb();
            db.schedules = db.schedules.filter((s) => {
              if (s.id !== id) return true;
              const matchesToken = isValidOwnerToken(token) && s.creatorToken === token;
              const matchesUser = Boolean(userId && s.creatorUserId && s.creatorUserId === userId);
              return !(matchesToken || matchesUser);
            });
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
