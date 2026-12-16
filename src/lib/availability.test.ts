import { describe, expect, it } from 'vitest';
import {
  buildDayTimeline,
  buildTimelineBar,
  computeTimelineRange,
  getTimelineTicks,
  evaluateRoomAvailability,
  findActiveExamPeriod,
  getExamPeriodJumpDate,
  formatDurationKo,
  formatMinutes,
  getDateForDayInSameWeek,
  getPendingCommunitySchedulesForRoom,
  getRequiredConfirmations,
  isActiveLiveReport,
  isUpcomingCommunitySchedule,
  isUpcomingExamPeriod,
  isUpcomingNoticeEvent,
  isVerifiedCommunitySchedule,
  matchesRoomSearch,
  mergeRoomsWithExternalEvents,
} from './availability';
import type {
  BuildingClosure,
  Classroom,
  CommunitySchedule,
  LiveReport,
  NoticeEvent,
} from '../types/timetable';

function makeRoom(overrides: Partial<Classroom> = {}): Classroom {
  return {
    id: 'paldal-409',
    buildingCode: 'paldal',
    buildingName: '팔달관',
    shortName: '팔',
    roomNumber: '409',
    shortCode: '팔409',
    displayName: '팔달관 409호',
    floor: 4,
    floorLabel: '4층',
    isSpecialRoom: false,
    roomNote: '',
    schedules: {
      mon: [
        {
          startMin: 540, // 09:00
          endMin: 615, // 10:15
          title: 'AI개론',
          professor: '김교수',
          department: '소프트웨어학과',
          courseCode: 'SWE101',
          level: 'undergrad',
          rawTime: '월A',
        },
        {
          startMin: 625, // 10:25
          endMin: 705, // 11:45
          title: '자료구조',
          professor: '이교수',
          department: '소프트웨어학과',
          courseCode: 'SWE201',
          level: 'undergrad',
          rawTime: '월B',
        },
        {
          startMin: 900, // 15:00
          endMin: 975, // 16:15
          title: '운영체제',
          professor: '박교수',
          department: '소프트웨어학과',
          courseCode: 'SWE301',
          level: 'undergrad',
          rawTime: '월E',
        },
      ],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    },
    ...overrides,
  };
}

describe('evaluateRoomAvailability', () => {
  it('detects OCCUPIED and computes both currentEndsInMinutes and back-to-back nextEmptyAtMin', () => {
    const room = makeRoom();
    const res = evaluateRoomAvailability(room, 'mon', 570); // 09:30
    expect(res.status).toBe('OCCUPIED');
    expect(res.currentSession?.title).toBe('AI개론');
    expect(res.currentEndsInMinutes).toBe(45);
    expect(res.nextSession?.title).toBe('자료구조');
    expect(res.nextEmptyAtMin).toBe(705);
  });

  it('detects SOON_OCCUPIED during short break before next class', () => {
    const room = makeRoom();
    const res = evaluateRoomAvailability(room, 'mon', 618);
    expect(res.status).toBe('SOON_OCCUPIED');
    expect(res.prevSession?.title).toBe('AI개론');
    expect(res.nextSession?.title).toBe('자료구조');
    expect(res.freeMinutes).toBe(7);
    expect(res.emptyUntilMin).toBe(625);
  });

  it('detects EMPTY with multi-hour free gap and prev/next context', () => {
    const room = makeRoom();
    const res = evaluateRoomAvailability(room, 'mon', 720);
    expect(res.status).toBe('EMPTY');
    expect(res.prevSession?.title).toBe('자료구조');
    expect(res.nextSession?.title).toBe('운영체제');
    expect(res.emptyUntilMin).toBe(900);
    expect(res.freeMinutes).toBe(180);
    expect(res.isFreeRestOfDay).toBe(false);
  });

  it('detects free for rest of day after last lecture', () => {
    const room = makeRoom();
    const res = evaluateRoomAvailability(room, 'mon', 1000);
    expect(res.status).toBe('EMPTY');
    expect(res.isFreeRestOfDay).toBe(true);
    expect(res.emptyUntilMin).toBeNull();
    expect(res.freeMinutes).toBe(320);
  });
});

describe('mergeRoomsWithExternalEvents (Notice + Club + LiveReport)', () => {
  const baseRoom = makeRoom();
  const baseBuildings = [{ code: 'paldal', name: '팔달관', shortName: '팔', roomCount: 1 }];

  const noticeEvent: NoticeEvent = {
    id: 'notice-379536-paldal-409-2026-12-03-1080',
    sourceType: 'NOTICE',
    articleNo: '379536',
    title: '제6회 산업수학프로그래밍 경진대회',
    category: '행사',
    department: '수학과',
    date: '2026-12-03',
    startMin: 1080, // 18:00
    endMin: 1200, // 20:00
    room: {
      id: 'paldal-409',
      buildingCode: 'paldal',
      buildingName: '팔달관',
      shortName: '팔',
      roomNumber: '409',
      shortCode: '팔409',
      displayName: '팔달관 409호',
      floor: 4,
      floorLabel: '4층',
    },
    sourceUrl: 'https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=379536',
  };

  const weeklyClub: CommunitySchedule = {
    id: 'sch-club-1',
    roomId: 'paldal-409',
    roomSnapshot: noticeEvent.room,
    category: 'CLUB',
    organization: '중앙동아리 A.M.I',
    title: '정기 세미나',
    scope: 'WEEKLY',
    day: 'wed',
    startMin: 1140, // 19:00
    endMin: 1260, // 21:00
    createdAt: '2026-11-30T00:00:00Z',
    creatorToken: 'tok-1',
    confirmations: 2,
    status: 'APPROVED',
  };

  const lockReport: LiveReport = {
    id: 'rep-lock-1',
    roomId: 'paldal-409',
    reportType: 'LOCKED',
    reason: '출입문 잠김',
    date: '2026-11-30',
    startMin: 720, // 12:00
    endMin: 900, // 15:00
    createdAt: '2026-11-30T03:00:00Z',
    expiresAt: '2099-12-31T00:00:00Z',
    upvotes: 2,
    reporterToken: 'tok-2',
  };

  const inUseReport: LiveReport = {
    id: 'rep-use-1',
    roomId: 'paldal-409',
    reportType: 'IN_USE',
    reason: '동아리/학회 모임',
    date: '2026-11-30',
    startMin: 1000, // 16:40
    endMin: 1090, // 18:10
    createdAt: '2026-11-30T07:40:00Z',
    expiresAt: '2099-12-31T00:00:00Z',
    upvotes: 1,
    reporterToken: 'tok-3',
  };

  it('applies notice events ONLY on the matching calendar date', () => {
    const onDec3 = mergeRoomsWithExternalEvents(
      [baseRoom],
      baseBuildings,
      '2026-12-03',
      'thu',
      [noticeEvent],
      [],
      [],
    );
    const avDec3 = evaluateRoomAvailability(onDec3.rooms[0], 'thu', 1100); // 18:20
    expect(avDec3.status).toBe('OCCUPIED');
    expect(avDec3.currentSession?.source).toBe('NOTICE');
    expect(avDec3.currentSession?.title).toContain('산업수학');

    const onDec10 = mergeRoomsWithExternalEvents(
      [baseRoom],
      baseBuildings,
      '2026-12-10',
      'thu',
      [noticeEvent],
      [],
      [],
    );
    const avDec10 = evaluateRoomAvailability(onDec10.rooms[0], 'thu', 1100);
    expect(avDec10.status).toBe('EMPTY');
  });

  it('blocks every room of a closed building only on the closure date and hours', () => {
    const closure: BuildingClosure = {
      id: 'closure-378716-2026-12-05',
      articleNo: '378716',
      title: '2027학년도 논술고사 실시에 따른 고사건물 출입통제',
      noticeTitle: '2027학년도 논술고사 실시에 따른 고사건물 출입통제 및 출입허가신청 안내',
      date: '2026-12-05',
      startMin: 360,
      endMin: 1380,
      buildings: [{ code: baseRoom.buildingCode, name: baseRoom.buildingName }],
      sourceUrl: 'https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=378716',
    };
    const otherBuildingClosure: BuildingClosure = {
      ...closure,
      id: 'closure-other',
      buildings: [{ code: 'not-this-building', name: '다른 건물' }],
    };

    const onSat = mergeRoomsWithExternalEvents(
      [baseRoom],
      baseBuildings,
      '2026-12-05',
      'sat',
      [],
      [],
      [],
      Date.now(),
      [closure],
    );
    const avDuring = evaluateRoomAvailability(onSat.rooms[0], 'sat', 600); // 10:00
    expect(avDuring.status).toBe('OCCUPIED');
    expect(avDuring.currentSession?.source).toBe('CLOSURE');
    expect(avDuring.currentSession?.title).toContain('출입 통제');
    expect(evaluateRoomAvailability(onSat.rooms[0], 'sat', 1390).status).not.toBe('OCCUPIED'); // 23:10

    const otherDay = mergeRoomsWithExternalEvents(
      [baseRoom],
      baseBuildings,
      '2026-12-12',
      'sat',
      [],
      [],
      [],
      Date.now(),
      [closure],
    );
    expect(evaluateRoomAvailability(otherDay.rooms[0], 'sat', 600).status).not.toBe('OCCUPIED');

    const otherBuilding = mergeRoomsWithExternalEvents(
      [baseRoom],
      baseBuildings,
      '2026-12-05',
      'sat',
      [],
      [],
      [],
      Date.now(),
      [otherBuildingClosure],
    );
    expect(evaluateRoomAvailability(otherBuilding.rooms[0], 'sat', 600).status).not.toBe(
      'OCCUPIED',
    );
  });

  it('applies WEEKLY club schedules on matching weekday', () => {
    const onWed = mergeRoomsWithExternalEvents(
      [baseRoom],
      baseBuildings,
      '2026-12-02',
      'wed',
      [],
      [weeklyClub],
      [],
    );
    const avWed = evaluateRoomAvailability(onWed.rooms[0], 'wed', 1170); // 19:30
    expect(avWed.status).toBe('OCCUPIED');
    expect(avWed.currentSession?.source).toBe('CLUB');
    expect(avWed.currentSession?.organization).toBe('중앙동아리 A.M.I');
  });

  it('applies LOCKED and IN_USE live reports on today date', () => {
    const merged = mergeRoomsWithExternalEvents(
      [baseRoom],
      baseBuildings,
      '2026-11-30',
      'mon',
      [],
      [],
      [lockReport, inUseReport],
    );
    const room = merged.rooms[0];
    const reports = merged.reportsByRoomOnDate[room.id] ?? [];

    const avLocked = evaluateRoomAvailability(room, 'mon', 750, 1320, reports); // 12:30
    expect(avLocked.status).toBe('LOCKED');
    expect(avLocked.activeLockReport?.id).toBe('rep-lock-1');

    const avInUse = evaluateRoomAvailability(room, 'mon', 1020, 1320, reports); // 17:00
    expect(avInUse.status).toBe('OCCUPIED');
    expect(avInUse.currentSession?.source).toBe('LIVE_REPORT');
  });

  it('detects active official exam period for dates inside range only', () => {
    const periods = [
      {
        id: 'exam-2026-12-15-2026-12-21',
        title: '2학기 기말시험',
        startDate: '2026-12-15',
        endDate: '2026-12-21',
        sourceUrl: 'https://www.ajou.ac.kr/kr/bachelor/schedule.do',
      },
    ];
    expect(findActiveExamPeriod('2026-12-14', periods)).toBeNull();
    expect(findActiveExamPeriod('2026-12-15', periods)?.title).toBe('2학기 기말시험');
    expect(findActiveExamPeriod('2026-12-18', periods)?.title).toBe('2학기 기말시험');
    expect(findActiveExamPeriod('2026-12-21', periods)?.title).toBe('2학기 기말시험');
    expect(findActiveExamPeriod('2026-12-22', periods)).toBeNull();
  });

  it('jumps to today for an ongoing exam period and to the start date otherwise', () => {
    const period = {
      id: 'exam-2026-12-15-2026-12-21',
      title: '2학기 기말시험',
      startDate: '2026-12-15',
      endDate: '2026-12-21',
      sourceUrl: 'https://www.ajou.ac.kr/kr/bachelor/schedule.do',
    };
    expect(getExamPeriodJumpDate(period, '2026-12-01')).toBe('2026-12-15');
    expect(getExamPeriodJumpDate(period, '2026-12-15')).toBe('2026-12-15');
    expect(getExamPeriodJumpDate(period, '2026-12-16')).toBe('2026-12-16');
    expect(getExamPeriodJumpDate(period, '2026-12-21')).toBe('2026-12-21');
    expect(getExamPeriodJumpDate(period, '2026-12-22')).toBe('2026-12-15');
  });
});

describe('buildDayTimeline & search & date helpers', () => {
  it('interleaves LECTURE and EMPTY segments', () => {
    const room = makeRoom();
    const segments = buildDayTimeline(room, 'mon', 480, 1320);
    expect(segments.map((s) => `${s.type}:${s.startMin}-${s.endMin}`)).toEqual([
      'EMPTY:480-540',
      'LECTURE:540-615',
      'LECTURE:625-705',
      'EMPTY:705-900',
      'LECTURE:900-975',
      'EMPTY:975-1320',
    ]);
  });

  it('maps weekday buttons within same week', () => {
    expect(getDateForDayInSameWeek('2026-11-30', 'thu')).toBe('2026-12-03');
    expect(getDateForDayInSameWeek('2026-11-30', 'mon')).toBe('2026-11-30');
  });

  it('matches search queries and formats durations', () => {
    expect(matchesRoomSearch(makeRoom(), '팔409')).toBe(true);
    expect(formatMinutes(885)).toBe('14:45');
    expect(formatDurationKo(185)).toBe('3시간 5분');
  });
});

describe('timeline bar (목록 공통 범위)', () => {
  it('computeTimelineRange: 목록 전체의 첫~마지막 수업을 정시로 맞추고 최소 09~18시를 보장한다', () => {
    const late = makeRoom({
      id: 'late',
      schedules: {
        ...makeRoom().schedules,
        mon: [{ ...makeRoom().schedules.mon[0], startMin: 1140, endMin: 1290 }],
      },
    });
    expect(computeTimelineRange([makeRoom()], 'mon')).toEqual({ startMin: 540, endMin: 1080 });
    expect(computeTimelineRange([makeRoom(), late], 'mon')).toEqual({
      startMin: 540,
      endMin: 1320,
    });
    expect(computeTimelineRange([makeRoom()], 'tue')).toEqual({ startMin: 540, endMin: 1080 });
  });

  it('computeTimelineRange: 조회 시각이 범위 밖이면 축에 포함한다', () => {
    expect(computeTimelineRange([makeRoom()], 'mon', 1410)).toEqual({
      startMin: 540,
      endMin: 1440,
    });
    expect(computeTimelineRange([makeRoom()], 'mon', 430)).toEqual({ startMin: 420, endMin: 1080 });
  });

  it('buildTimelineBar: 지난 수업·다가오는 수업·곧 수업·빈 시간을 구분한다', () => {
    const range = { startMin: 540, endMin: 1080 };
    const sessions = makeRoom().schedules.mon;
    expect(buildTimelineBar(sessions, range, 660)).toEqual([
      { kind: 'LECTURE_PAST', startMin: 540, endMin: 615 },
      { kind: 'LECTURE', startMin: 625, endMin: 705 },
      { kind: 'LECTURE', startMin: 900, endMin: 975 },
      { kind: 'FREE', startMin: 705, endMin: 900 },
      { kind: 'FREE', startMin: 975, endMin: 1080 },
    ]);
    const soon = buildTimelineBar(sessions, range, 890, 900);
    expect(soon.find((b) => b.startMin === 900)?.kind).toBe('LECTURE_SOON');
    expect(soon.filter((b) => b.kind === 'FREE')).toEqual([
      { kind: 'FREE', startMin: 890, endMin: 900 },
      { kind: 'FREE', startMin: 975, endMin: 1080 },
    ]);
  });

  it('buildTimelineBar: 수업 사이 짧은 쉬는 시간은 생략하되 지금 이어지는 틈은 남긴다', () => {
    const base = makeRoom().schedules.mon[0];
    const sessions = [
      { ...base, startMin: 900, endMin: 975 },
      { ...base, startMin: 990, endMin: 1065 },
    ];
    const range = { startMin: 540, endMin: 1080 };
    expect(buildTimelineBar(sessions, range, 600).filter((b) => b.kind === 'FREE')).toEqual([
      { kind: 'FREE', startMin: 600, endMin: 900 },
    ]);
    expect(buildTimelineBar(sessions, range, 980).filter((b) => b.kind === 'FREE')).toEqual([
      { kind: 'FREE', startMin: 980, endMin: 990 },
    ]);
  });

  it('buildTimelineBar: 수업이 없으면 조회 시각부터 끝까지 FREE 하나', () => {
    expect(buildTimelineBar([], { startMin: 540, endMin: 1080 }, 600)).toEqual([
      { kind: 'FREE', startMin: 600, endMin: 1080 },
    ]);
  });

  it('getTimelineTicks: 3시간 등간격 눈금만 표시한다', () => {
    expect(getTimelineTicks({ startMin: 540, endMin: 1080 })).toEqual([540, 720, 900, 1080]);
    // 22시(1320)로 끝나도 마지막 눈금은 21시(1260)
    expect(getTimelineTicks({ startMin: 540, endMin: 1320 })).toEqual([540, 720, 900, 1080, 1260]);
    expect(getTimelineTicks({ startMin: 0, endMin: 1320 })).toEqual([
      0, 180, 360, 540, 720, 900, 1080, 1260,
    ]);
  });

  it('ignores unverified PENDING community schedules when merging occupancy', () => {
    const baseRoom = makeRoom();
    const pendingSchedule: CommunitySchedule = {
      id: 'sch-pending-1',
      roomId: 'paldal-409',
      roomSnapshot: {
        id: 'paldal-409',
        buildingCode: 'paldal',
        buildingName: '팔달관',
        shortName: '팔',
        roomNumber: '409',
        shortCode: '팔409',
        displayName: '팔달관 409호',
        floor: 4,
        floorLabel: '4층',
      },
      category: 'MAKEUP',
      organization: '테스트단체',
      title: '미확인 보강',
      scope: 'ONCE',
      date: '2026-12-02',
      startMin: 1140,
      endMin: 1260,
      createdAt: '2026-12-01T00:00:00Z',
      creatorToken: 'tok-1',
      confirmations: 1,
      status: 'PENDING',
    };

    expect(isVerifiedCommunitySchedule(pendingSchedule)).toBe(false);
    const mergedPending = mergeRoomsWithExternalEvents(
      [baseRoom],
      [{ code: 'paldal', name: '팔달관', shortName: '팔', roomCount: 1 }],
      '2026-12-02',
      'wed',
      [],
      [pendingSchedule],
      [],
    );
    expect(evaluateRoomAvailability(mergedPending.rooms[0], 'wed', 1170).status).toBe('EMPTY');

    const approvedSchedule: CommunitySchedule = {
      ...pendingSchedule,
      confirmations: 2,
      status: 'APPROVED',
    };
    expect(isVerifiedCommunitySchedule(approvedSchedule)).toBe(true);
    const mergedApproved = mergeRoomsWithExternalEvents(
      [baseRoom],
      [{ code: 'paldal', name: '팔달관', shortName: '팔', roomCount: 1 }],
      '2026-12-02',
      'wed',
      [],
      [approvedSchedule],
      [],
    );
    expect(evaluateRoomAvailability(mergedApproved.rooms[0], 'wed', 1170).status).toBe('OCCUPIED');
  });

  it('filters out expired notice events, exam periods, schedules, and reports', () => {
    const now = new Date(2026, 11, 1, 17, 30, 0); // 2026-12-01 17:30 local
    const roomMeta = {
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

    const pastNotice: NoticeEvent = {
      id: 'n-past',
      sourceType: 'NOTICE',
      articleNo: '1',
      title: '지난 행사',
      category: '특강',
      department: '교무팀',
      date: '2026-12-01',
      startMin: 900,
      endMin: 1020, // 17:00 ended
      room: roomMeta,
      sourceUrl: 'https://www.ajou.ac.kr',
    };
    const ongoingNotice: NoticeEvent = { ...pastNotice, id: 'n-now', endMin: 1080 }; // 18:00
    expect(isUpcomingNoticeEvent(pastNotice, now)).toBe(false);
    expect(isUpcomingNoticeEvent(ongoingNotice, now)).toBe(true);

    expect(
      isUpcomingExamPeriod(
        {
          id: 'e1',
          title: '지난 시험',
          startDate: '2026-10-15',
          endDate: '2026-10-21',
          sourceUrl: '',
        },
        now,
      ),
    ).toBe(false);
    expect(
      isUpcomingExamPeriod(
        {
          id: 'e2',
          title: '다가오는 시험',
          startDate: '2026-12-15',
          endDate: '2026-12-21',
          sourceUrl: '',
        },
        now,
      ),
    ).toBe(true);

    const pastOnce: CommunitySchedule = {
      id: 's1',
      roomId: 'paldal-409',
      roomSnapshot: roomMeta,
      category: 'CLUB',
      organization: '동아리',
      title: '지난 모임',
      scope: 'ONCE',
      date: '2026-11-30',
      startMin: 1080,
      endMin: 1140,
      createdAt: '2026-11-29T00:00:00Z',
      creatorToken: 'tok-1',
    };
    const weekly: CommunitySchedule = {
      ...pastOnce,
      id: 's2',
      scope: 'WEEKLY',
      date: undefined,
      day: 'wed',
    };
    expect(isUpcomingCommunitySchedule(pastOnce, now)).toBe(false);
    expect(isUpcomingCommunitySchedule(weekly, now)).toBe(true);

    const expiredRep: LiveReport = {
      id: 'r1',
      roomId: 'paldal-409',
      reportType: 'IN_USE',
      reason: '사용 중',
      date: '2026-12-01',
      startMin: 900,
      endMin: 1000,
      createdAt: '2026-12-01T06:00:00Z',
      expiresAt: new Date(now.getTime() + 60_000).toISOString(),
      upvotes: 1,
      reporterToken: 'tok-1',
    };
    const activeRep: LiveReport = { ...expiredRep, id: 'r2', endMin: 1140 };
    expect(isActiveLiveReport(expiredRep, now)).toBe(false);
    expect(isActiveLiveReport(activeRep, now)).toBe(true);
  });

  it('enforces confirmation thresholds, HIDDEN/expired exclusions, and pending room lookup', () => {
    const now = new Date('2026-12-01T12:00:00+09:00');
    expect(getRequiredConfirmations('ONCE')).toBe(3);
    expect(getRequiredConfirmations('WEEKLY')).toBe(4);

    const baseRoom = makeRoom();
    const baseSch: CommunitySchedule = {
      id: 'sch-test-1',
      roomId: baseRoom.id,
      roomSnapshot: {
        id: baseRoom.id,
        buildingCode: baseRoom.buildingCode,
        buildingName: baseRoom.buildingName,
        shortName: baseRoom.shortName,
        roomNumber: baseRoom.roomNumber,
        shortCode: baseRoom.shortCode,
        displayName: baseRoom.displayName,
        floor: baseRoom.floor,
        floorLabel: baseRoom.floorLabel,
      },
      category: 'CLUB',
      organization: '테스트 동아리',
      title: '정기 모임',
      scope: 'ONCE',
      date: '2026-12-01',
      startMin: 1080,
      endMin: 1200,
      createdAt: '2026-12-01T00:00:00Z',
      creatorToken: 'tok-1',
    };

    const pendingOnce: CommunitySchedule = { ...baseSch, confirmations: 2, status: 'PENDING' };
    const approvedAi: CommunitySchedule = {
      ...baseSch,
      id: 'sch-ai',
      confirmations: 1,
      status: 'APPROVED',
      verificationMethod: 'AI_PROOF',
    };
    const hiddenSch: CommunitySchedule = {
      ...baseSch,
      id: 'sch-hidden',
      confirmations: 5,
      status: 'HIDDEN',
    };
    const expiredSch: CommunitySchedule = {
      ...baseSch,
      id: 'sch-expired',
      scope: 'WEEKLY',
      date: undefined,
      day: 'tue',
      confirmations: 5,
      status: 'APPROVED',
      expiresAt: '2026-12-01T11:00:00+09:00',
    };

    expect(isVerifiedCommunitySchedule(pendingOnce, now)).toBe(false);
    expect(isVerifiedCommunitySchedule(approvedAi, now)).toBe(true);
    expect(isVerifiedCommunitySchedule(hiddenSch, now)).toBe(false);
    expect(isVerifiedCommunitySchedule(expiredSch, now)).toBe(false);

    expect(isUpcomingCommunitySchedule(hiddenSch, now)).toBe(false);
    expect(isUpcomingCommunitySchedule(expiredSch, now)).toBe(false);

    const pendingList = getPendingCommunitySchedulesForRoom(
      [pendingOnce, approvedAi, hiddenSch, expiredSch],
      baseRoom.id,
      '2026-12-01',
      'tue',
      now,
    );
    expect(pendingList.map((s) => s.id)).toEqual(['sch-test-1']);

    const merged = mergeRoomsWithExternalEvents(
      [baseRoom],
      [
        {
          code: baseRoom.buildingCode,
          name: baseRoom.buildingName,
          shortName: baseRoom.shortName,
          roomCount: 1,
        },
      ],
      '2026-12-01',
      'tue',
      [],
      [pendingOnce, approvedAi, hiddenSch, expiredSch],
      [],
      now.getTime(),
    );
    const tueScheduleIds = merged.rooms[0].schedules.tue.map((s) => s.scheduleId).filter(Boolean);
    expect(tueScheduleIds).toEqual(['sch-ai']);
  });
});
