import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SUBMIT_LOG_STORAGE_KEY,
  checkLocalSubmitRateLimit,
  isSuspiciousText,
  recordLocalSubmit,
} from './scheduleSubmitGuard';

describe('isSuspiciousText', () => {
  it.each(['', ' 가 ', '테스트', 'TEST12', 'asdfff', 'ㅋㅋㅋ', '12344', ' 아무거나 '])(
    '장난·무의미한 입력을 거른다: "%s"',
    (text) => {
      expect(isSuspiciousText(text)).toBe(true);
    },
  );

  it.each(['소프트웨어 테스트', '연습실 대관', '1234호 모임', 'C++'])(
    '비슷해 보여도 실제 일정 이름은 통과시킨다: "%s"',
    (text) => {
      expect(isSuspiciousText(text)).toBe(false);
    },
  );
});

describe('일정 등록 횟수 제한', () => {
  const at = (h: number, m: number, s = 0, day = 25) => new Date(2026, 11, day, h, m, s);
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('등록 직후에는 남은 초를 안내하고 60초가 지나면 풀린다', () => {
    expect(checkLocalSubmitRateLimit(at(10, 0))).toBeNull();
    recordLocalSubmit(at(10, 0));
    expect(checkLocalSubmitRateLimit(at(10, 0, 15))).toContain('45초 뒤');
    expect(checkLocalSubmitRateLimit(at(10, 1))).toBeNull();
  });

  it('하루 3건을 채우면 막고 다음 날에는 새로 센다', () => {
    recordLocalSubmit(at(10, 0));
    recordLocalSubmit(at(11, 0));
    expect(checkLocalSubmitRateLimit(at(12, 0))).toBeNull();
    recordLocalSubmit(at(12, 0));
    expect(checkLocalSubmitRateLimit(at(20, 0))).toContain('하루 최대 3건');

    const nextDay = at(9, 0, 0, 26);
    expect(checkLocalSubmitRateLimit(nextDay)).toBeNull();
    recordLocalSubmit(nextDay);
    expect(JSON.parse(store.get(SUBMIT_LOG_STORAGE_KEY)!)).toEqual({
      date: '2026-12-26',
      timestamps: [nextDay.getTime()],
    });
  });

  it('저장된 기록이 깨졌거나 저장소를 못 써도 등록을 막지 않는다', () => {
    store.set(SUBMIT_LOG_STORAGE_KEY, '{깨진 값');
    expect(checkLocalSubmitRateLimit(at(10, 0))).toBeNull();
    expect(() => recordLocalSubmit(at(10, 0))).not.toThrow();

    vi.stubGlobal('localStorage', undefined);
    expect(checkLocalSubmitRateLimit(at(10, 0))).toBeNull();
    expect(() => recordLocalSubmit(at(10, 0))).not.toThrow();
  });
});
