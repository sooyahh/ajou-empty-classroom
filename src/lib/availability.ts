import {
  DAY_KEYS,
  type BuildingClosure,
  type BuildingInfo,
  type Classroom,
  type CommunitySchedule,
  type CommunityScheduleScope,
  type DayKey,
  type ExamPeriod,
  type LectureSession,
  type LiveReport,
  type NoticeEvent,
  type RoomAvailability,
  type RoomMeta,
  type TimelineSegment,
} from '../types/timetable';

const DEFAULT_DAY_START_MIN = 8 * 60; // 08:00
export const DEFAULT_DAY_END_MIN = 22 * 60; // 22:00
const SOON_THRESHOLD_MIN = 15;
const BACK_TO_BACK_GAP_MIN = 10;

export function getDayKeyFromDate(date: Date): DayKey {
  const map: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return map[date.getDay()];
}

export function getDayKeyFromYmd(ymd: string): DayKey {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return getDayKeyFromDate(new Date());
  return getDayKeyFromDate(new Date(y, m - 1, d));
}

export function formatDateYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDateForDayInSameWeek(baseDateYmd: string, targetDay: DayKey): string {
  const [y, m, d] = baseDateYmd.split('-').map(Number);
  const base = y && m && d ? new Date(y, m - 1, d) : new Date();
  // Monday-based week index: mon=0 .. sun=6
  const currentIdx = DAY_KEYS.indexOf(getDayKeyFromDate(base));
  const targetIdx = DAY_KEYS.indexOf(targetDay);
  const diff = targetIdx - currentIdx;
  const result = new Date(base.getFullYear(), base.getMonth(), base.getDate() + diff);
  return formatDateYmd(result);
}

export function getMinutesFromDate(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

export function findActiveExamPeriod(
  targetDateYmd: string,
  examPeriods: ExamPeriod[],
): ExamPeriod | null {
  for (const period of examPeriods) {
    if (period.startDate <= targetDateYmd && targetDateYmd <= period.endDate) {
      return period;
    }
  }
  return null;
}

export function formatMinutes(min: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDurationKo(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h > 0 && m > 0) return `${h}시간 ${m}분`;
  if (h > 0) return `${h}시간`;
  return `${m}분`;
}

export function isUpcomingNoticeEvent(ev: NoticeEvent, nowDate: Date): boolean {
  const todayYmd = formatDateYmd(nowDate);
  const nowMin = getMinutesFromDate(nowDate);
  return ev.date > todayYmd || (ev.date === todayYmd && ev.endMin > nowMin);
}

export function isUpcomingBuildingClosure(cl: BuildingClosure, nowDate: Date): boolean {
  const todayYmd = formatDateYmd(nowDate);
  const nowMin = getMinutesFromDate(nowDate);
  return cl.date > todayYmd || (cl.date === todayYmd && cl.endMin > nowMin);
}

export function isUpcomingExamPeriod(ep: ExamPeriod, nowDate: Date): boolean {
  const todayYmd = formatDateYmd(nowDate);
  return ep.endDate >= todayYmd;
}

/**
 * 시험기간 바로가기로 이동할 날짜. 이미 진행 중인 기간이면 지난 시작일 대신 오늘로 이동해요.
 */
export function getExamPeriodJumpDate(ep: ExamPeriod, todayYmd: string): string {
  if (ep.startDate <= todayYmd && todayYmd <= ep.endDate) return todayYmd;
  return ep.startDate;
}

const WEEKLY_SCHEDULE_TTL_DAYS = 28;
export const REPORT_HIDE_THRESHOLD = 2;

export function getRequiredConfirmations(scope: CommunityScheduleScope): number {
  return scope === 'WEEKLY' ? 4 : 3;
}

export function computeScheduleExpiresAt(
  scope: CommunityScheduleScope,
  date?: string,
  nowDate: Date = new Date(),
): string {
  if (scope === 'WEEKLY') {
    return new Date(nowDate.getTime() + WEEKLY_SCHEDULE_TTL_DAYS * 24 * 60 * 60_000).toISOString();
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const parsed = Date.parse(`${date}T23:59:59+09:00`);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date(nowDate.getTime() + 2 * 24 * 60 * 60_000).toISOString();
}

function isScheduleExpired(sch: CommunitySchedule, nowDate: Date): boolean {
  if (!sch.expiresAt) return false;
  const exp = Date.parse(sch.expiresAt);
  return !Number.isNaN(exp) && exp <= nowDate.getTime();
}

export function isUpcomingCommunitySchedule(sch: CommunitySchedule, nowDate: Date): boolean {
  if (sch.status === 'HIDDEN') return false;
  if (isScheduleExpired(sch, nowDate)) return false;
  if (sch.scope === 'WEEKLY') return true;
  if (!sch.date) return false;
  const todayYmd = formatDateYmd(nowDate);
  const nowMin = getMinutesFromDate(nowDate);
  return sch.date > todayYmd || (sch.date === todayYmd && sch.endMin > nowMin);
}

export function isActiveLiveReport(rep: LiveReport, nowDate: Date): boolean {
  const exp = Date.parse(rep.expiresAt);
  if (!Number.isNaN(exp) && exp <= nowDate.getTime()) return false;
  const todayYmd = formatDateYmd(nowDate);
  const nowMin = getMinutesFromDate(nowDate);
  return rep.date > todayYmd || (rep.date === todayYmd && rep.endMin > nowMin);
}

export function isVerifiedCommunitySchedule(
  sch: CommunitySchedule,
  nowDate: Date = new Date(),
): boolean {
  if (sch.status === 'HIDDEN') return false;
  if (isScheduleExpired(sch, nowDate)) return false;
  if (sch.status === 'APPROVED') return true;
  if (sch.status === 'PENDING') return false;
  return (sch.confirmations ?? 1) >= getRequiredConfirmations(sch.scope);
}

export function getPendingCommunitySchedulesForRoom(
  schedules: CommunitySchedule[],
  roomId: string,
  targetDate: string,
  targetDay: DayKey,
  nowDate: Date = new Date(),
): CommunitySchedule[] {
  return schedules.filter((sch) => {
    if (sch.roomId !== roomId) return false;
    if (sch.status === 'HIDDEN' || isVerifiedCommunitySchedule(sch, nowDate)) return false;
    if (isScheduleExpired(sch, nowDate)) return false;
    const matchesOnce = sch.scope === 'ONCE' && sch.date === targetDate;
    const matchesWeekly = sch.scope === 'WEEKLY' && sch.day === targetDay;
    return matchesOnce || matchesWeekly;
  });
}

interface MergedCampusData {
  rooms: Classroom[];
  buildings: BuildingInfo[];
  reportsByRoomOnDate: Record<string, LiveReport[]>;
}

function compareSessions(a: LectureSession, b: LectureSession): number {
  return a.startMin - b.startMin || a.endMin - b.endMin;
}

function getSortedSessions(sessions: readonly LectureSession[]): readonly LectureSession[] {
  for (let i = 1; i < sessions.length; i++) {
    if (compareSessions(sessions[i - 1], sessions[i]) > 0) {
      return [...sessions].sort(compareSessions);
    }
  }
  return sessions;
}

function createEmptyRoom(meta: RoomMeta): Classroom {
  return {
    ...meta,
    isSpecialRoom: false,
    roomNote: '',
    schedules: {
      mon: [],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    },
  };
}

/**
 * Merge regular semester timetable with date-matched Ajou notice events,
 * building access closures, user-registered club/makeup schedules (ONCE or WEEKLY),
 * and active live reports.
 */
export function mergeRoomsWithExternalEvents(
  baseRooms: Classroom[],
  baseBuildings: BuildingInfo[],
  targetDate: string,
  targetDay: DayKey,
  noticeEvents: NoticeEvent[],
  communitySchedules: CommunitySchedule[],
  liveReports: LiveReport[],
  nowMs: number = Date.now(),
  buildingClosures: BuildingClosure[] = [],
): MergedCampusData {
  const roomMap = new Map<string, Classroom>();
  for (const r of baseRooms) {
    roomMap.set(r.id, {
      ...r,
      schedules: {
        ...r.schedules,
        [targetDay]: [...(r.schedules[targetDay] ?? [])],
      },
    });
  }

  const buildingMap = new Map<string, BuildingInfo>();
  for (const b of baseBuildings) {
    buildingMap.set(b.code, { ...b });
  }

  const dirtyRoomIds = new Set<string>();

  const ensureRoom = (meta: RoomMeta): Classroom => {
    const existing = roomMap.get(meta.id);
    if (existing) return existing;
    const created = createEmptyRoom(meta);
    roomMap.set(meta.id, created);
    const b = buildingMap.get(meta.buildingCode);
    if (b) {
      b.roomCount += 1;
    } else {
      buildingMap.set(meta.buildingCode, {
        code: meta.buildingCode,
        name: meta.buildingName,
        shortName: meta.shortName,
        roomCount: 1,
      });
    }
    return created;
  };

  // 1. Overlay non-exam notice events matching targetDate
  for (const ev of noticeEvents) {
    const room = ensureRoom(ev.room);
    if (ev.date !== targetDate) continue;

    room.schedules[targetDay].push({
      startMin: ev.startMin,
      endMin: ev.endMin,
      title: ev.title,
      professor: ev.department || '학교 공지',
      department: ev.category,
      courseCode: `NOTICE-${ev.articleNo}`,
      level: 'undergrad',
      rawTime: `${formatMinutes(ev.startMin)}~${formatMinutes(ev.endMin)}`,
      source: 'NOTICE',
      sourceUrl: ev.sourceUrl,
      noticeTitle: ev.noticeTitle,
      organization: ev.department,
    });
    dirtyRoomIds.add(room.id);
  }

  // 1-1. Block every room of a closed building for the closure window (e.g. 논술고사 고사건물)
  for (const cl of buildingClosures) {
    if (cl.date !== targetDate) continue;
    const closedCodes = new Set(cl.buildings.map((b) => b.code));
    for (const room of roomMap.values()) {
      if (!closedCodes.has(room.buildingCode)) continue;
      room.schedules[targetDay].push({
        startMin: cl.startMin,
        endMin: cl.endMin,
        title: `[출입 통제] ${cl.title}`,
        professor: '학교 공지',
        department: '건물 출입 통제',
        courseCode: `CLOSURE-${cl.articleNo}`,
        level: 'undergrad',
        rawTime: `${formatMinutes(cl.startMin)}~${formatMinutes(cl.endMin)}`,
        source: 'CLOSURE',
        sourceUrl: cl.sourceUrl,
        noticeTitle: cl.noticeTitle,
      });
      dirtyRoomIds.add(room.id);
    }
  }

  // 2. Overlay verified community schedules (CLUB / MAKEUP / SEMINAR)
  const nowDate = new Date(nowMs);
  for (const sch of communitySchedules) {
    if (!isVerifiedCommunitySchedule(sch, nowDate)) continue;
    const room = ensureRoom(sch.roomSnapshot);
    const matchesOnce = sch.scope === 'ONCE' && sch.date === targetDate;
    const matchesWeekly = sch.scope === 'WEEKLY' && sch.day === targetDay;
    if (!matchesOnce && !matchesWeekly) continue;

    room.schedules[targetDay].push({
      startMin: sch.startMin,
      endMin: sch.endMin,
      title: sch.title,
      professor: sch.organization,
      department:
        sch.category === 'CLUB'
          ? '동아리/소학회'
          : sch.category === 'MAKEUP'
            ? '보강/시험'
            : '세미나/학생회',
      courseCode: sch.id,
      level: 'undergrad',
      rawTime: sch.scope === 'WEEKLY' ? '매주 정기' : (sch.date ?? ''),
      source: sch.category,
      organization: sch.organization,
      scheduleId: sch.id,
    });
    dirtyRoomIds.add(room.id);
  }

  // 3. Collect active live reports on targetDate
  const reportsByRoomOnDate: Record<string, LiveReport[]> = {};
  for (const rep of liveReports) {
    const exp = Date.parse(rep.expiresAt);
    if (!Number.isNaN(exp) && exp <= nowMs) continue;
    if (rep.date !== targetDate) continue;

    if (!reportsByRoomOnDate[rep.roomId]) {
      reportsByRoomOnDate[rep.roomId] = [];
    }
    reportsByRoomOnDate[rep.roomId].push(rep);

    if (rep.reportType === 'IN_USE') {
      const room = roomMap.get(rep.roomId);
      if (room) {
        room.schedules[targetDay].push({
          startMin: rep.startMin,
          endMin: rep.endMin,
          title: rep.reason ? `[현장 제보] ${rep.reason}` : '[현장 제보] 현재 사용 중',
          professor: `학생 제보 (공감 ${rep.upvotes})`,
          department: '실시간 제보',
          courseCode: rep.id,
          level: 'undergrad',
          rawTime: `${formatMinutes(rep.startMin)}~${formatMinutes(rep.endMin)}`,
          source: 'LIVE_REPORT',
          reportId: rep.id,
        });
        dirtyRoomIds.add(room.id);
      }
    }
  }

  // Sort targetDay schedules only for rooms that received external events
  for (const roomId of dirtyRoomIds) {
    roomMap.get(roomId)?.schedules[targetDay].sort(compareSessions);
  }

  const buildings = Array.from(buildingMap.values()).sort(
    (a, b) => b.roomCount - a.roomCount || a.name.localeCompare(b.name, 'ko'),
  );

  return {
    rooms: Array.from(roomMap.values()),
    buildings,
    reportsByRoomOnDate,
  };
}

export function evaluateRoomAvailability(
  room: Classroom,
  day: DayKey,
  queryMin: number,
  dayEndMin: number = DEFAULT_DAY_END_MIN,
  activeReports: LiveReport[] = [],
): RoomAvailability {
  const sessions = getSortedSessions(room.schedules[day] ?? []);

  // Check if room is reported LOCKED at queryMin
  const activeLockReport =
    activeReports.find(
      (r) => r.reportType === 'LOCKED' && r.startMin <= queryMin && queryMin < r.endMin,
    ) ?? null;

  // Check if currently occupied
  let currentIdx = -1;
  for (let i = 0; i < sessions.length; i++) {
    if (sessions[i].startMin <= queryMin && queryMin < sessions[i].endMin) {
      currentIdx = i;
      break;
    }
  }

  if (currentIdx !== -1) {
    const currentSession = sessions[currentIdx];
    const prevSession = currentIdx > 0 ? sessions[currentIdx - 1] : null;
    const nextSession = currentIdx + 1 < sessions.length ? sessions[currentIdx + 1] : null;

    let chainEndMin = currentSession.endMin;
    for (let j = currentIdx + 1; j < sessions.length; j++) {
      if (sessions[j].startMin - chainEndMin <= BACK_TO_BACK_GAP_MIN) {
        chainEndMin = Math.max(chainEndMin, sessions[j].endMin);
      } else {
        break;
      }
    }

    return {
      status: 'OCCUPIED',
      currentSession,
      prevSession,
      nextSession,
      currentEndsInMinutes: currentSession.endMin - queryMin,
      nextEmptyAtMin: chainEndMin,
      emptyUntilMin: null,
      freeMinutes: 0,
      isFreeRestOfDay: false,
      activeLockReport,
      activeReports,
    };
  }

  // Not occupied -> find prevSession and nextSession
  let prevSession: LectureSession | null = null;
  let nextSession: LectureSession | null = null;

  for (const s of sessions) {
    if (s.endMin <= queryMin) {
      if (!prevSession || s.endMin > prevSession.endMin) {
        prevSession = s;
      }
    } else if (s.startMin > queryMin) {
      if (!nextSession || s.startMin < nextSession.startMin) {
        nextSession = s;
      }
    }
  }

  if (activeLockReport) {
    return {
      status: 'LOCKED',
      currentSession: null,
      prevSession,
      nextSession,
      currentEndsInMinutes: null,
      nextEmptyAtMin: activeLockReport.endMin,
      emptyUntilMin: null,
      freeMinutes: 0,
      isFreeRestOfDay: false,
      activeLockReport,
      activeReports,
    };
  }

  if (nextSession) {
    const freeMinutes = nextSession.startMin - queryMin;
    const status = freeMinutes <= SOON_THRESHOLD_MIN ? 'SOON_OCCUPIED' : 'EMPTY';
    return {
      status,
      currentSession: null,
      prevSession,
      nextSession,
      currentEndsInMinutes: null,
      nextEmptyAtMin: null,
      emptyUntilMin: nextSession.startMin,
      freeMinutes,
      isFreeRestOfDay: false,
      activeLockReport: null,
      activeReports,
    };
  }

  const effectiveEnd = Math.max(dayEndMin, queryMin);
  return {
    status: 'EMPTY',
    currentSession: null,
    prevSession,
    nextSession: null,
    currentEndsInMinutes: null,
    nextEmptyAtMin: null,
    emptyUntilMin: null,
    freeMinutes: Math.max(0, effectiveEnd - queryMin),
    isFreeRestOfDay: true,
    activeLockReport: null,
    activeReports,
  };
}

export function buildDayTimeline(
  room: Classroom,
  day: DayKey,
  startMin: number = DEFAULT_DAY_START_MIN,
  endMin: number = DEFAULT_DAY_END_MIN,
): TimelineSegment[] {
  const sessions = getSortedSessions(room.schedules[day] ?? []);

  const segments: TimelineSegment[] = [];
  let cursor = startMin;

  for (const session of sessions) {
    if (session.startMin > cursor) {
      const gap = session.startMin - cursor;
      if (gap >= 15) {
        segments.push({
          type: 'EMPTY',
          startMin: cursor,
          endMin: session.startMin,
        });
      }
    }
    segments.push({
      type: 'LECTURE',
      startMin: session.startMin,
      endMin: session.endMin,
      session,
    });
    cursor = Math.max(cursor, session.endMin);
  }

  if (endMin > cursor) {
    const tailGap = endMin - cursor;
    if (tailGap >= 15) {
      segments.push({
        type: 'EMPTY',
        startMin: cursor,
        endMin,
      });
    }
  }

  return segments;
}

function normalizeSearchText(text: string): string {
  return text.toLowerCase().replace(/[\s\-_관호]/g, '');
}

export function matchesRoomSearch(room: Classroom, rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const tokens = trimmed.split(/\s+/).map(normalizeSearchText).filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = [
    room.displayName,
    room.shortCode,
    room.buildingName,
    room.shortName,
    room.roomNumber,
    `${room.buildingName}${room.roomNumber}`,
    `${room.shortName}${room.roomNumber}`,
    room.floorLabel,
    room.floor < 0 ? `${room.buildingName}지하` : '',
    room.floor < 0 ? `${room.shortName}지하` : '',
  ]
    .join('\n')
    .toLowerCase()
    .replace(/[ \t\-_관호]/g, '');

  return tokens.every((tok) => haystack.includes(tok));
}

export interface TimelineRange {
  startMin: number;
  endMin: number;
}

export type TimelineBarKind = 'LECTURE_PAST' | 'LECTURE' | 'LECTURE_SOON' | 'FREE';

interface TimelineBarBlock {
  kind: TimelineBarKind;
  startMin: number;
  endMin: number;
}

const TIMELINE_MIN_START = 9 * 60; // 09:00
const TIMELINE_MIN_END = 18 * 60; // 18:00
/** 이보다 짧은 수업 사이 빈 틈은 막대에서 생략합니다. */
const TIMELINE_MIN_FREE_GAP = 20;

/**
 * 목록 하나(건물 그룹·즐겨찾기 등)에 속한 강의실들이 함께 쓸 타임라인 축 범위.
 * 그날 가장 이른 시작 ~ 가장 늦은 종료를 정시로 맞추고, 최소 09~18시를 보장하며
 * 조회 시각이 축 밖으로 나가지 않도록 포함합니다.
 */
export function computeTimelineRange(
  rooms: readonly Classroom[],
  day: DayKey,
  queryMin?: number,
): TimelineRange {
  let start = TIMELINE_MIN_START;
  let end = TIMELINE_MIN_END;
  for (const room of rooms) {
    for (const s of room.schedules[day] ?? []) {
      if (s.startMin < start) start = s.startMin;
      if (s.endMin > end) end = s.endMin;
    }
  }
  if (queryMin !== undefined) {
    if (queryMin < start) start = queryMin;
    if (queryMin > end) end = queryMin;
  }
  start = Math.max(0, Math.floor(start / 60) * 60);
  end = Math.min(1440, Math.ceil(end / 60) * 60);
  return { startMin: start, endMin: end };
}

/**
 * 강의실 한 줄의 타임라인 막대 블록. 지난 수업은 흐리게, 다가오는 수업은 회색,
 * `soonStartMin`에 시작하는 수업은 '곧 수업'으로, 조회 시각 이후 빈 시간은 FREE로 표시합니다.
 */
export function buildTimelineBar(
  sessions: readonly LectureSession[],
  range: TimelineRange,
  queryMin: number,
  soonStartMin: number | null = null,
): TimelineBarBlock[] {
  const clip = (a: number, b: number): [number, number] | null => {
    const s = Math.max(a, range.startMin);
    const e = Math.min(b, range.endMin);
    return e > s ? [s, e] : null;
  };
  const sorted = getSortedSessions(sessions);
  const blocks: TimelineBarBlock[] = [];

  for (const s of sorted) {
    const c = clip(s.startMin, s.endMin);
    if (!c) continue;
    const kind: TimelineBarKind =
      s.endMin <= queryMin
        ? 'LECTURE_PAST'
        : soonStartMin !== null && s.startMin === soonStartMin
          ? 'LECTURE_SOON'
          : 'LECTURE';
    blocks.push({ kind, startMin: c[0], endMin: c[1] });
  }

  const firstFreeStart = Math.max(queryMin, range.startMin);
  let cursor = firstFreeStart;
  for (const s of sorted) {
    if (s.endMin <= cursor) continue;
    if (s.startMin > cursor) {
      const c = clip(cursor, s.startMin);
      // 수업 사이 쉬는 시간처럼 짧은 틈은 실제로 쓸 수 없으니 표시하지 않는다(지금 이어지는 틈은 예외).
      if (c && (c[0] === firstFreeStart || c[1] - c[0] >= TIMELINE_MIN_FREE_GAP)) {
        blocks.push({ kind: 'FREE', startMin: c[0], endMin: c[1] });
      }
    }
    cursor = Math.max(cursor, s.endMin);
  }
  const tail = clip(cursor, range.endMin);
  if (tail && (tail[0] === firstFreeStart || tail[1] - tail[0] >= TIMELINE_MIN_FREE_GAP)) {
    blocks.push({ kind: 'FREE', startMin: tail[0], endMin: tail[1] });
  }

  return blocks;
}

/** 축 눈금: 3시간 등간격(0·3·6·…·21·24시). 범위 안의 배수만 표시한다. */
export function getTimelineTicks(range: TimelineRange): number[] {
  const step = 180;
  const first = Math.ceil(range.startMin / step) * step;
  const ticks: number[] = [];
  for (let t = first; t <= range.endMin; t += step) {
    ticks.push(t);
  }
  // 범위가 3시간보다 짧아 배수가 하나도 없으면 양 끝만 표기
  if (ticks.length === 0) {
    return [range.startMin, range.endMin];
  }
  return ticks;
}
