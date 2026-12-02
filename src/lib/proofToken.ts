import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * AI 증빙 검수 통과 서명 토큰.
 *
 * `/api/verify-schedule-proof`가 APPROVED 판정을 내릴 때 발급하고,
 * Supabase `submit_community_schedule` RPC(및 로컬 개발 미들웨어)가 검증합니다.
 * 토큰은 "이 사용자가 이 내용의 일정으로 AI 검수를 통과했다"는 사실에 묶여 있어,
 * 다른 일정 내용이나 다른 사용자에게는 재사용할 수 없습니다.
 *
 * 이 파일은 `api/` 밖에 둡니다. `api` 안에서 이름이 `_`로 시작하면 Vercel이
 * 배포 묶음에서 빼서, 증빙 검수 함수가 켜지자마자 죽습니다.
 *
 * 불변식: 아래 canonical 문자열 구성은 supabase/schema.sql의
 * `submit_community_schedule` 안의 v_canon 구성과 정확히 같아야 합니다.
 */

export const PROOF_TOKEN_TTL_MS = 15 * 60_000;
const SEP = '\u001f';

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

function buildCanonical(p: ProofTokenPayload, expSec: number): string {
  return [
    p.userId,
    p.roomId,
    p.scope,
    p.when,
    String(p.startMin),
    String(p.endMin),
    p.organization.trim(),
    p.title.trim(),
    p.proofSummary.slice(0, 160),
    String(expSec),
  ].join(SEP);
}

function hmacHex(secret: string, canonical: string): string {
  return createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

export function signProofToken(
  secret: string,
  payload: ProofTokenPayload,
  nowMs: number = Date.now(),
): string {
  const expSec = Math.floor((nowMs + PROOF_TOKEN_TTL_MS) / 1000);
  return `${expSec}.${hmacHex(secret, buildCanonical(payload, expSec))}`;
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
  const expected = Buffer.from(hmacHex(secret, buildCanonical(payload, expSec)), 'hex');
  const actual = Buffer.from(match[2], 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
