import { describe, expect, it } from 'vitest';
import type {
  Classroom,
  CourseSection,
  DayKey,
  LectureSession,
  LiveReport,
  MyTimetableState,
  RoomPolicySummary,
} from '../types/timetable';
import {
  computeDayFreeGaps,
  evaluateRoomForGap,
  findConflictingBlocks,
  rankRoomsForGap,
  searchCourses,
} from './myTimetable';

function makeRoom(
  id: string,
  buildingCode: string,
  buildingName: string,
  floor: number,
  sessions: Partial<Record<DayKey, { startMin: number; endMin: number; title: string }[]>> = {},
  isSpecialRoom = false,
): Classroom {
  const filled: Record<DayKey, LectureSession[]> = {
    mon: [],
    tue: [],
    wed: [],
    thu: [],
    fri: [],
    sat: [],
    sun: [],
  };
  (Object.keys(sessions) as DayKey[]).forEach((day) => {
    filled[day] = (sessions[day] ?? []).map((s) => ({
      startMin: s.startMin,
      endMin: s.endMin,
      title: s.title,
      professor: '교수',
      department: '학과',
      courseCode: 'TEST101',
      level: 'undergrad' as const,
      rawTime: '',
    }));
  });

  return {
    id,
    buildingCode,
    buildingName,
    shortName: buildingName.slice(0, 1),
    roomNumber: id.split('-')[1] ?? '101',
    shortCode: `${buildingName.slice(0, 1)}${id.split('-')[1] ?? '101'}`,
    displayName: `${buildingName} ${id.split('-')[1] ?? '101'}호`,
    floor,
    floorLabel: `${floor}층`,
    isSpecialRoom,
    roomNote: '',
    schedules: filled,
  };
}

const NO_POLICY: RoomPolicySummary = {
  activePolicies: [],
  effectiveLevel: 'NONE',
  hasRestricted: false,
  hasCaution: false,
  primaryBadge: null,
  extraBadgeCount: 0,
};

const SAMPLE_COURSES: CourseSection[] = [
  {
    id: 'I009',
    tlsnNo: 'I009',
    courseCode: 'CCMP113',
    classNo: '1',
    title: 'AI리터러시',
    professor: '배상현',
    department: '경영학과',
    level: 'undergrad',
    rawSchedule: '월C(연암104) 수C(연암104)',
    slots: [
      {
        day: 'mon',
        startMin: 720,
        endMin: 795,
        rawTime: '월C',
        roomId: 'yeonam-104',
        buildingCode: 'yeonam',
        buildingName: '연암관',
        roomShortCode: '연암104',
      },
    ],
  },
  {
    id: 'I010',
    tlsnNo: 'I010',
    courseCode: 'CCMP113',
    classNo: '2',
    title: 'AI리터러시',
    professor: '배상현',
    department: '경영학과',
    level: 'undergrad',
    rawSchedule: '월E(연암104) 수E(연암104)',
    slots: [
      {
        day: 'mon',
        startMin: 900,
        endMin: 975,
        rawTime: '월E',
        roomId: 'yeonam-104',
        buildingCode: 'yeonam',
        buildingName: '연암관',
        roomShortCode: '연암104',
      },
    ],
  },
  {
    id: 'K012',
    tlsnNo: 'K012',
    courseCode: 'PBA111',
    classNo: '1',
    title: '행정학개론',
    professor: '김소희',
    department: '심리학과',
    departments: ['심리학과', '행정학과'],
    level: 'undergrad',
    rawSchedule: '화A(다101)',
    slots: [
      {
        day: 'tue',
        startMin: 540,
        endMin: 615,
        rawTime: '화A',
        roomId: 'dasan-101',
        buildingCode: 'dasan',
        buildingName: '다산관',
        roomShortCode: '다101',
      },
    ],
  },
  {
    id: 'N040',
    tlsnNo: 'N040',
    courseCode: 'NUR201',
    classNo: '1',
    title: '건강문제와 간호',
    professor: '이교수',
    department: '간호학과',
    level: 'undergrad',
    rawSchedule: '화6() 화7()',
    slots: [
      {
        day: 'tue',
        startMin: 840,
        endMin: 950,
        rawTime: '화6 화7',
      },
    ],
  },
];

describe('searchCourses', () => {
  it('prioritizes exact tlsnNo match and supports courseCode/title/department', () => {
    const byTlsn = searchCourses(SAMPLE_COURSES, 'I010');
    expect(byTlsn[0]?.id).toBe('I010');

    const byCode = searchCourses(SAMPLE_COURSES, 'CCMP113');
    expect(byCode.map((c) => c.id)).toEqual(['I009', 'I010']);

    const byCrossDept = searchCourses(SAMPLE_COURSES, '행정학과');
    expect(byCrossDept[0]?.id).toBe('K012');
  });
});

describe('findConflictingBlocks & computeDayFreeGaps', () => {
  it('detects schedule conflicts accurately', () => {
    const state: MyTimetableState = {
      semesterCode: 'U0002003',
      courses: [SAMPLE_COURSES[0]], // mon 720..795
      customBlocks: [{ id: 'c1', title: '동아리', day: 'mon', startMin: 780, endMin: 840 }],
    };

    const conflicts = findConflictingBlocks(state, [{ day: 'mon', startMin: 750, endMin: 810 }]);
    expect(conflicts.length).toBe(2);

    const noConflicts = findConflictingBlocks(state, [{ day: 'mon', startMin: 840, endMin: 900 }]);
    expect(noConflicts).toEqual([]);
  });

  it('ignores 15-min break, extracts 30m+ gaps, and keeps online building undefined', () => {
    const dasanA: CourseSection = SAMPLE_COURSES[2]; // tue 540..615 (dasan)
    const dasanB: CourseSection = {
      ...SAMPLE_COURSES[0],
      id: 'T2',
      slots: [
        {
          day: 'tue',
          startMin: 630,
          endMin: 705,
          rawTime: '화B',
          roomId: 'dasan-102',
          buildingCode: 'dasan',
          buildingName: '다산관',
          roomShortCode: '다102',
        },
      ],
    };
    const onlineTue = SAMPLE_COURSES[3]; // tue 840..950 (no building)

    const state: MyTimetableState = {
      semesterCode: 'U0002003',
      courses: [dasanA, dasanB, onlineTue],
      customBlocks: [],
    };

    const gaps = computeDayFreeGaps(state, 'tue');
    // 615..630 (15m) is NOT a gap; 705..840 (135m) IS a BETWEEN_CLASSES gap; 950..1080 (130m) IS AFTER_LAST
    expect(gaps.map((g) => [g.kind, g.startMin, g.endMin])).toEqual([
      ['BETWEEN_CLASSES', 705, 840],
      ['AFTER_LAST', 950, 1080],
    ]);

    expect(gaps[0].prevClass?.buildingCode).toBe('dasan');
    expect(gaps[0].nextClass?.buildingCode).toBeUndefined();
  });
});

describe('evaluateRoomForGap & rankRoomsForGap', () => {
  it('classifies FULL, PARTIAL (>=60m), and NONE (<60m or LOCKED) properly', () => {
    const fullRoom = makeRoom('paldal-101', 'paldal', '팔달관', 1);
    const partialRoom = makeRoom('paldal-102', 'paldal', '팔달관', 1, {
      tue: [{ startMin: 780, endMin: 855, title: '오후수업' }], // free 705..780 (75m)
    });
    const shortRoom = makeRoom('paldal-103', 'paldal', '팔달관', 1, {
      tue: [{ startMin: 740, endMin: 815, title: '짧은틈' }], // free 705..740 (35m)
    });
    const lockedRoom = makeRoom('paldal-104', 'paldal', '팔달관', 1);
    const lockReport: LiveReport = {
      id: 'rep-1',
      roomId: 'paldal-104',
      reportType: 'LOCKED',
      reason: '잠김',
      date: '2026-12-01',
      startMin: 700,
      endMin: 800,
      createdAt: '',
      expiresAt: '',
      upvotes: 1,
      reporterToken: 'tok',
    };

    expect(evaluateRoomForGap(fullRoom, 'tue', 705, 900).tier).toBe('FULL');
    expect(evaluateRoomForGap(partialRoom, 'tue', 705, 900).tier).toBe('PARTIAL');
    expect(evaluateRoomForGap(shortRoom, 'tue', 705, 900).tier).toBe('NONE');
    expect(evaluateRoomForGap(lockedRoom, 'tue', 705, 900, [lockReport]).tier).toBe('NONE');
  });

  it('ranks next/prev class buildings and en-route central buildings ahead of distant buildings', () => {
    const gap = {
      id: 'g1',
      kind: 'BETWEEN_CLASSES' as const,
      day: 'tue' as const,
      startMin: 705,
      endMin: 840,
      durationMin: 135,
      prevClass: { title: '이전', timeMin: 705, buildingCode: 'dasan', buildingName: '다산관' },
      nextClass: { title: '다음', timeMin: 840, buildingCode: 'paldal', buildingName: '팔달관' },
    };

    const hongjae = makeRoom('hongjae-101', 'hongjae', '홍재관', 1);
    const yulgok = makeRoom('yulgok-101', 'yulgok', '율곡관', 1);
    const paldal = makeRoom('paldal-101', 'paldal', '팔달관', 1);
    const dasan = makeRoom('dasan-101', 'dasan', '다산관', 1);

    const { full } = rankRoomsForGap({
      rooms: [
        { room: hongjae, policySummary: NO_POLICY },
        { room: yulgok, policySummary: NO_POLICY },
        { room: paldal, policySummary: NO_POLICY },
        { room: dasan, policySummary: NO_POLICY },
      ],
      gap,
      windowStartMin: 705,
      reportsByRoomOnDate: {},
    });

    const codes = full.map((r) => r.room.buildingCode);
    // 팔달관/다산관이 최상위, 그 다음 동선 중앙인 율곡관, 마지막으로 먼 홍재관
    expect(codes.slice(0, 2)).toContain('paldal');
    expect(codes.slice(0, 2)).toContain('dasan');
    expect(codes.indexOf('yulgok')).toBeLessThan(codes.indexOf('hongjae'));
  });

  it('ranks special/lab rooms after regular rooms of the same building', () => {
    const gap = {
      id: 'g2',
      kind: 'BETWEEN_CLASSES' as const,
      day: 'tue' as const,
      startMin: 705,
      endMin: 840,
      durationMin: 135,
      prevClass: { title: '이전', timeMin: 705, buildingCode: 'paldal', buildingName: '팔달관' },
      nextClass: { title: '다음', timeMin: 840, buildingCode: 'paldal', buildingName: '팔달관' },
    };

    const regular = makeRoom('paldal-201', 'paldal', '팔달관', 2);
    const lab = makeRoom('paldal-202', 'paldal', '팔달관', 2, {}, true);

    const { full } = rankRoomsForGap({
      rooms: [
        { room: lab, policySummary: NO_POLICY },
        { room: regular, policySummary: NO_POLICY },
      ],
      gap,
      windowStartMin: 705,
      reportsByRoomOnDate: {},
    });

    expect(full.map((r) => r.room.id)).toEqual(['paldal-201', 'paldal-202']);
  });
});
