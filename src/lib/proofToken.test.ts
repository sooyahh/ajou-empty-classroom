import { describe, expect, it } from 'vitest';
import {
  signProofToken,
  verifyProofToken,
  type ProofTokenPayload,
} from '../../api/verify-schedule-proof';

const SECRET = 'test-secret-value';
const NOW = 1_700_000_000_000;

const payload: ProofTokenPayload = {
  userId: 'user-1',
  roomId: 'room-1',
  scope: 'ONCE',
  when: '2026-12-10',
  startMin: 540,
  endMin: 615,
  organization: '테스트 동아리',
  title: '정기 모임',
  proofSummary: '동아리·모임 공지 AI 확인됨',
};

describe('AI 증빙 서명 토큰', () => {
  it('같은 내용이면 검증을 통과한다', () => {
    const token = signProofToken(SECRET, payload, NOW);
    expect(verifyProofToken(SECRET, token, payload, NOW + 1000)).toBe(true);
  });

  it('일정 내용이 바뀌면 거부한다', () => {
    const token = signProofToken(SECRET, payload, NOW);
    expect(verifyProofToken(SECRET, token, { ...payload, roomId: 'room-2' }, NOW)).toBe(false);
    expect(verifyProofToken(SECRET, token, { ...payload, startMin: 600 }, NOW)).toBe(false);
    expect(verifyProofToken(SECRET, token, { ...payload, proofSummary: '다른 문구' }, NOW)).toBe(
      false,
    );
  });

  it('다른 사용자는 재사용할 수 없다', () => {
    const token = signProofToken(SECRET, payload, NOW);
    expect(verifyProofToken(SECRET, token, { ...payload, userId: 'user-2' }, NOW)).toBe(false);
  });

  it('만료되면 거부한다', () => {
    const token = signProofToken(SECRET, payload, NOW);
    expect(verifyProofToken(SECRET, token, payload, NOW + 16 * 60_000)).toBe(false);
  });

  it('다른 비밀키·잘못된 형식은 거부한다', () => {
    const token = signProofToken(SECRET, payload, NOW);
    expect(verifyProofToken('other', token, payload, NOW)).toBe(false);
    expect(verifyProofToken(SECRET, 'garbage', payload, NOW)).toBe(false);
    expect(verifyProofToken(SECRET, '', payload, NOW)).toBe(false);
    expect(verifyProofToken('', token, payload, NOW)).toBe(false);
  });
});
