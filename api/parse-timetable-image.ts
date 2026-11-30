import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY_BYTES = 4.5 * 1024 * 1024; // 4.5MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_DAYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const DEFAULT_PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const REQUEST_TIMEOUT_MS = 25_000;

const MINUTE_LIMIT = 3;
const MINUTE_WINDOW_MS = 60_000;
const DAY_LIMIT = 10;
const DAY_WINDOW_MS = 24 * 60 * 60_000;

const rateBucket = new Map<string, number[]>();

const TIMETABLE_PROMPT = [
  '당신은 한국 대학교 시간표(특히 에브리타임) 스크린샷을 구조화 JSON으로 추출하는 파서입니다.',
  '이미지에서 주간 시간표 격자 안의 모든 유채색/등록된 수업 및 일정 블록을 하나씩 빠짐없이 추출하세요.',
  '규칙:',
  '1. 같은 과목이 월·수 등 여러 요일에 있으면 요일별로 각각 별도 블록 항목으로 반환하세요.',
  '2. 에브리타임 좌측 시간 축은 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9처럼 정오(12) 이후 오후 시간을 1~9로 표기합니다.',
  '   반드시 24시간제 HH:MM 문자열(예: "09:00", "13:30", "18:00")로 변환하세요.',
  '   예: 12와 1에 걸치는 C교시는 "12:00"~"13:15", 1과 2 사이는 "13:30"~"14:45"입니다.',
  '3. 칸 안의 첫 줄 과목/일정명은 titleText에 그대로 적으세요(말줄임으로 잘려 있으면 보이는 글자 그대로).',
  '4. 강의실 표기(예: 팔409, 연암104, 다B106, 원천관301 등)는 roomText에, 없으면 ""을 넣으세요.',
  '5. 교수명이 적혀 있으면 professorText에, 없으면 ""을 넣으세요.',
  '6. 휴대폰 상단 상태바(시간/배터리), 하단 네비게이션 바, 광고 배너는 무시하세요.',
  '7. 시간표 격자가 전혀 보이지 않는 이미지라면 isTimetable을 false로, blocks를 []로 반환하세요.',
  '8. 반드시 설명 없이 {"isTimetable": boolean, "blocks": [{"day":"mon|tue|wed|thu|fri|sat|sun","startTime":"HH:MM","endTime":"HH:MM","titleText":"","roomText":"","professorText":""}]} 형식의 순수 JSON 객체만 출력하세요.',
].join('\n');

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    isTimetable: { type: 'boolean' },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          day: {
            type: 'string',
            enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
          },
          startTime: { type: 'string' },
          endTime: { type: 'string' },
          titleText: { type: 'string' },
          roomText: { type: 'string' },
          professorText: { type: 'string' },
        },
        required: ['day', 'startTime', 'endTime', 'titleText', 'roomText', 'professorText'],
      },
    },
  },
  required: ['isTimetable', 'blocks'],
} as const;

interface ParsedBlockPayload {
  day: string;
  startTime: string;
  endTime: string;
  titleText: string;
  roomText: string;
  professorText: string;
}

interface ParsedGeminiPayload {
  isTimetable: boolean;
  blocks: ParsedBlockPayload[];
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(key: string, nowMs: number): { allowed: boolean; message?: string } {
  const history = (rateBucket.get(key) ?? []).filter((ts) => nowMs - ts < DAY_WINDOW_MS);
  const recentMinuteCount = history.filter((ts) => nowMs - ts < MINUTE_WINDOW_MS).length;

  if (recentMinuteCount >= MINUTE_LIMIT) {
    rateBucket.set(key, history);
    return {
      allowed: false,
      message: '잠시 후 다시 시도해 주세요 (분당 최대 3회까지 분석할 수 있어요).',
    };
  }
  if (history.length >= DAY_LIMIT) {
    rateBucket.set(key, history);
    return {
      allowed: false,
      message: '오늘 이미지 분석 한도(10회)를 모두 사용했어요. 내일 다시 이용해 주세요.',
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
    if (parts.length > 0) {
      return parts.join('');
    }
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
    if (parts.length > 0) {
      return parts.join('');
    }
  }

  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text;
  }
  return null;
}

function summarizeGeminiError(status: number, errText: string): string {
  if (status === 401 || status === 403) {
    return `Gemini API 키가 유효하지 않거나 접근 권한이 없습니다 (HTTP ${status}).`;
  }
  if (status === 429) {
    return 'AI 분석 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요 (HTTP 429).';
  }
  let detail = '';
  try {
    const parsed = JSON.parse(errText) as { error?: { message?: string } };
    if (typeof parsed?.error?.message === 'string') {
      detail = parsed.error.message.trim();
    }
  } catch {
    detail = errText.trim();
  }
  const shortDetail = detail.replace(/\s+/g, ' ').slice(0, 140);
  if (shortDetail) {
    return `AI 응답 오류가 발생했습니다 (HTTP ${status}: ${shortDetail}).`;
  }
  return `시간표 이미지를 분석하는 중 AI 응답 오류가 발생했습니다 (HTTP ${status}).`;
}

async function callGeminiInteraction(params: {
  apiKey: string;
  model: string;
  cleanBase64: string;
  mimeType: string;
  signal: AbortSignal;
  useStructuredFormat: boolean;
}): Promise<Response> {
  const payload: Record<string, unknown> = {
    model: params.model,
    store: false,
    input: [
      { type: 'text', text: TIMETABLE_PROMPT },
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

function sanitizeParsedPayload(raw: unknown): ParsedGeminiPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const isTimetable = Boolean(obj.isTimetable);
  if (!isTimetable) {
    return { isTimetable: false, blocks: [] };
  }
  const rawBlocks = Array.isArray(obj.blocks) ? obj.blocks : [];
  const blocks: ParsedBlockPayload[] = [];
  for (const item of rawBlocks) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const day = String(b.day ?? '')
      .trim()
      .toLowerCase();
    const startTime = String(b.startTime ?? '').trim();
    const endTime = String(b.endTime ?? '').trim();
    const titleText = String(b.titleText ?? '').trim();
    const roomText = String(b.roomText ?? '').trim();
    const professorText = String(b.professorText ?? '').trim();
    if (!VALID_DAYS.has(day) || !startTime || !endTime || !titleText) continue;
    blocks.push({ day, startTime, endTime, titleText, roomText, professorText });
  }
  return { isTimetable: true, blocks };
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if ((req.method ?? 'GET').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'POST 요청만 지원합니다.' });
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
  const clientToken = typeof body.clientToken === 'string' ? body.clientToken.trim() : '';

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    sendJson(res, 400, { error: 'JPG, PNG, WEBP 형식의 이미지 파일만 지원합니다.' });
    return;
  }
  if (clientToken.length < 16 || clientToken.length > 128) {
    sendJson(res, 400, { error: '유효하지 않은 클라이언트 토큰입니다.' });
    return;
  }

  const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  if (!cleanBase64 || cleanBase64.length > MAX_BODY_BYTES) {
    sendJson(res, 400, { error: '이미지 데이터가 비어 있거나 너무 큽니다.' });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    sendJson(res, 503, {
      code: 'MISSING_API_KEY',
      error: '서버에 GEMINI_API_KEY가 설정되지 않아 이미지 분석을 실행할 수 없습니다.',
    });
    return;
  }

  const rateKey = `${getClientIp(req)}:${clientToken}`;
  const rateResult = checkRateLimit(rateKey, Date.now());
  if (!rateResult.allowed) {
    sendJson(res, 429, { error: rateResult.message });
    return;
  }

  const primaryModel = (process.env.GEMINI_VISION_MODEL ?? '').trim() || DEFAULT_PRIMARY_MODEL;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let geminiRes = await callGeminiInteraction({
      apiKey,
      model: primaryModel,
      cleanBase64,
      mimeType,
      signal: controller.signal,
      useStructuredFormat: true,
    });

    if (!geminiRes.ok && geminiRes.status === 400) {
      const firstErrText = await geminiRes.text().catch(() => '');
      console.warn(
        '[parse-timetable-image] Structured request 400, retrying without response_format:',
        firstErrText,
      );
      geminiRes = await callGeminiInteraction({
        apiKey,
        model: primaryModel,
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
      const prevErrText = await geminiRes.text().catch(() => '');
      console.warn(
        `[parse-timetable-image] Model ${primaryModel} returned ${geminiRes.status}, falling back to ${FALLBACK_MODEL}:`,
        prevErrText,
      );
      geminiRes = await callGeminiInteraction({
        apiKey,
        model: FALLBACK_MODEL,
        cleanBase64,
        mimeType,
        signal: controller.signal,
        useStructuredFormat: true,
      });
      if (!geminiRes.ok && geminiRes.status === 400) {
        geminiRes = await callGeminiInteraction({
          apiKey,
          model: FALLBACK_MODEL,
          cleanBase64,
          mimeType,
          signal: controller.signal,
          useStructuredFormat: false,
        });
      }
    }

    if (!geminiRes.ok) {
      const errText = await geminiRes.text().catch(() => '');
      console.error('[parse-timetable-image] Gemini API error:', geminiRes.status, errText);
      sendJson(res, 502, {
        error: summarizeGeminiError(geminiRes.status, errText),
      });
      return;
    }

    const geminiJson = (await geminiRes.json()) as Record<string, unknown>;
    const rawText = extractTextFromInteractionResponse(geminiJson);
    if (!rawText) {
      sendJson(res, 502, {
        error: '시간표 분석 결과를 해석하지 못했습니다. 다른 캡처 이미지로 시도해 주세요.',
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
    const parsed = sanitizeParsedPayload(JSON.parse(jsonCandidate));
    if (!parsed) {
      sendJson(res, 502, {
        error: '시간표 분석 형식이 올바르지 않습니다. 다시 시도해 주세요.',
      });
      return;
    }

    sendJson(res, 200, parsed);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      sendJson(res, 504, {
        error: '이미지 분석 시간이 초과되었습니다. 더 선명하거나 작은 이미지로 다시 시도해 주세요.',
      });
      return;
    }
    console.error('[parse-timetable-image] Unexpected error:', err);
    sendJson(res, 500, { error: '이미지 분석 중 예기치 않은 오류가 발생했습니다.' });
  } finally {
    clearTimeout(timeoutId);
  }
}
