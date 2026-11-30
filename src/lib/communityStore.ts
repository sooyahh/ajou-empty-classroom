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
    Prefer: 'return=representation',
  };
}

function mapSupabaseReport(row: Record<string, unknown>): LiveReport {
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
    reporterToken: String(row.reporter_token ?? ''),
  };
}

function mapSupabaseSchedule(row: Record<string, unknown>): CommunitySchedule {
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
    creatorToken: String(row.creator_token ?? ''),
  };
}

export async function fetchCommunityState(): Promise<CommunityState> {
  // 1. Supabase mode
  if (isSupabaseConfigured()) {
    const nowIso = encodeURIComponent(new Date().toISOString());
    const [repRes, schRes] = await Promise.all([
      fetch(
        `${SUPABASE_URL}/rest/v1/live_reports?expires_at=gt.${nowIso}&order=created_at.desc`,
        { headers: supabaseHeaders() },
      ),
      fetch(`${SUPABASE_URL}/rest/v1/community_schedules?order=created_at.desc`, {
        headers: supabaseHeaders(),
      }),
    ]);
    if (repRes.ok && schRes.ok) {
      const repRows = (await repRes.json()) as Record<string, unknown>[];
      const schRows = (await schRes.json()) as Record<string, unknown>[];
      return {
        reports: repRows.map(mapSupabaseReport),
        schedules: schRows.map(mapSupabaseSchedule),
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
        created_at: report.createdAt,
        expires_at: report.expiresAt,
        upvotes: report.upvotes,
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
  currentUpvotes: number,
  mode: CommunityStorageMode,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    await fetch(`${SUPABASE_URL}/rest/v1/live_reports?id=eq.${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      headers: supabaseHeaders(),
      body: JSON.stringify({ upvotes: currentUpvotes + 1 }),
    });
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
    reports: state.reports.map((r) =>
      r.id === reportId ? { ...r, upvotes: r.upvotes + 1 } : r,
    ),
  });
}

export async function deleteLiveReport(
  reportId: string,
  reporterToken: string,
  mode: CommunityStorageMode,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    await fetch(
      `${SUPABASE_URL}/rest/v1/live_reports?id=eq.${encodeURIComponent(reportId)}&reporter_token=eq.${encodeURIComponent(reporterToken)}`,
      { method: 'DELETE', headers: supabaseHeaders() },
    );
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
    reports: state.reports.filter((r) => r.id !== reportId),
  });
}

export async function submitCommunitySchedule(
  schedule: CommunitySchedule,
  mode: CommunityStorageMode,
): Promise<CommunitySchedule> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/community_schedules`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        id: schedule.id,
        room_id: schedule.roomId,
        room_snapshot: schedule.roomSnapshot,
        category: schedule.category,
        organization: schedule.organization,
        title: schedule.title,
        scope: schedule.scope,
        date: schedule.date ?? null,
        day: schedule.day ?? null,
        start_min: schedule.startMin,
        end_min: schedule.endMin,
        created_at: schedule.createdAt,
        creator_token: schedule.creatorToken,
      }),
    });
    if (!res.ok) throw new Error('일정 등록에 실패했습니다.');
    return schedule;
  }

  if (mode === 'local-api') {
    const res = await fetch('/api/community/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(schedule),
    });
    if (res.ok) return schedule;
  }

  const state = readLocalStorageState();
  writeLocalStorageState({ ...state, schedules: [schedule, ...state.schedules] });
  return schedule;
}

export async function deleteCommunitySchedule(
  scheduleId: string,
  creatorToken: string,
  mode: CommunityStorageMode,
): Promise<void> {
  if (mode === 'supabase' && isSupabaseConfigured()) {
    await fetch(
      `${SUPABASE_URL}/rest/v1/community_schedules?id=eq.${encodeURIComponent(scheduleId)}&creator_token=eq.${encodeURIComponent(creatorToken)}`,
      { method: 'DELETE', headers: supabaseHeaders() },
    );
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
    schedules: state.schedules.filter((s) => s.id !== scheduleId),
  });
}
