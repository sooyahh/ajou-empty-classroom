import { hashClientToken, isSupabaseConfigured } from './communityStore';

const AJOU_SESSION_STORAGE_KEY = 'ajou_auth_session_v1';
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export interface AjouAuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userId: string;
  email: string;
  isLocalMock?: boolean;
}

/** 수파베이스 메일 템플릿이 보내는 숫자 코드 길이. */
export const AJOU_OTP_LENGTH = 8;

export function isAjouEmail(email: string): boolean {
  return /^[^\s@]+@ajou\.ac\.kr$/i.test(email.trim());
}

export function isAjouOtpCode(code: string): boolean {
  return new RegExp(`^\\d{${AJOU_OTP_LENGTH}}$`).test(code.trim());
}

function normalizeAjouEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function maskAjouEmail(email: string): string {
  const normalized = normalizeAjouEmail(email);
  const [local, domain] = normalized.split('@');
  if (!local || !domain) return normalized;
  if (local.length <= 2) return `${local[0] ?? '*'}*@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

function loadAjouSession(): AjouAuthSession | null {
  try {
    const raw = localStorage.getItem(AJOU_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AjouAuthSession>;
    if (
      typeof parsed.accessToken !== 'string' ||
      typeof parsed.userId !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }
    if (!isAjouEmail(parsed.email)) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : '',
      expiresAt: parsed.expiresAt,
      userId: parsed.userId,
      email: normalizeAjouEmail(parsed.email),
      isLocalMock: Boolean(parsed.isLocalMock),
    };
  } catch {
    return null;
  }
}

function saveAjouSession(session: AjouAuthSession): void {
  try {
    localStorage.setItem(AJOU_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota errors
  }
}

export function signOutAjou(): void {
  try {
    localStorage.removeItem(AJOU_SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function supabaseAuthHeaders(accessToken?: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY || '',
    Authorization: `Bearer ${accessToken || SUPABASE_ANON_KEY || ''}`,
  };
}

function parseSupabaseAuthError(status: number, bodyText: string, fallback: string): string {
  if (status === 429) {
    return '잠시 후 다시 시도해 주세요 (인증 요청 횟수 제한).';
  }
  try {
    const parsed = JSON.parse(bodyText) as {
      msg?: string;
      message?: string;
      error_description?: string;
    };
    const msg = (parsed.msg || parsed.message || parsed.error_description || '').toLowerCase();
    if (msg.includes('rate limit')) {
      return '인증 메일 발송 한도에 도달했어요. 잠시 후 다시 시도해 주세요.';
    }
    if (msg.includes('expired') || msg.includes('invalid') || msg.includes('token')) {
      return '인증코드가 올바르지 않거나 만료되었어요. 다시 확인해 주세요.';
    }
  } catch {
    // ignore parse failure
  }
  return fallback;
}

export async function getValidAjouSession(): Promise<AjouAuthSession | null> {
  const current = loadAjouSession();
  if (!current) return null;
  if (current.isLocalMock) return current;
  if (current.expiresAt > Date.now() + 60_000) return current;

  if (!isSupabaseConfigured() || !current.refreshToken) {
    signOutAjou();
    return null;
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: supabaseAuthHeaders(),
      body: JSON.stringify({ refresh_token: current.refreshToken }),
      signal: controller.signal,
    });
    if (!res.ok) {
      signOutAjou();
      return null;
    }
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      user?: { id?: string; email?: string };
    };
    if (
      !data.access_token ||
      !data.user?.id ||
      !data.user?.email ||
      !isAjouEmail(data.user.email)
    ) {
      signOutAjou();
      return null;
    }
    const refreshed: AjouAuthSession = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || current.refreshToken,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
      userId: data.user.id,
      email: normalizeAjouEmail(data.user.email),
    };
    saveAjouSession(refreshed);
    return refreshed;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function sendAjouOtp(email: string): Promise<{ isLocalMock: boolean }> {
  const normalized = normalizeAjouEmail(email);
  if (!isAjouEmail(normalized)) {
    throw new Error('아주대학교 이메일(@ajou.ac.kr)만 인증할 수 있어요.');
  }

  if (!isSupabaseConfigured()) {
    return { isLocalMock: true };
  }

  const res = await fetch(`${SUPABASE_URL}/auth/v1/otp`, {
    method: 'POST',
    headers: supabaseAuthHeaders(),
    body: JSON.stringify({
      email: normalized,
      create_user: true,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(
      parseSupabaseAuthError(
        res.status,
        text,
        '인증코드 발송에 실패했어요. 메일 주소를 확인해 주세요.',
      ),
    );
  }

  return { isLocalMock: false };
}

export async function verifyAjouOtp(email: string, code: string): Promise<AjouAuthSession> {
  const normalized = normalizeAjouEmail(email);
  const cleanCode = code.trim();

  if (!isAjouEmail(normalized)) {
    throw new Error('아주대학교 이메일(@ajou.ac.kr)만 인증할 수 있어요.');
  }
  if (!isAjouOtpCode(cleanCode)) {
    throw new Error(`이메일로 받은 ${AJOU_OTP_LENGTH}자리 숫자 코드를 입력해 주세요.`);
  }

  if (!isSupabaseConfigured()) {
    const emailHash = await hashClientToken(normalized);
    const localSession: AjouAuthSession = {
      accessToken: `local-dev-${normalized}`,
      refreshToken: '',
      expiresAt: Date.now() + 7 * 24 * 60 * 60_000,
      userId: `local-${emailHash.slice(0, 24)}`,
      email: normalized,
      isLocalMock: true,
    };
    saveAjouSession(localSession);
    return localSession;
  }

  const res = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
    method: 'POST',
    headers: supabaseAuthHeaders(),
    body: JSON.stringify({
      email: normalized,
      token: cleanCode,
      type: 'email',
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(
      parseSupabaseAuthError(res.status, text, '인증코드 확인에 실패했어요. 다시 시도해 주세요.'),
    );
  }

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    user?: { id?: string; email?: string };
  };

  if (!data.access_token || !data.user?.id || !data.user?.email || !isAjouEmail(data.user.email)) {
    throw new Error('아주대 계정 인증 정보를 확인할 수 없어요.');
  }

  const session: AjouAuthSession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || '',
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    userId: data.user.id,
    email: normalizeAjouEmail(data.user.email),
  };
  saveAjouSession(session);
  return session;
}
