import type { CommunitySchedule, LiveReport } from '../types/timetable';
import {
  computeScheduleExpiresAt,
  getRequiredConfirmations,
  REPORT_HIDE_THRESHOLD,
} from './availability';

const CLIENT_TOKEN_KEY = 'ajou_client_token_v1';
const LOCAL_STORAGE_COMMUNITY_KEY = 'ajou_community_fallback_v1';
const COMMUNITY_CACHE_KEY = 'ajou_community_cache_v1';
const SUPABASE_FETCH_TIMEOUT_MS = 5000;

export type CommunityStorageMode = 'supabase' | 'local-api' | 'local-storage';

interface CommunityState {
  reports: LiveReport[];
  schedules: CommunitySchedule[];
  mode: CommunityStorageMode;
}

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** 예시 주소 그대로면 서버가 없는 것으로 보고, 지도 로딩을 막지 않는다. */
export function isUsableSupabaseConfig(
  url: string | undefined,
  anonKey: string | undefined,
): boolean {
  if (!url || !anonKey) return false;
  try {
    if (new URL(url).host === 'your-project-id.supabase.co') return false;
  } catch {
    return false;
  }
  return true;
}

export function isSupabaseConfigured(): boolean {
  return isUsableSupabaseConfig(SUPABASE_URL, SUPABASE_ANON_KEY);
}

export function getInitialStorageMode(isDev: boolean = import.meta.env.DEV): CommunityStorageMode {
  if (isSupabaseConfigured()) return 'supabase';
  if (isDev) return 'local-api';
  return 'local-storage';
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs: number = SUPABASE_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function getClientToken(): string {
  try {
    const existing = localStorage.getItem(CLIENT_TOKEN_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `client-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CLIENT_TOKEN_KEY, generated);
    return generated;
  } catch {
    return `ephemeral-${Date.now()}`;
  }
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function filterActiveReports(reports: LiveReport[]): LiveReport[] {
  const nowMs = Date.now();
  return reports.filter((r) => {
    const exp = Date.parse(r.expiresAt);
    return Number.isNaN(exp) || exp > nowMs;
  });
}

function filterActiveSchedules(schedules: CommunitySchedule[]): CommunitySchedule[] {
  const nowMs = Date.now();
  return schedules.filter((s) => {
    if (s.status === 'HIDDEN') return false;
    if (!s.expiresAt) return true;
    const exp = Date.parse(s.expiresAt);
    return Number.isNaN(exp) || exp > nowMs;
  });
}

function readLocalStorageState(): { reports: LiveReport[]; schedules: CommunitySchedule[] } {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_COMMUNITY_KEY);
    if (!raw) return { reports: [], schedules: [] };
    const parsed = JSON.parse(raw);
    return {
      reports: filterActiveReports(Array.isArray(parsed.reports) ? parsed.reports : []),
      schedules: filterActiveSchedules(Array.isArray(parsed.schedules) ? parsed.schedules : []),
    };
  } catch {
    return { reports: [], schedules: [] };
  }
}

function writeLocalStorageState(data: {
  reports: LiveReport[];
  schedules: CommunitySchedule[];
}): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_COMMUNITY_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export function readCachedCommunityState(): {
  reports: LiveReport[];
  schedules: CommunitySchedule[];
} {
  try {
    const raw = localStorage.getItem(COMMUNITY_CACHE_KEY);
    if (!raw) return { reports: [], schedules: [] };
    const parsed = JSON.parse(raw) as {
      reports?: unknown;
      schedules?: unknown;
    };
    return {
      reports: filterActiveReports(Array.isArray(parsed.reports) ? parsed.reports : []),
      schedules: filterActiveSchedules(Array.isArray(parsed.schedules) ? parsed.schedules : []),
    };
  } catch {
    return { reports: [], schedules: [] };
  }
}

export function writeCachedCommunityState(data: {
  reports: LiveReport[];
  schedules: CommunitySchedule[];
}): void {
  try {
    localStorage.setItem(COMMUNITY_CACHE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

function supabaseHeaders(accessToken?: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY || '',
    Authorization: `Bearer ${accessToken || SUPABASE_ANON_KEY || ''}`,
    // anon has no SELECT on the base tables, so inserts must not ask for the row back.
    Prefer: 'return=minimal',
  };
}

async function callSupabaseRpc(
  fn: string,
  args: Record<string, unknown>,
  accessToken?: string,
): Promise<Response> {
  return fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: supabaseHeaders(accessToken),
    body: JSON.stringify(args),
  });
}

async function parseRpcErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (text.includes('AJOU_AUTH_REQUIRED')) {
      return '아주대학교 이메일(@ajou.ac.kr) 인증이 필요해요.';
    }
    if (text.includes('INVALID_PROOF_TOKEN')) {
      return 'AI 증빙 검수 결과가 만료됐거나 입력 내용과 달라요. 증빙을 다시 확인해 주세요.';
    }
    if (text.includes('PROOF_SECRET_MISSING')) {
      return 'AI 증빙 검수 설정이 아직 완료되지 않았어요. 관리자에게 문의해 주세요.';
    }
    if (text.includes('ACTIVE_SCHEDULE_LIMIT')) {
      return '동시에 유지할 수 있는 일정은 최대 5건까지예요.';
    }
    if (text.includes('DAILY_SCHEDULE_LIMIT')) {
      return '하루 최대 3건까지만 일정을 등록할 수 있어요.';
    }
    if (text.includes('SELF_CONFIRM_FORBIDDEN')) {
      return '본인이 등록한 일정은 직접 확인할 수 없어요.';
    }
    if (text.includes('SELF_REPORT_FORBIDDEN')) {
      return '본인이 등록한 일정은 신고할 수 없어요.';
    }
  } catch {
    // ignore parse failure
  }
  return fallback;
}

/** Hex SHA-256 of the UTF-8 token; must match `encode(sha256(convert_to(token,'UTF8')),'hex')` in schema.sql. */
export async function hashClientToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Supabase never returns raw owner tokens, only their hash. Rows owned by this browser
 * get the local token back so UI ownership checks (`x.reporterToken === clientToken`)
 * keep working; everyone else's rows get an empty token.
 */
function resolveOwnerToken(rowHash: unknown, myHash: string | null, myToken: string): string {
  return myHash !== null && rowHash === myHash ? myToken : '';
}

function mapSupabaseReport(
  row: Record<string, unknown>,
  myHash: string | null,
  myToken: string,
): LiveReport {
  return {
    id: String(row.id),
    roomId: String(row.room_id),
    reportType: row.report_type === 'LOCKED' ? 'LOCKED' : 'IN_USE',
    reason: String(row.reason ?? ''),
    date: String(row.date),
    startMin: Number(row.start_min),
    endMin: Number(row.end_min),
    createdAt: String(row.created_at),
    expiresAt: String(row.expires_at),
    upvotes: Number(row.upvotes ?? 1),
    reporterToken: resolveOwnerToken(row.reporter_token_hash, myHash, myToken),
  };
}

function resolveScheduleOwnerToken(
  rowTokenHash: unknown,
  rowUserHash: unknown,
  myTokenHash: string | null,
  myUserHash: string | null,
  myToken: string,
): string {
  if (myTokenHash !== null && rowTokenHash === myTokenHash) return myToken;
  if (myUserHash !== null && rowUserHash === myUserHash) return myToken;
  return '';
}

function mapSupabaseSchedule(
  row: Record<string, unknown>,
  myHash: string | null,
  myUserHash: string | null,
  myToken: string,
): CommunitySchedule {
  const confirmations = Number(row.confirmations ?? 1);
  const scope = row.scope === 'WEEKLY' ? 'WEEKLY' : 'ONCE';
  const rawStatus = String(row.status ?? '');
  const status: CommunitySchedule['status'] =
    rawStatus === 'HIDDEN'
      ? 'HIDDEN'
      : rawStatus === 'APPROVED' || confirmations >= getRequiredConfirmations(scope)
        ? 'APPROVED'
        : 'PENDING';
  return {
    id: String(row.id),
    roomId: String(row.room_id),
    roomSnapshot: row.room_snapshot as CommunitySchedule['roomSnapshot'],
    category: row.category as CommunitySchedule['category'],
    organization: String(row.organization ?? ''),
    title: String(row.title ?? ''),
    scope,
    date: row.date ? String(row.date) : undefined,
    day: row.day ? (String(row.day) as CommunitySchedule['day']) : undefined,
    startMin: Number(row.start_min),
    endMin: Number(row.end_min),
    createdAt: String(row.created_at),
    creatorToken: resolveScheduleOwnerToken(
      row.creator_token_hash,
      row.creator_user_hash,
      myHash,
      myUserHash,
      myToken,
    ),
    confirmations,
    status,
    verificationMethod: row.verification_method === 'AI_PROOF' ? 'AI_PROOF' : 'PEER_CONFIRM',
    proofSummary: row.proof_summary ? String(row.proof_summary) : undefined,
    reportCount: Number(row.report_count ?? 0),
    expiresAt: row.expires_at ? String(row.expires_at) : undefined,
  };
}

export async function fetchCommunityState(userId?: string | null): Promise<CommunityState> {
  // 1. Supabase mode (reads go through the token-hiding *_public views)
  if (isSupabaseConfigured()) {
    try {
      const nowIso = encodeURIComponent(new Date().toISOString());
      const myToken = getClientToken();
      const [repRes, schRes, myHash, myUserHash] = await Promise.all([
        fetchWithTimeout(
          `${SUPABASE_URL}/rest/v1/live_reports_public?expires_at=gt.${nowIso}&order=created_at.desc`,
          { headers: supabaseHeaders() },
        ),
        fetchWithTimeout(
          `${SUPABASE_URL}/rest/v1/community_schedules_public?order=created_at.desc`,
          { headers: supabaseHeaders() },
        ),
        hashClientToken(myToken).catch(() => null),
        userId ? hashClientToken(userId).catch(() => null) : Promise.resolve(null),
      ]);
      if (repRes.ok && schRes.ok) {
        const repRows = (await repRes.json()) as Record<string, unknown>[];
        const schRows = (await schRes.json()) as Record<string, unknown>[];
        const reports = repRows.map((row) => mapSupabaseReport(row, myHash, myToken));
        const schedules = schRows.map((row) =>
          mapSupabaseSchedule(row, myHash, myUserHash, myToken),
        );
        writeCachedCommunityState({ reports, schedules });
        return {
          reports,
          schedules,
          mode: 'supabase',
        };
      }
    } catch {
      // 주소가 틀리거나 서버가 꺼져 있으면 지도까지 막지 않고 로컬 저장으로 넘어간다.
    }
  }

  // 2. Vite local shared file API mode (개발 서버 전용 미들웨어)
  if (import.meta.env.DEV) {
    try {
      const res = await fetch('/api/community');
      if (res.ok) {
        const data = (await res.json()) as {
          reports: LiveReport[];
          schedules: CommunitySchedule[];
        };
        const reports = filterActiveReports(data.reports ?? []);
        const schedules = filterActiveSchedules(data.schedules ?? []);
        writeCachedCommunityState({ reports, schedules });
        return {
          reports,
          schedules,
          mode: 'local-api',
        };
      }
    } catch {
      // fall through to localStorage
    }
  }

  // 3. Static localStorage fallback (운영 환경에서 일시 장애 시 직전 SWR 캐시 우선 유지)
  const ls = readLocalStorageState();
  if (isSupabaseConfigured() && ls.reports.length === 0 && ls.schedules.length === 0) {
    const cached = readCachedCommunityState();
    if (cached.reports.length > 0 || cached.schedules.length > 0) {
      return { ...cached, mode: 'local-storage' };
    }
  }
  return { ...ls, mode: 'local-storage' };
}

export async function submitLiveReport(
  report: LiveReport,
  mode: CommunityStorageMode,
): Promise<LiveReport> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/live_reports`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        id: report.id,
        room_id: report.roomId,
        report_type: report.reportType,
        reason: report.reason,
        date: report.date,
        start_min: report.startMin,
        end_min: report.endMin,
        // created_at and upvotes are server-controlled (defaults: now(), 1).
        expires_at: report.expiresAt,
        reporter_token: report.reporterToken,
      }),
    });
    if (!res.ok) throw new Error('현장 제보 저장에 실패했습니다.');
    return report;
  }

  if (mode === 'local-api') {
    const res = await fetch('/api/community/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
    });
    if (res.ok) return report;
  }

  const state = readLocalStorageState();
  const filtered = state.reports.filter(
    (r) => !(r.roomId === report.roomId && r.reporterToken === report.reporterToken),
  );
  writeLocalStorageState({ ...state, reports: [report, ...filtered] });
  return report;
}

export async function upvoteLiveReport(
  reportId: string,
  mode: CommunityStorageMode,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    const res = await callSupabaseRpc('upvote_live_report', { p_id: reportId });
    if (!res.ok) throw new Error('공감 반영에 실패했습니다.');
    return;
  }

  if (mode === 'local-api') {
    const res = await fetch('/api/community/reports/upvote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportId }),
    });
    if (res.ok) return;
  }

  const state = readLocalStorageState();
  writeLocalStorageState({
    ...state,
    reports: state.reports.map((r) => (r.id === reportId ? { ...r, upvotes: r.upvotes + 1 } : r)),
  });
}

export async function deleteLiveReport(
  reportId: string,
  reporterToken: string,
  mode: CommunityStorageMode,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    const res = await callSupabaseRpc('delete_live_report', {
      p_id: reportId,
      p_token: reporterToken,
    });
    if (!res.ok) throw new Error('제보 삭제에 실패했습니다.');
    return;
  }

  if (mode === 'local-api') {
    const res = await fetch(
      `/api/community/reports/${encodeURIComponent(reportId)}?token=${encodeURIComponent(reporterToken)}`,
      { method: 'DELETE' },
    );
    if (res.ok) return;
  }

  const state = readLocalStorageState();
  writeLocalStorageState({
    ...state,
    reports: state.reports.filter((r) => !(r.id === reportId && r.reporterToken === reporterToken)),
  });
}

export async function submitCommunitySchedule(
  schedule: CommunitySchedule,
  mode: CommunityStorageMode,
  accessToken?: string,
  userId?: string,
): Promise<CommunitySchedule> {
  const verificationMethod =
    schedule.verificationMethod === 'AI_PROOF' ? 'AI_PROOF' : 'PEER_CONFIRM';
  // 서명 토큰은 등록 요청에만 쓰고 저장되는 일정 객체에는 넣지 않습니다.
  const { proofToken, ...scheduleWithoutToken } = schedule;
  const normalized: CommunitySchedule = {
    ...scheduleWithoutToken,
    confirmations: 1,
    verificationMethod,
    status: verificationMethod === 'AI_PROOF' ? 'APPROVED' : 'PENDING',
    reportCount: 0,
    expiresAt:
      schedule.expiresAt ?? computeScheduleExpiresAt(schedule.scope, schedule.date, new Date()),
  };

  if (mode === 'supabase' && isSupabaseConfigured()) {
    if (!accessToken) {
      throw new Error('아주대학교 이메일(@ajou.ac.kr) 인증 후 일정을 등록할 수 있어요.');
    }
    const res = await callSupabaseRpc(
      'submit_community_schedule',
      {
        p_id: normalized.id,
        p_room_id: normalized.roomId,
        p_room_snapshot: normalized.roomSnapshot,
        p_category: normalized.category,
        p_organization: normalized.organization,
        p_title: normalized.title,
        p_scope: normalized.scope,
        p_date: normalized.date ?? null,
        p_day: normalized.day ?? null,
        p_start_min: normalized.startMin,
        p_end_min: normalized.endMin,
        p_creator_token: normalized.creatorToken,
        p_verification_method: verificationMethod,
        p_proof_summary: normalized.proofSummary ?? '',
        p_proof_token: proofToken ?? '',
      },
      accessToken,
    );
    if (!res.ok) {
      throw new Error(await parseRpcErrorMessage(res, '일정 등록에 실패했습니다.'));
    }
    return normalized;
  }

  if (mode === 'local-api') {
    const res = await fetch('/api/community/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...normalized, creatorUserId: userId, proofToken }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || '일정 등록에 실패했습니다.');
    }
    return (await res.json()) as CommunitySchedule;
  }

  const state = readLocalStorageState();
  writeLocalStorageState({ ...state, schedules: [normalized, ...state.schedules] });
  return normalized;
}

export async function confirmCommunitySchedule(
  scheduleId: string,
  mode: CommunityStorageMode,
  voterId: string,
  accessToken?: string,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    if (!accessToken) {
      throw new Error('아주대학교 이메일(@ajou.ac.kr) 인증 후 일정을 확인할 수 있어요.');
    }
    const res = await callSupabaseRpc(
      'confirm_community_schedule',
      { p_id: scheduleId },
      accessToken,
    );
    if (!res.ok) {
      throw new Error(await parseRpcErrorMessage(res, '일정 확인 처리에 실패했습니다.'));
    }
    return;
  }

  if (mode === 'local-api') {
    const res = await fetch('/api/community/schedules/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: scheduleId, voterId }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || '일정 확인 처리에 실패했습니다.');
    }
    return;
  }

  const state = readLocalStorageState();
  writeLocalStorageState({
    ...state,
    schedules: state.schedules.map((s) => {
      if (s.id !== scheduleId) return s;
      const nextCount = (s.confirmations ?? 1) + 1;
      const required = getRequiredConfirmations(s.scope);
      return {
        ...s,
        confirmations: nextCount,
        status: s.status === 'APPROVED' || nextCount >= required ? 'APPROVED' : 'PENDING',
      };
    }),
  });
}

export async function reportCommunitySchedule(
  scheduleId: string,
  reason: string,
  mode: CommunityStorageMode,
  reporterId: string,
  accessToken?: string,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    if (!accessToken) {
      throw new Error('아주대학교 이메일(@ajou.ac.kr) 인증 후 허위 일정을 신고할 수 있어요.');
    }
    const res = await callSupabaseRpc(
      'report_community_schedule',
      { p_id: scheduleId, p_reason: reason },
      accessToken,
    );
    if (!res.ok) {
      throw new Error(await parseRpcErrorMessage(res, '일정 신고 처리에 실패했습니다.'));
    }
    return;
  }

  if (mode === 'local-api') {
    const res = await fetch('/api/community/schedules/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: scheduleId, reporterId, reason }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || '일정 신고 처리에 실패했습니다.');
    }
    return;
  }

  const state = readLocalStorageState();
  writeLocalStorageState({
    ...state,
    schedules: state.schedules.map((s) => {
      if (s.id !== scheduleId) return s;
      const nextReports = (s.reportCount ?? 0) + 1;
      return {
        ...s,
        reportCount: nextReports,
        status: nextReports >= REPORT_HIDE_THRESHOLD ? 'HIDDEN' : s.status,
      };
    }),
  });
}

export async function deleteCommunitySchedule(
  scheduleId: string,
  creatorToken: string,
  mode: CommunityStorageMode,
  accessToken?: string,
  userId?: string,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    const res = await callSupabaseRpc(
      'delete_community_schedule',
      {
        p_id: scheduleId,
        p_token: creatorToken,
      },
      accessToken,
    );
    if (!res.ok) throw new Error('일정 삭제에 실패했습니다.');
    return;
  }

  if (mode === 'local-api') {
    const query = new URLSearchParams({ token: creatorToken });
    if (userId) query.set('userId', userId);
    const res = await fetch(
      `/api/community/schedules/${encodeURIComponent(scheduleId)}?${query.toString()}`,
      { method: 'DELETE' },
    );
    if (res.ok) return;
  }

  const state = readLocalStorageState();
  writeLocalStorageState({
    ...state,
    schedules: state.schedules.filter(
      (s) => !(s.id === scheduleId && s.creatorToken === creatorToken),
    ),
  });
}
