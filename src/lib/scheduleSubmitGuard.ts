import { formatDateYmd } from './availability';

/** 일정 등록 전에 이 기기에서 먼저 거르는 가벼운 도배 방지 규칙입니다. */
export const SUBMIT_LOG_STORAGE_KEY = 'ajou_schedule_submit_log_v1';
const SUBMIT_COOLDOWN_MS = 60_000;
const SUBMIT_DAILY_LIMIT = 3;
const SPAM_PATTERNS = [
  /^테스트+$/i,
  /^test\d*$/i,
  /^asdf+$/i,
  /^qwer+$/i,
  /^[ㄱ-ㅎㅏ-ㅣ]{2,}$/,
  /^1234+$/,
  /^(임시|아무거나|연습|장난)$/,
];

export function isSuspiciousText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return true;
  return SPAM_PATTERNS.some((re) => re.test(trimmed));
}

/** 오늘 등록한 시각 목록. 저장소를 못 읽으면 예외를 그대로 던지므로 호출부에서 처리합니다. */
function readTodaySubmits(todayYmd: string): number[] {
  const raw = localStorage.getItem(SUBMIT_LOG_STORAGE_KEY);
  const parsed = raw ? (JSON.parse(raw) as { date?: string; timestamps?: number[] }) : {};
  return parsed.date === todayYmd && Array.isArray(parsed.timestamps)
    ? parsed.timestamps.filter((ts) => typeof ts === 'number')
    : [];
}

/** 지금 등록할 수 없으면 안내 문구를, 등록할 수 있으면 null을 돌려줍니다. */
export function checkLocalSubmitRateLimit(nowDate: Date): string | null {
  try {
    const timestamps = readTodaySubmits(formatDateYmd(nowDate));
    if (timestamps.length >= SUBMIT_DAILY_LIMIT) {
      return `하루 최대 ${SUBMIT_DAILY_LIMIT}건까지만 등록할 수 있어요.`;
    }
    const lastTs = timestamps[timestamps.length - 1];
    if (lastTs && nowDate.getTime() - lastTs < SUBMIT_COOLDOWN_MS) {
      const waitSec = Math.ceil((SUBMIT_COOLDOWN_MS - (nowDate.getTime() - lastTs)) / 1000);
      return `잠시 후 다시 시도해 주세요 (${waitSec}초 뒤 등록 가능).`;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function recordLocalSubmit(nowDate: Date): void {
  try {
    const todayYmd = formatDateYmd(nowDate);
    const timestamps = [...readTodaySubmits(todayYmd), nowDate.getTime()];
    localStorage.setItem(SUBMIT_LOG_STORAGE_KEY, JSON.stringify({ date: todayYmd, timestamps }));
  } catch {
    // ignore storage errors
  }
}
