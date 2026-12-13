import { describe, expect, it } from 'vitest';
import {
  evaluateRoomPolicies,
  getBuildingBadgePolicy,
  getBuildingScopePolicies,
  getCampusWideInfoPolicies,
  type PolicyEvalContext,
} from './roomPolicy';
import type { ExamPeriod, RoomAccessPolicy } from '../types/timetable';

const BASE_CTX: PolicyEvalContext = {
  dateYmd: '2026-10-15',
  day: 'thu',
  queryMin: 14 * 60, // 14:00
  activeExamPeriod: null,
};

const SAMPLE_EXAM: ExamPeriod = {
  id: 'exam-mid-2026',
  title: '2026학년도 2학기 중간고사',
  startDate: '2026-10-19',
  endDate: '2026-10-23',
  sourceUrl: 'https://www.ajou.ac.kr/kr/bachelor/schedule.do',
};

describe('evaluateRoomPolicies (default ROOM_ACCESS_POLICIES)', () => {
  it('marks songjae, hongjae, pharmacy, seongho-135, and special buildings as RESTRICTED', () => {
    const restrictedRooms = [
      { id: 'songjae-101', buildingCode: 'songjae', floor: 1 },
      { id: 'hongjae-102', buildingCode: 'hongjae', floor: 1 },
      { id: 'pharmacy-301', buildingCode: 'pharmacy', floor: 3 },
      { id: 'seongho-135', buildingCode: 'seongho', floor: 1 },
      { id: 'rotc-101', buildingCode: 'rotc', floor: 1 },
      { id: 'tosil-101', buildingCode: 'tosil', floor: 1 },
      { id: 'hwasil-101', buildingCode: 'hwasil', floor: 1 },
      { id: 'gym-101', buildingCode: 'gym', floor: 1 },
      { id: 'yeonam-101', buildingCode: 'yeonam', floor: 1 },
      { id: 'yulgok-150', buildingCode: 'yulgok', floor: 1 },
      { id: 'dasan-B121', buildingCode: 'dasan', floor: -1 },
      { id: 'shinhak-B103', buildingCode: 'shinhak', floor: -1 },
      { id: 'yeonam-301', buildingCode: 'yeonam', floor: 3, expectedBadge: '로스쿨 전용' },
      { id: 'yeonam-401', buildingCode: 'yeonam', floor: 4, expectedBadge: '로스쿨 전용' },
      { id: 'yeonam-501', buildingCode: 'yeonam', floor: 5, expectedBadge: '로스쿨 전용' },
    ];

    for (const room of restrictedRooms) {
      const summary = evaluateRoomPolicies(room, BASE_CTX);
      expect(summary.hasRestricted).toBe(true);
      expect(summary.effectiveLevel).toBe('RESTRICTED');
      expect(summary.primaryBadge).toBeTruthy();
      if ('expectedBadge' in room && room.expectedBadge) {
        expect(summary.primaryBadge).toBe(room.expectedBadge);
      }
    }
  });

  it('marks architecture studios, project rooms, and hyegang upper lab floors as CAUTION', () => {
    const cautionRooms = [
      { id: 'sanhak-308', buildingCode: 'sanhak', floor: 3, expectedBadge: '설계실' },
      { id: 'sanhak-333-1', buildingCode: 'sanhak', floor: 3, expectedBadge: '설계실' },
      { id: 'sanhak-623', buildingCode: 'sanhak', floor: 6, expectedBadge: '프로젝트실' },
      { id: 'paldal-317', buildingCode: 'paldal', floor: 3, expectedBadge: '프로젝트실' },
      { id: 'hyegang-502', buildingCode: 'hyegang', floor: 5, expectedBadge: '실험·연구층' },
      { id: 'hyegang-707', buildingCode: 'hyegang', floor: 7, expectedBadge: '실험·연구층' },
    ];

    for (const room of cautionRooms) {
      const summary = evaluateRoomPolicies(room, BASE_CTX);
      expect(summary.hasRestricted).toBe(false);
      expect(summary.hasCaution).toBe(true);
      expect(summary.effectiveLevel).toBe('CAUTION');
      expect(summary.primaryBadge).toBe(room.expectedBadge);
    }
  });

  it('includes reservation sourceUrl on seongho-135 policy', () => {
    const summary = evaluateRoomPolicies(
      { id: 'seongho-135', buildingCode: 'seongho', floor: 1 },
      BASE_CTX,
    );
    expect(summary.activePolicies[0]?.sourceUrl).toBe('https://datasecurity.ajou.ac.kr');
  });

  it('keeps normal classrooms like paldal-409, seongho-101, and hyegang 1~2F unrestricted during daytime', () => {
    for (const room of [
      { id: 'paldal-409', buildingCode: 'paldal', floor: 4 },
      { id: 'seongho-101', buildingCode: 'seongho', floor: 1 },
      { id: 'yeonam-704', buildingCode: 'yeonam', floor: 7 },
      { id: 'hyegang-103', buildingCode: 'hyegang', floor: 1 },
      { id: 'hyegang-209', buildingCode: 'hyegang', floor: 2 },
    ]) {
      const summary = evaluateRoomPolicies(room, BASE_CTX);
      expect(summary.hasRestricted).toBe(false);
      expect(summary.hasCaution).toBe(false);
      expect(summary.effectiveLevel).toBe('NONE');
      expect(summary.primaryBadge).toBeNull();
      expect(summary.activePolicies).toHaveLength(0);
    }
  });

  it('activates nighttime INFO advisories at 19:00 and 21:30 without marking restricted or badges', () => {
    const paldal = { id: 'paldal-409', buildingCode: 'paldal', floor: 4 };

    const at1859 = { ...BASE_CTX, queryMin: 18 * 60 + 59 };
    expect(getCampusWideInfoPolicies(at1859)).toHaveLength(0);
    expect(evaluateRoomPolicies(paldal, at1859).activePolicies).toHaveLength(0);

    const at1900 = { ...BASE_CTX, queryMin: 19 * 60 };
    const info1900 = getCampusWideInfoPolicies(at1900);
    expect(info1900.map((p) => p.id)).toEqual(['info-night-entry-19']);

    const paldalAt1900 = evaluateRoomPolicies(paldal, at1900);
    expect(paldalAt1900.effectiveLevel).toBe('INFO');
    expect(paldalAt1900.hasRestricted).toBe(false);
    expect(paldalAt1900.hasCaution).toBe(false);
    expect(paldalAt1900.primaryBadge).toBeNull();

    const at2130 = { ...BASE_CTX, queryMin: 21 * 60 + 30 };
    const info2130 = getCampusWideInfoPolicies(at2130);
    expect(info2130.map((p) => p.id)).toEqual(['info-night-entry-19', 'info-night-patrol-22']);

    const at0030 = { ...BASE_CTX, queryMin: 30 };
    expect(getCampusWideInfoPolicies(at0030).map((p) => p.id)).toEqual([
      'info-night-entry-19',
      'info-night-patrol-22',
    ]);

    const at0659 = { ...BASE_CTX, queryMin: 6 * 60 + 59 };
    expect(getCampusWideInfoPolicies(at0659).map((p) => p.id)).toEqual([
      'info-night-entry-19',
      'info-night-patrol-22',
    ]);

    const at0700 = { ...BASE_CTX, queryMin: 7 * 60 };
    expect(getCampusWideInfoPolicies(at0700)).toHaveLength(0);
  });

  it('returns building-level policies for building header without room-specific policies', () => {
    expect(getBuildingScopePolicies('songjae', 'all', BASE_CTX).map((p) => p.id)).toEqual([
      'restricted-songjae',
    ]);
    expect(getBuildingBadgePolicy('songjae', BASE_CTX)?.shortBadge).toBe('의대 전용');
    // seongho-135 is room-specific so it should not appear as a building-wide banner or badge
    expect(getBuildingScopePolicies('seongho', 'all', BASE_CTX)).toHaveLength(0);
    expect(getBuildingBadgePolicy('seongho', BASE_CTX)).toBeNull();
    // yeonam law-school floors are floor-scoped: no building-wide badge when floor=all
    expect(getBuildingScopePolicies('yeonam', 'all', BASE_CTX)).toHaveLength(0);
    expect(getBuildingBadgePolicy('yeonam', BASE_CTX)).toBeNull();
    expect(getBuildingScopePolicies('yeonam', 5, BASE_CTX).map((p) => p.id)).toEqual([
      'restricted-yeonam-law-school',
    ]);
  });
});

describe('evaluateRoomPolicies (custom EXAM_PERIOD, DATE_RANGE, and severity priority)', () => {
  const CUSTOM_POLICIES: RoomAccessPolicy[] = [
    {
      id: 'caution-exam',
      level: 'CAUTION',
      scope: { buildingCode: 'yeonam', floors: [7, 8] },
      condition: { type: 'EXAM_PERIOD' },
      shortBadge: '시험기간 자제',
      title: '시험기간 이용 자제',
      description: '시험기간 안내',
    },
    {
      id: 'restricted-range',
      level: 'RESTRICTED',
      scope: { roomIds: ['yeonam-704'] },
      condition: { type: 'DATE_RANGE', startDate: '2026-10-20', endDate: '2026-10-21' },
      shortBadge: '고사장 통제',
      title: '고사장 출입 통제',
      description: '지정일 통제',
    },
    {
      id: 'info-always',
      level: 'INFO',
      scope: {},
      condition: { type: 'ALWAYS' },
      title: '공통 안내',
      description: '참고 안내',
    },
  ];

  it('activates EXAM_PERIOD and DATE_RANGE only when context matches and orders by severity', () => {
    const room704 = { id: 'yeonam-704', buildingCode: 'yeonam', floor: 7 };

    // Outside exam & date range -> only INFO
    const normal = evaluateRoomPolicies(room704, BASE_CTX, CUSTOM_POLICIES);
    expect(normal.effectiveLevel).toBe('INFO');
    expect(normal.primaryBadge).toBeNull();

    // Inside exam period, outside date range -> CAUTION > INFO
    const examCtx: PolicyEvalContext = {
      ...BASE_CTX,
      dateYmd: '2026-10-19',
      activeExamPeriod: SAMPLE_EXAM,
    };
    const examSummary = evaluateRoomPolicies(room704, examCtx, CUSTOM_POLICIES);
    expect(examSummary.effectiveLevel).toBe('CAUTION');
    expect(examSummary.hasCaution).toBe(true);
    expect(examSummary.hasRestricted).toBe(false);
    expect(examSummary.primaryBadge).toBe('시험기간 자제');
    expect(examSummary.extraBadgeCount).toBe(0);

    // Inside both exam period and date range -> RESTRICTED > CAUTION > INFO
    const bothCtx: PolicyEvalContext = {
      ...BASE_CTX,
      dateYmd: '2026-10-20',
      activeExamPeriod: SAMPLE_EXAM,
    };
    const bothSummary = evaluateRoomPolicies(room704, bothCtx, CUSTOM_POLICIES);
    expect(bothSummary.effectiveLevel).toBe('RESTRICTED');
    expect(bothSummary.hasRestricted).toBe(true);
    expect(bothSummary.hasCaution).toBe(true);
    expect(bothSummary.primaryBadge).toBe('고사장 통제');
    expect(bothSummary.extraBadgeCount).toBe(1);
    expect(bothSummary.activePolicies.map((p) => p.level)).toEqual([
      'RESTRICTED',
      'CAUTION',
      'INFO',
    ]);
  });
});
