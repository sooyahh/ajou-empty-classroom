import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * 서명 토큰은 이 파일 안에 둡니다. 다른 파일을 불러오면 Vercel 배포 묶음에서
 * 빠질 수 있고, 그러면 증빙 검수 함수가 켜지자마자 죽습니다.
 *
 * 불변식: canonical 문자열 구성은 supabase/schema.sql의
 * `submit_community_schedule` 안 v_canon과 같아야 합니다.
 */
export const PROOF_TOKEN_TTL_MS = 15 * 60_000;
const PROOF_TOKEN_SEP = '\u001f';

export interface ProofTokenPayload {
  userId: string;
  roomId: string;
  scope: 'ONCE' | 'WEEKLY';
  /** ONCE면 날짜(YYYY-MM-DD), WEEKLY면 요일 키 */
  when: string;
  startMin: number;
  endMin: number;
  organization: string;
  title: string;
  proofSummary: string;
}

function buildProofCanonical(payload: ProofTokenPayload, expSec: number): string {
  return [
    payload.userId,
    payload.roomId,
    payload.scope,
    payload.when,
    String(payload.startMin),
    String(payload.endMin),
    payload.organization.trim(),
    payload.title.trim(),
    payload.proofSummary.slice(0, 160),
    String(expSec),
  ].join(PROOF_TOKEN_SEP);
}

function proofHmacHex(secret: string, canonical: string): string {
  return createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

export function signProofToken(
  secret: string,
  payload: ProofTokenPayload,
  nowMs: number = Date.now(),
): string {
  const expSec = Math.floor((nowMs + PROOF_TOKEN_TTL_MS) / 1000);
  return `${expSec}.${proofHmacHex(secret, buildProofCanonical(payload, expSec))}`;
}

export function verifyProofToken(
  secret: string,
  token: unknown,
  payload: ProofTokenPayload,
  nowMs: number = Date.now(),
): boolean {
  if (!secret || typeof token !== 'string') return false;
  const match = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(token);
  if (!match) return false;
  const expSec = Number(match[1]);
  if (expSec * 1000 <= nowMs) return false;
  const expected = Buffer.from(proofHmacHex(secret, buildProofCanonical(payload, expSec)), 'hex');
  const actual = Buffer.from(match[2], 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const MAX_BODY_BYTES = 4.5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const DEFAULT_PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const REQUEST_TIMEOUT_MS = 25_000;

const MINUTE_LIMIT = 3;
const MINUTE_WINDOW_MS = 60_000;
const DAY_LIMIT = 5;
const DAY_WINDOW_MS = 24 * 60 * 60_000;

const rateBucket = new Map<string, number[]>();

type ProofVerdict = 'APPROVED' | 'NEEDS_REVIEW' | 'REJECTED';
type ProofDocumentType = 'PORTAL_BOOKING' | 'LMS_NOTICE' | 'CLUB_NOTICE' | 'OTHER';

const DOCUMENT_TYPE_LABELS: Record<ProofDocumentType, string> = {
  PORTAL_BOOKING: '포털·공간 대관 승인서',
  LMS_NOTICE: '아주Bb·학과 공지',
  CLUB_NOTICE: '동아리·모임 공지',
  OTHER: '기타 증빙 자료',
};

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    isAuthenticDocument: { type: 'boolean' },
    matchesRoom: { type: 'boolean' },
    matchesDateTime: { type: 'boolean' },
    matchesOrganizationOrTitle: { type: 'boolean' },
    verdict: { type: 'string', enum: ['APPROVED', 'NEEDS_REVIEW', 'REJECTED'] },
    documentType: {
      type: 'string',
      enum: ['PORTAL_BOOKING', 'LMS_NOTICE', 'CLUB_NOTICE', 'OTHER'],
    },
    reason: { type: 'string' },
  },
  required: [
    'isAuthenticDocument',
    'matchesRoom',
    'matchesDateTime',
    'matchesOrganizationOrTitle',
    'verdict',
    'documentType',
    'reason',
  ],
} as const;

interface ScheduleClaim {
  roomId: string;
  roomDisplayName: string;
  roomShortCode: string;
  buildingName: string;
  category: 'CLUB' | 'MAKEUP' | 'SEMINAR';
  scope: 'ONCE' | 'WEEKLY';
  date?: string;
  day?: string;
  startMin: number;
  endMin: number;
  organization: string;
  title: string;
}

interface ParsedProofResult {
  isAuthenticDocument: boolean;
  matchesRoom: boolean;
  matchesDateTime: boolean;
  matchesOrganizationOrTitle: boolean;
  verdict: ProofVerdict;
  documentType: ProofDocumentType;
  reason: string;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function formatMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function checkRateLimit(key: string, nowMs: number): { allowed: boolean; message?: string } {
  const history = (rateBucket.get(key) ?? []).filter((ts) => nowMs - ts < DAY_WINDOW_MS);
  const recentMinuteCount = history.filter((ts) => nowMs - ts < MINUTE_WINDOW_MS).length;

  if (recentMinuteCount >= MINUTE_LIMIT) {
    rateBucket.set(key, history);
    return {
      allowed: false,
      message: '잠시 후 다시 시도해 주세요 (분당 최대 3회까지 검수할 수 있어요).',
    };
  }
  if (history.length >= DAY_LIMIT) {
    rateBucket.set(key, history);
    return {
      allowed: false,
      message: '오늘 AI 증빙 검수 한도(5회)를 모두 사용했어요. 내일 다시 이용해 주세요.',
    };
  }

  history.push(nowMs);
  rateBucket.set(key, history);
  return { allowed: true };
}

function readRawBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks: Buffer[] = [];
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        reject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (!aborted) {
        resolve(Buffer.concat(chunks).toString('utf-8'));
      }
    });

    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

/** 로컬 개발 서버에서만 true. Vercel 등 운영 환경에서는 항상 false여야 합니다. */
function isLocalDevAuthAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' && !process.env.VERCEL;
}

async function authenticateAjouCaller(
  req: IncomingMessage,
): Promise<{ email: string; userId: string } | { error: string; status: number }> {
  const authHeader = req.headers.authorization ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const token = match?.[1]?.trim() ?? '';

  if (!token) {
    return { status: 401, error: '아주대학교 이메일 인증(@ajou.ac.kr) 후 이용해 주세요.' };
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  const supabaseAnonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (supabaseUrl && supabaseAnonKey) {
    try {
      const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) {
        return {
          status: 401,
          error: '인증 세션이 만료되었어요. 아주대 이메일을 다시 인증해 주세요.',
        };
      }
      const user = (await res.json()) as { id?: string; email?: string };
      const email = (user.email ?? '').trim().toLowerCase();
      if (!email.endsWith('@ajou.ac.kr') || !user.id) {
        return { status: 403, error: '아주대학교 이메일(@ajou.ac.kr) 계정만 이용할 수 있어요.' };
      }
      return { email, userId: user.id };
    } catch {
      return { status: 502, error: '인증 서버 확인 중 오류가 발생했어요.' };
    }
  }

  // Local dev fallback (Supabase env 미설정). 운영 환경에서는 절대 허용하지 않습니다.
  if (isLocalDevAuthAllowed() && token.startsWith('local-dev-')) {
    const email = token.slice('local-dev-'.length).trim().toLowerCase();
    if (/^[^\s@]+@ajou\.ac\.kr$/.test(email)) {
      // 클라이언트(src/lib/ajouAuth.ts)의 로컬 mock userId와 같은 규칙
      const emailHash = createHash('sha256').update(email, 'utf8').digest('hex');
      return { email, userId: `local-${emailHash.slice(0, 24)}` };
    }
  }

  return { status: 401, error: '유효하지 않은 인증 정보입니다.' };
}

function buildVerificationPrompt(claim: ScheduleClaim): string {
  const whenStr =
    claim.scope === 'WEEKLY'
      ? `매주 ${claim.day ?? ''}요일 ${formatMin(claim.startMin)}~${formatMin(claim.endMin)}`
      : `${claim.date ?? ''} ${formatMin(claim.startMin)}~${formatMin(claim.endMin)}`;

  return [
    '당신은 아주대학교 강의실 대관·보강·동아리 일정 증빙 이미지를 검수하는 검증기입니다.',
    '사용자가 제출한 이미지가 아래 등록 요청 내용과 일치하는 실제 증빙 자료인지 판별하세요.',
    '',
    '[등록 요청 내용]',
    `- 강의실: ${claim.roomDisplayName} (약칭: ${claim.roomShortCode}, 건물: ${claim.buildingName})`,
    `- 일정 유형: ${claim.category} (CLUB=동아리/소학회, MAKEUP=보강/시험, SEMINAR=세미나/학생회)`,
    `- 일시: ${whenStr}`,
    `- 단체/과목명: ${claim.organization}`,
    `- 일정 제목: ${claim.title}`,
    '',
    '[판정 기준]',
    '1. isAuthenticDocument: 이미지가 대학 포털/공간대관 승인 내역, 아주Bb/LMS 공지, 학과·교수 공지 메일/문자, 동아리/학생회 공식 안내 이미지 등 실제 일정 증빙 자료인가? (무관한 사진, 셀카, 빈 화면, 장난 메모, 단순 메모장 텍스트는 false)',
    '2. matchesRoom: 이미지에 적힌 건물명/강의실 호수가 요청한 강의실(예: 팔달관 409 / 팔409 등 약칭 포함)과 일치하는가?',
    '3. matchesDateTime: 이미지에 적힌 날짜/요일 및 시간대가 요청한 일시와 대체로 일치하는가? (매주 반복의 경우 해당 요일·시간대 또는 정기 대관 내역 확인)',
    '4. matchesOrganizationOrTitle: 이미지의 단체명, 과목명, 또는 행사/보강 내용이 요청 내용과 모순되지 않는가?',
    '5. documentType: PORTAL_BOOKING(포털/대관승인), LMS_NOTICE(아주Bb/교수·학과공지), CLUB_NOTICE(동아리/학생회 공지), OTHER 중 하나',
    '6. verdict:',
    '   - APPROVED: isAuthenticDocument, matchesRoom, matchesDateTime이 모두 true인 경우',
    '   - NEEDS_REVIEW: 실제 증빙 문서는 맞으나 일부 정보(호실/시간 등)가 흐리거나 부분 확인만 되는 경우',
    '   - REJECTED: 증빙 자료가 아니거나(무관한 이미지/장난) 강의실·시간이 명백히 다른 경우',
    '7. reason: 한국어로 120자 이내의 간결한 판정 이유',
    '',
    '반드시 순수 JSON 객체만 반환하세요.',
  ].join('\n');
}

function extractTextFromInteractionResponse(data: Record<string, unknown>): string | null {
  const steps = data.steps;
  if (Array.isArray(steps)) {
    const parts: string[] = [];
    for (const step of steps) {
      if (!step || typeof step !== 'object') continue;
      const s = step as Record<string, unknown>;
      if (s.type !== 'model_output') continue;
      const content = s.content;
      if (!Array.isArray(content)) continue;
      for (const item of content) {
        if (!item || typeof item !== 'object') continue;
        const p = item as Record<string, unknown>;
        if (p.type === 'text' && typeof p.text === 'string') {
          parts.push(p.text);
        }
      }
    }
    if (parts.length > 0) return parts.join('');
  }

  const outputs = data.outputs;
  if (Array.isArray(outputs)) {
    const parts: string[] = [];
    for (const item of outputs) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      if (p.type === 'text' && typeof p.text === 'string') {
        parts.push(p.text);
      }
    }
    if (parts.length > 0) return parts.join('');
  }

  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text;
  }
  return null;
}

function sanitizeProofResult(raw: unknown): ParsedProofResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const isAuthenticDocument = Boolean(obj.isAuthenticDocument);
  const matchesRoom = Boolean(obj.matchesRoom);
  const matchesDateTime = Boolean(obj.matchesDateTime);
  const matchesOrganizationOrTitle = Boolean(obj.matchesOrganizationOrTitle);

  const docTypeRaw = String(obj.documentType ?? 'OTHER').toUpperCase();
  const documentType: ProofDocumentType =
    docTypeRaw === 'PORTAL_BOOKING' ||
    docTypeRaw === 'LMS_NOTICE' ||
    docTypeRaw === 'CLUB_NOTICE' ||
    docTypeRaw === 'OTHER'
      ? docTypeRaw
      : 'OTHER';

  // Server-side sanity enforcement
  let verdict: ProofVerdict;
  if (isAuthenticDocument && matchesRoom && matchesDateTime) {
    verdict = 'APPROVED';
  } else if (isAuthenticDocument) {
    verdict = 'NEEDS_REVIEW';
  } else {
    verdict = 'REJECTED';
  }

  const rawReason = typeof obj.reason === 'string' ? obj.reason.trim().replace(/\s+/g, ' ') : '';
  const reason = rawReason.slice(0, 120) || '증빙 이미지 판독 결과를 확인해 주세요.';

  return {
    isAuthenticDocument,
    matchesRoom,
    matchesDateTime,
    matchesOrganizationOrTitle,
    verdict,
    documentType,
    reason,
  };
}

async function callGeminiInteraction(params: {
  apiKey: string;
  model: string;
  prompt: string;
  cleanBase64: string;
  mimeType: string;
  signal: AbortSignal;
  useStructuredFormat: boolean;
}): Promise<Response> {
  const payload: Record<string, unknown> = {
    model: params.model,
    store: false,
    input: [
      { type: 'text', text: params.prompt },
      { type: 'image', data: params.cleanBase64, mime_type: params.mimeType },
    ],
  };

  if (params.useStructuredFormat) {
    payload.generation_config = { thinking_level: 'low' };
    payload.response_format = [
      {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA,
      },
    ];
  }

  return fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    signal: params.signal,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': params.apiKey,
      'Api-Revision': '2026-05-20',
    },
    body: JSON.stringify(payload),
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'POST 요청만 지원합니다.' });
    return;
  }

  const auth = await authenticateAjouCaller(req);
  if ('error' in auth) {
    sendJson(res, auth.status, { error: auth.error });
    return;
  }

  let rawBodyText = '';
  try {
    rawBodyText = await readRawBody(req, MAX_BODY_BYTES);
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      sendJson(res, 413, { error: '이미지 용량이 너무 큽니다. 4MB 이하 이미지를 올려 주세요.' });
      return;
    }
    sendJson(res, 400, { error: '요청 본문을 읽지 못했습니다.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBodyText) as Record<string, unknown>;
  } catch {
    sendJson(res, 400, { error: '올바른 JSON 형식이 아닙니다.' });
    return;
  }

  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
  const rawSchedule = body.schedule as Partial<ScheduleClaim> | undefined;

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    sendJson(res, 400, { error: 'JPG, PNG, WEBP 형식의 이미지 파일만 지원합니다.' });
    return;
  }

  const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  if (!cleanBase64 || cleanBase64.length > MAX_BODY_BYTES) {
    sendJson(res, 400, { error: '이미지 데이터가 비어 있거나 너무 큽니다.' });
    return;
  }

  if (
    !rawSchedule ||
    typeof rawSchedule.roomId !== 'string' ||
    !rawSchedule.roomId ||
    typeof rawSchedule.roomDisplayName !== 'string' ||
    typeof rawSchedule.organization !== 'string' ||
    typeof rawSchedule.title !== 'string' ||
    typeof rawSchedule.startMin !== 'number' ||
    typeof rawSchedule.endMin !== 'number'
  ) {
    sendJson(res, 400, { error: '일정 정보가 올바르지 않습니다.' });
    return;
  }

  const claim: ScheduleClaim = {
    roomId: rawSchedule.roomId,
    roomDisplayName: rawSchedule.roomDisplayName,
    roomShortCode: String(rawSchedule.roomShortCode ?? ''),
    buildingName: String(rawSchedule.buildingName ?? ''),
    category:
      rawSchedule.category === 'MAKEUP' || rawSchedule.category === 'SEMINAR'
        ? rawSchedule.category
        : 'CLUB',
    scope: rawSchedule.scope === 'WEEKLY' ? 'WEEKLY' : 'ONCE',
    date: typeof rawSchedule.date === 'string' ? rawSchedule.date : undefined,
    day: typeof rawSchedule.day === 'string' ? rawSchedule.day : undefined,
    startMin: rawSchedule.startMin,
    endMin: rawSchedule.endMin,
    organization: rawSchedule.organization.trim(),
    title: rawSchedule.title.trim(),
  };

  // 운영(Supabase) 모드에서는 서명 비밀키가 없으면 AI 승인 토큰을 만들 수 없으므로 미리 막습니다.
  const signingSecret = (process.env.PROOF_SIGNING_SECRET ?? '').trim();
  const supabaseConfigured = Boolean(
    (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL) &&
    (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY),
  );
  if (!signingSecret && supabaseConfigured) {
    sendJson(res, 503, {
      code: 'MISSING_SIGNING_SECRET',
      error: '서버에 PROOF_SIGNING_SECRET이 설정되지 않아 AI 증빙 검수를 실행할 수 없습니다.',
    });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    sendJson(res, 503, {
      code: 'MISSING_API_KEY',
      error: '서버에 GEMINI_API_KEY가 설정되지 않아 AI 증빙 검수를 실행할 수 없습니다.',
    });
    return;
  }

  const rateResult = checkRateLimit(auth.email, Date.now());
  if (!rateResult.allowed) {
    sendJson(res, 429, { error: rateResult.message });
    return;
  }

  const prompt = buildVerificationPrompt(claim);
  const primaryModel = (process.env.GEMINI_VISION_MODEL ?? '').trim() || DEFAULT_PRIMARY_MODEL;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let geminiRes = await callGeminiInteraction({
      apiKey,
      model: primaryModel,
      prompt,
      cleanBase64,
      mimeType,
      signal: controller.signal,
      useStructuredFormat: true,
    });

    if (!geminiRes.ok && geminiRes.status === 400) {
      geminiRes = await callGeminiInteraction({
        apiKey,
        model: primaryModel,
        prompt,
        cleanBase64,
        mimeType,
        signal: controller.signal,
        useStructuredFormat: false,
      });
    }

    if (
      !geminiRes.ok &&
      (geminiRes.status === 404 || geminiRes.status === 429 || geminiRes.status === 503) &&
      primaryModel !== FALLBACK_MODEL
    ) {
      geminiRes = await callGeminiInteraction({
        apiKey,
        model: FALLBACK_MODEL,
        prompt,
        cleanBase64,
        mimeType,
        signal: controller.signal,
        useStructuredFormat: true,
      });
      if (!geminiRes.ok && geminiRes.status === 400) {
        geminiRes = await callGeminiInteraction({
          apiKey,
          model: FALLBACK_MODEL,
          prompt,
          cleanBase64,
          mimeType,
          signal: controller.signal,
          useStructuredFormat: false,
        });
      }
    }

    if (!geminiRes.ok) {
      sendJson(res, 502, {
        error: `AI 증빙 검수 중 응답 오류가 발생했어요 (HTTP ${geminiRes.status}).`,
      });
      return;
    }

    const geminiJson = (await geminiRes.json()) as Record<string, unknown>;
    const rawText = extractTextFromInteractionResponse(geminiJson);
    if (!rawText) {
      sendJson(res, 502, {
        error: 'AI 증빙 검수 결과를 해석하지 못했어요. 다른 캡처 이미지로 시도해 주세요.',
      });
      return;
    }

    const cleanedJsonText = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    const firstBrace = cleanedJsonText.indexOf('{');
    const lastBrace = cleanedJsonText.lastIndexOf('}');
    const jsonCandidate =
      firstBrace !== -1 && lastBrace > firstBrace
        ? cleanedJsonText.slice(firstBrace, lastBrace + 1)
        : cleanedJsonText;

    const parsed = sanitizeProofResult(JSON.parse(jsonCandidate));
    if (!parsed) {
      sendJson(res, 502, {
        error: 'AI 증빙 검수 형식이 올바르지 않아요. 다시 시도해 주세요.',
      });
      return;
    }

    const docLabel = DOCUMENT_TYPE_LABELS[parsed.documentType];
    const proofSummary =
      parsed.verdict === 'APPROVED'
        ? `${docLabel} AI 확인됨`
        : parsed.verdict === 'NEEDS_REVIEW'
          ? `${docLabel} (추가 확인 필요)`
          : '';

    // APPROVED일 때만 서명 토큰 발급. 일정 등록 시 DB가 이 토큰을 검증합니다.
    const proofToken =
      parsed.verdict === 'APPROVED' && signingSecret
        ? signProofToken(signingSecret, {
            userId: auth.userId,
            roomId: claim.roomId,
            scope: claim.scope,
            when: (claim.scope === 'WEEKLY' ? claim.day : claim.date) ?? '',
            startMin: claim.startMin,
            endMin: claim.endMin,
            organization: claim.organization,
            title: claim.title,
            proofSummary,
          })
        : '';

    sendJson(res, 200, {
      verified: parsed.verdict === 'APPROVED',
      proofToken,
      verdict: parsed.verdict,
      documentType: parsed.documentType,
      reason: parsed.reason,
      proofSummary,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      sendJson(res, 504, {
        error: 'AI 증빙 검수 시간이 초과되었어요. 더 선명하거나 작은 이미지로 다시 시도해 주세요.',
      });
      return;
    }
    sendJson(res, 500, { error: 'AI 증빙 검수 중 예기치 않은 오류가 발생했어요.' });
  } finally {
    clearTimeout(timeoutId);
  }
}
