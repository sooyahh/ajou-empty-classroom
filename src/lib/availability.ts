import {
  DAY_KEYS,
  type BuildingInfo,
  type Classroom,
  type CommunitySchedule,
  type DayKey,
  type ExamPeriod,
  type LectureSession,
  type LiveReport,
  type NoticeEvent,
  type RoomAvailability,
  type RoomMeta,
  type TimelineSegment,
} from '../types/timetable';

export const DEFAULT_DAY_START_MIN = 8 * 60; // 08:00
export const DEFAULT_DAY_END_MIN = 22 * 60; // 22:00
export const SOON_THRESHOLD_MIN = 15;
export const BACK_TO_BACK_GAP_MIN = 10;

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

export interface MergedCampusData {
  rooms: Classroom[];
  buildings: BuildingInfo[];
  reportsByRoomOnDate: Record<string, LiveReport[]>;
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
 * user-registered club/makeup schedules (ONCE or WEEKLY), and active live reports.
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
): MergedCampusData {
  const roomMap = new Map<string, Classroom>();
  for (const r of baseRooms) {
    roomMap.set(r.id, {
      ...r,
      schedules: {
        mon: [...(r.schedules.mon ?? [])],
        tue: [...(r.schedules.tue ?? [])],
        wed: [...(r.schedules.wed ?? [])],
        thu: [...(r.schedules.thu ?? [])],
        fri: [...(r.schedules.fri ?? [])],
        sat: [...(r.schedules.sat ?? [])],
        sun: [...(r.schedules.sun ?? [])],
      },
    });
  }

  const buildingMap = new Map<string, BuildingInfo>();
  for (const b of baseBuildings) {
    buildingMap.set(b.code, { ...b });
  }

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
  }

  // 2. Overlay community schedules (CLUB / MAKEUP / SEMINAR)
  for (const sch of communitySchedules) {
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
      rawTime: sch.scope === 'WEEKLY' ? '매주 정기' : sch.date ?? '',
      source: sch.category,
      organization: sch.organization,
      scheduleId: sch.id,
    });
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
      }
    }
  }

  // Sort targetDay schedules for every room
  for (const room of roomMap.values()) {
    room.schedules[targetDay].sort(
      (a, b) => a.startMin - b.startMin || a.endMin - b.endMin,
    );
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
  const sessions = [...(room.schedules[day] ?? [])].sort(
    (a, b) => a.startMin - b.startMin || a.endMin - b.endMin,
  );

  // Check if room is reported LOCKED at queryMin
  const activeLockReport =
    activeReports.find(
      (r) =>
        r.reportType === 'LOCKED' && r.startMin <= queryMin && queryMin < r.endMin,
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
  const sessions = [...(room.schedules[day] ?? [])].sort(
    (a, b) => a.startMin - b.startMin || a.endMin - b.endMin,
  );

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
  return text
    .toLowerCase()
    .replace(/[\s\-_]/g, '')
    .replace(/관/g, '')
    .replace(/호/g, '');
}

export function matchesRoomSearch(room: Classroom, rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const q = normalizeSearchText(trimmed);
  if (!q) return true;

  const candidates = [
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
  ].map(normalizeSearchText);

  const tokens = trimmed
    .split(/\s+/)
    .map(normalizeSearchText)
    .filter(Boolean);

  if (tokens.length > 1) {
    const combined = candidates.join(' ');
    return tokens.every((tok) => combined.includes(tok));
  }

  return candidates.some((c) => c.includes(q));
}
