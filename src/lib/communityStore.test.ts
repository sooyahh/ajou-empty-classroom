import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getInitialStorageMode,
  hashClientToken,
  isUsableSupabaseConfig,
  readCachedCommunityState,
  writeCachedCommunityState,
} from './communityStore';

describe('hashClientToken', () => {
  it("matches PostgreSQL encode(sha256(convert_to(token, 'UTF8')), 'hex')", async () => {
    // select encode(sha256(convert_to('abc', 'UTF8')), 'hex');
    expect(await hashClientToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('예시 주소는 서버가 연결된 것으로 보지 않는다', () => {
    expect(
      isUsableSupabaseConfig('https://your-project-id.supabase.co', 'your-supabase-anon-key'),
    ).toBe(false);
    expect(isUsableSupabaseConfig('https://abcd.supabase.co', 'real-key')).toBe(true);
    expect(isUsableSupabaseConfig(undefined, undefined)).toBe(false);
  });

  it('produces a 64-char lowercase hex digest for a UUID token', async () => {
    const hash = await hashClientToken('123e4567-e89b-12d3-a456-426614174000');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('community SWR cache & initial storage mode', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('초기 저장소 모드를 개발/배포 환경에 맞게 판별한다', () => {
    expect(getInitialStorageMode(true)).toBe('local-api');
    expect(getInitialStorageMode(false)).toBe('local-storage');
  });

  it('SWR 캐시 저장 시 만료된 제보와 숨김·만료 일정을 걸러내고 유효 항목만 복원한다', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    });

    const futureIso = new Date(Date.now() + 60 * 60_000).toISOString();
    const pastIso = new Date(Date.now() - 60 * 60_000).toISOString();
    const roomSnapshot = {
      id: 'paldal-409',
      buildingCode: 'paldal',
      buildingName: '팔달관',
      shortName: '팔',
      roomNumber: '409',
      shortCode: '팔409',
      displayName: '팔달관 409호',
      floor: 4,
      floorLabel: '4층',
    };

    writeCachedCommunityState({
      reports: [
        {
          id: 'rep-valid',
          roomId: 'paldal-409',
          reportType: 'IN_USE',
          reason: '스터디 중',
          date: '2026-12-06',
          startMin: 600,
          endMin: 660,
          createdAt: new Date().toISOString(),
          expiresAt: futureIso,
          upvotes: 1,
          reporterToken: '',
        },
        {
          id: 'rep-expired',
          roomId: 'paldal-409',
          reportType: 'LOCKED',
          reason: '만료됨',
          date: '2026-12-06',
          startMin: 500,
          endMin: 560,
          createdAt: pastIso,
          expiresAt: pastIso,
          upvotes: 1,
          reporterToken: '',
        },
      ],
      schedules: [
        {
          id: 'sch-valid',
          roomId: 'paldal-409',
          roomSnapshot,
          category: 'CLUB',
          organization: '소학회',
          title: '정기 모임',
          scope: 'ONCE',
          date: '2026-12-06',
          startMin: 720,
          endMin: 780,
          createdAt: new Date().toISOString(),
          creatorToken: '',
          status: 'APPROVED',
          expiresAt: futureIso,
        },
        {
          id: 'sch-hidden',
          roomId: 'paldal-409',
          roomSnapshot,
          category: 'CLUB',
          organization: '소학회',
          title: '숨김 일정',
          scope: 'ONCE',
          date: '2026-12-06',
          startMin: 780,
          endMin: 840,
          createdAt: new Date().toISOString(),
          creatorToken: '',
          status: 'HIDDEN',
          expiresAt: futureIso,
        },
      ],
    });

    const cached = readCachedCommunityState();
    expect(cached.reports.map((r) => r.id)).toEqual(['rep-valid']);
    expect(cached.schedules.map((s) => s.id)).toEqual(['sch-valid']);
  });
});
