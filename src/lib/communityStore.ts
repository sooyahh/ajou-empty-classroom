import type { CommunitySchedule, LiveReport } from '../types/timetable';

const CLIENT_TOKEN_KEY = 'ajou_client_token_v1';
const LOCAL_STORAGE_COMMUNITY_KEY = 'ajou_community_fallback_v1';

export type CommunityStorageMode = 'supabase' | 'local-api' | 'local-storage';

export interface CommunityState {
  reports: LiveReport[];
  schedules: CommunitySchedule[];
  mode: CommunityStorageMode;
}

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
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

function readLocalStorageState(): { reports: LiveReport[]; schedules: CommunitySchedule[] } {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_COMMUNITY_KEY);
    if (!raw) return { reports: [], schedules: [] };
    const parsed = JSON.parse(raw);
    return {
      reports: filterActiveReports(Array.isArray(parsed.reports) ? parsed.reports : []),
      schedules: Array.isArray(parsed.schedules) ? parsed.schedules : [],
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

function supabaseHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY || '',
    Authorization: `Bearer ${SUPABASE_ANON_KEY || ''}`,
    // anon has no SELECT on the base tables, so inserts must not ask for the row back.
    Prefer: 'return=minimal',
  };
}

async function callSupabaseRpc(fn: string, args: Record<string, unknown>): Promise<Response> {
  return fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: supabaseHeaders(),
    body: JSON.stringify(args),
  });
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

function mapSupabaseSchedule(
  row: Record<string, unknown>,
  myHash: string | null,
  myToken: string,
): CommunitySchedule {
  const confirmations = Number(row.confirmations ?? 1);
  const status = row.status === 'APPROVED' || confirmations >= 2 ? 'APPROVED' : 'PENDING';
  return {
    id: String(row.id),
    roomId: String(row.room_id),
    roomSnapshot: row.room_snapshot as CommunitySchedule['roomSnapshot'],
    category: row.category as CommunitySchedule['category'],
    organization: String(row.organization ?? ''),
    title: String(row.title ?? ''),
    scope: row.scope === 'WEEKLY' ? 'WEEKLY' : 'ONCE',
    date: row.date ? String(row.date) : undefined,
    day: row.day ? (String(row.day) as CommunitySchedule['day']) : undefined,
    startMin: Number(row.start_min),
    endMin: Number(row.end_min),
    createdAt: String(row.created_at),
    creatorToken: resolveOwnerToken(row.creator_token_hash, myHash, myToken),
    confirmations,
    status,
  };
}

export async function fetchCommunityState(): Promise<CommunityState> {
  // 1. Supabase mode (reads go through the token-hiding *_public views)
  if (isSupabaseConfigured()) {
    const nowIso = encodeURIComponent(new Date().toISOString());
    const myToken = getClientToken();
    const [repRes, schRes, myHash] = await Promise.all([
      fetch(
        `${SUPABASE_URL}/rest/v1/live_reports_public?expires_at=gt.${nowIso}&order=created_at.desc`,
        { headers: supabaseHeaders() },
      ),
      fetch(`${SUPABASE_URL}/rest/v1/community_schedules_public?order=created_at.desc`, {
        headers: supabaseHeaders(),
      }),
      hashClientToken(myToken).catch(() => null),
    ]);
    if (repRes.ok && schRes.ok) {
      const repRows = (await repRes.json()) as Record<string, unknown>[];
      const schRows = (await schRes.json()) as Record<string, unknown>[];
      return {
        reports: repRows.map((row) => mapSupabaseReport(row, myHash, myToken)),
        schedules: schRows.map((row) => mapSupabaseSchedule(row, myHash, myToken)),
        mode: 'supabase',
      };
    }
  }

  // 2. Vite local shared file API mode
  try {
    const res = await fetch('/api/community');
    if (res.ok) {
      const data = (await res.json()) as {
        reports: LiveReport[];
        schedules: CommunitySchedule[];
      };
      return {
        reports: filterActiveReports(data.reports ?? []),
        schedules: data.schedules ?? [],
        mode: 'local-api',
      };
    }
  } catch {
    // fall through to localStorage
  }

  // 3. Static localStorage fallback
  const ls = readLocalStorageState();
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
): Promise<CommunitySchedule> {
  const normalized: CommunitySchedule = {
    ...schedule,
    confirmations: 1,
    status: 'PENDING',
  };

  if (mode === 'supabase' && isSupabaseConfigured()) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/community_schedules`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        id: normalized.id,
        room_id: normalized.roomId,
        room_snapshot: normalized.roomSnapshot,
        category: normalized.category,
        organization: normalized.organization,
        title: normalized.title,
        scope: normalized.scope,
        date: normalized.date ?? null,
        day: normalized.day ?? null,
        start_min: normalized.startMin,
        end_min: normalized.endMin,
        // created_at, confirmations, status are server-controlled defaults.
        creator_token: normalized.creatorToken,
      }),
    });
    if (!res.ok) throw new Error('일정 등록에 실패했습니다.');
    return normalized;
  }

  if (mode === 'local-api') {
    const res = await fetch('/api/community/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(normalized),
    });
    if (res.ok) return (await res.json()) as CommunitySchedule;
  }

  const state = readLocalStorageState();
  writeLocalStorageState({ ...state, schedules: [normalized, ...state.schedules] });
  return normalized;
}

export async function confirmCommunitySchedule(
  scheduleId: string,
  mode: CommunityStorageMode,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    const res = await callSupabaseRpc('confirm_community_schedule', { p_id: scheduleId });
    if (!res.ok) throw new Error('일정 확인 처리에 실패했습니다.');
    return;
  }

  if (mode === 'local-api') {
    const res = await fetch('/api/community/schedules/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: scheduleId }),
    });
    if (res.ok) return;
  }

  const state = readLocalStorageState();
  writeLocalStorageState({
    ...state,
    schedules: state.schedules.map((s) => {
      if (s.id !== scheduleId) return s;
      const nextCount = (s.confirmations ?? 1) + 1;
      return {
        ...s,
        confirmations: nextCount,
        status: nextCount >= 2 ? 'APPROVED' : 'PENDING',
      };
    }),
  });
}

export async function deleteCommunitySchedule(
  scheduleId: string,
  creatorToken: string,
  mode: CommunityStorageMode,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    const res = await callSupabaseRpc('delete_community_schedule', {
      p_id: scheduleId,
      p_token: creatorToken,
    });
    if (!res.ok) throw new Error('일정 삭제에 실패했습니다.');
    return;
  }

  if (mode === 'local-api') {
    const res = await fetch(
      `/api/community/schedules/${encodeURIComponent(scheduleId)}?token=${encodeURIComponent(creatorToken)}`,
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
