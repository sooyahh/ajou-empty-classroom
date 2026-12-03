import { CAMPUS_MAP_NODES, type CampusMapNode } from '../data/campusMapNodes';
import type {
  Classroom,
  CourseSection,
  CoursesDataset,
  CustomTimeBlock,
  DayKey,
  GapAnchorClass,
  LiveReport,
  MyFreeGap,
  MyTimetableState,
  RoomPolicySummary,
  ScheduleBlockItem,
} from '../types/timetable';
import { DEFAULT_DAY_END_MIN } from './availability';

export const MY_TIMETABLE_STORAGE_KEY = 'ajou_my_timetable_v1';
export const MIN_BETWEEN_GAP_MIN = 30;
export const MIN_EDGE_GAP_MIN = 60;
export const MIN_PARTIAL_GAP_MIN = 60;
export const DEFAULT_TIMETABLE_START_MIN = 9 * 60; // 09:00
export const DEFAULT_TIMETABLE_END_MIN = 18 * 60; // 18:00
export const SCHEDULE_PALETTE_SIZE = 8;

const NODE_BY_CODE = new Map<string, CampusMapNode>(CAMPUS_MAP_NODES.map((n) => [n.code, n]));

export function createEmptyMyTimetable(semesterCode = ''): MyTimetableState {
  return {
    semesterCode,
    courses: [],
    customBlocks: [],
  };
}

export function loadMyTimetable(): MyTimetableState {
  try {
    const raw = localStorage.getItem(MY_TIMETABLE_STORAGE_KEY);
    if (!raw) return createEmptyMyTimetable();
    const parsed = JSON.parse(raw) as Partial<MyTimetableState>;
    const semesterCode = typeof parsed.semesterCode === 'string' ? parsed.semesterCode : '';
    const courses = Array.isArray(parsed.courses)
      ? parsed.courses.filter(
          (c): c is CourseSection =>
            Boolean(c) &&
            typeof c.id === 'string' &&
            typeof c.title === 'string' &&
            Array.isArray(c.slots),
        )
      : [];
    const customBlocks = Array.isArray(parsed.customBlocks)
      ? parsed.customBlocks.filter(
          (b): b is CustomTimeBlock =>
            Boolean(b) &&
            typeof b.id === 'string' &&
            typeof b.title === 'string' &&
            typeof b.day === 'string' &&
            typeof b.startMin === 'number' &&
            typeof b.endMin === 'number' &&
            b.startMin < b.endMin,
        )
      : [];
    return { semesterCode, courses, customBlocks };
  } catch {
    return createEmptyMyTimetable();
  }
}

export function saveMyTimetable(state: MyTimetableState): void {
  try {
    localStorage.setItem(MY_TIMETABLE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function syncMyTimetableWithCatalog(
  state: MyTimetableState,
  catalog: CoursesDataset,
): MyTimetableState {
  if (!state.semesterCode) {
    return { ...state, semesterCode: catalog.semesterCode };
  }
  if (state.semesterCode !== catalog.semesterCode) {
    return state;
  }
  const byId = new Map<string, CourseSection>(catalog.courses.map((c) => [c.id, c]));
  let changed = false;
  const updatedCourses = state.courses.map((existing) => {
    const latest = byId.get(existing.id);
    if (!latest) return existing;
    if (
      latest.rawSchedule !== existing.rawSchedule ||
      latest.professor !== existing.professor ||
      latest.slots.length !== existing.slots.length
    ) {
      changed = true;
      return latest;
    }
    return existing;
  });
  return changed ? { ...state, courses: updatedCourses } : state;
}

function normalizeQuery(text: string): string {
  return text.toLowerCase().replace(/[\s\-_]/g, '');
}

export function searchCourses(
  courses: readonly CourseSection[],
  rawQuery: string,
  limit = 40,
): CourseSection[] {
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];
  const tokens = trimmed.split(/\s+/).map(normalizeQuery).filter(Boolean);
  if (tokens.length === 0) return [];

  const fullQuery = normalizeQuery(trimmed);
  const scored: { course: CourseSection; score: number }[] = [];

  for (const c of courses) {
    const tlsnNorm = normalizeQuery(c.tlsnNo);
    const codeNorm = normalizeQuery(c.courseCode);
    const titleNorm = normalizeQuery(c.title);
    const profNorm = normalizeQuery(c.professor);
    const deptText = [c.department, ...(c.departments ?? [])].join(' ');
    const roomText = c.slots
      .map((s) => `${s.roomShortCode ?? ''} ${s.buildingName ?? ''}`)
      .join(' ');
    const haystack = normalizeQuery(
      `${c.title} ${c.professor} ${c.courseCode} ${c.tlsnNo} ${deptText} ${roomText}`,
    );

    if (!tokens.every((tok) => haystack.includes(tok))) continue;

    let score = 0;
    if (tlsnNorm === fullQuery) score += 1000;
    else if (tlsnNorm.startsWith(fullQuery)) score += 600;
    if (codeNorm === fullQuery) score += 500;
    else if (codeNorm.startsWith(fullQuery)) score += 350;
    if (titleNorm.startsWith(fullQuery)) score += 250;
    else if (titleNorm.includes(fullQuery)) score += 140;
    if (profNorm === fullQuery) score += 120;
    else if (profNorm.includes(fullQuery)) score += 80;

    scored.push({ course: c, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.course.title.localeCompare(b.course.title, 'ko') ||
      a.course.classNo.localeCompare(b.course.classNo, 'ko') ||
      a.course.id.localeCompare(b.course.id),
  );

  return scored.slice(0, limit).map((item) => item.course);
}

function stableColorIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % SCHEDULE_PALETTE_SIZE;
}

export function buildDayScheduleBlocks(state: MyTimetableState, day: DayKey): ScheduleBlockItem[] {
  const items: ScheduleBlockItem[] = [];

  state.courses.forEach((course, idx) => {
    const colorIndex = idx % SCHEDULE_PALETTE_SIZE;
    course.slots.forEach((slot, sIdx) => {
      if (slot.day !== day) return;
      items.push({
        key: `course-${course.id}-${day}-${slot.startMin}-${sIdx}`,
        sourceId: course.id,
        kind: 'COURSE',
        day,
        startMin: slot.startMin,
        endMin: slot.endMin,
        title: course.title,
        subtitle: slot.roomShortCode ?? (course.professor || '온라인/미지정'),
        buildingCode: slot.buildingCode,
        buildingName: slot.buildingName,
        roomShortCode: slot.roomShortCode,
        colorIndex,
      });
    });
  });

  state.customBlocks.forEach((block) => {
    if (block.day !== day) return;
    items.push({
      key: `custom-${block.id}`,
      sourceId: block.id,
      kind: 'CUSTOM',
      day,
      startMin: block.startMin,
      endMin: block.endMin,
      title: block.title,
      subtitle: block.locationLabel ?? '개인 일정',
      buildingCode: block.buildingCode,
      roomShortCode: block.locationLabel,
      colorIndex: stableColorIndex(block.id),
    });
  });

  items.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  return items;
}

export function findConflictingBlocks(
  state: MyTimetableState,
  slots: readonly { day: DayKey; startMin: number; endMin: number }[],
  excludeCourseId?: string,
): ScheduleBlockItem[] {
  const conflicts: ScheduleBlockItem[] = [];
  const seenKeys = new Set<string>();

  for (const target of slots) {
    const dayBlocks = buildDayScheduleBlocks(state, target.day);
    for (const block of dayBlocks) {
      if (excludeCourseId && block.kind === 'COURSE' && block.sourceId === excludeCourseId) {
        continue;
      }
      if (target.startMin < block.endMin && block.startMin < target.endMin) {
        if (!seenKeys.has(block.key)) {
          seenKeys.add(block.key);
          conflicts.push(block);
        }
      }
    }
  }

  return conflicts;
}

function toAnchorClass(block: ScheduleBlockItem, timeMin: number): GapAnchorClass {
  return {
    title: block.title,
    timeMin,
    buildingCode: block.buildingCode,
    buildingName: block.buildingName,
    roomShortCode: block.roomShortCode,
  };
}

interface MergedInterval {
  startMin: number;
  endMin: number;
  firstBlock: ScheduleBlockItem;
  lastBlock: ScheduleBlockItem;
}

export function computeDayFreeGaps(
  state: MyTimetableState,
  day: DayKey,
  options?: {
    dayStartMin?: number;
    dayEndMin?: number;
    minBetweenGapMin?: number;
    minEdgeGapMin?: number;
  },
): MyFreeGap[] {
  const blocks = buildDayScheduleBlocks(state, day);
  if (blocks.length === 0) return [];

  const dayStartMin = options?.dayStartMin ?? DEFAULT_TIMETABLE_START_MIN;
  const dayEndMin = options?.dayEndMin ?? DEFAULT_TIMETABLE_END_MIN;
  const minBetweenGapMin = options?.minBetweenGapMin ?? MIN_BETWEEN_GAP_MIN;
  const minEdgeGapMin = options?.minEdgeGapMin ?? MIN_EDGE_GAP_MIN;

  const merged: MergedInterval[] = [];
  for (const b of blocks) {
    const prev = merged[merged.length - 1];
    if (!prev || b.startMin > prev.endMin) {
      merged.push({
        startMin: b.startMin,
        endMin: b.endMin,
        firstBlock: b,
        lastBlock: b,
      });
    } else {
      if (b.endMin > prev.endMin) {
        prev.endMin = b.endMin;
        prev.lastBlock = b;
      }
    }
  }

  const gaps: MyFreeGap[] = [];

  const first = merged[0];
  if (first.startMin - dayStartMin >= minEdgeGapMin) {
    gaps.push({
      id: `gap-${day}-before-${dayStartMin}-${first.startMin}`,
      kind: 'BEFORE_FIRST',
      day,
      startMin: dayStartMin,
      endMin: first.startMin,
      durationMin: first.startMin - dayStartMin,
      prevClass: null,
      nextClass: toAnchorClass(first.firstBlock, first.startMin),
    });
  }

  for (let i = 0; i < merged.length - 1; i++) {
    const curr = merged[i];
    const next = merged[i + 1];
    const durationMin = next.startMin - curr.endMin;
    if (durationMin >= minBetweenGapMin) {
      gaps.push({
        id: `gap-${day}-between-${curr.endMin}-${next.startMin}`,
        kind: 'BETWEEN_CLASSES',
        day,
        startMin: curr.endMin,
        endMin: next.startMin,
        durationMin,
        prevClass: toAnchorClass(curr.lastBlock, curr.endMin),
        nextClass: toAnchorClass(next.firstBlock, next.startMin),
      });
    }
  }

  const last = merged[merged.length - 1];
  if (dayEndMin - last.endMin >= minEdgeGapMin) {
    gaps.push({
      id: `gap-${day}-after-${last.endMin}-${dayEndMin}`,
      kind: 'AFTER_LAST',
      day,
      startMin: last.endMin,
      endMin: dayEndMin,
      durationMin: dayEndMin - last.endMin,
      prevClass: toAnchorClass(last.lastBlock, last.endMin),
      nextClass: null,
    });
  }

  return gaps;
}

export function computeBuildingDistance(
  codeA: string | undefined,
  codeB: string | undefined,
): number | null {
  if (!codeA || !codeB) return null;
  if (codeA === codeB) return 0;
  const na = NODE_BY_CODE.get(codeA);
  const nb = NODE_BY_CODE.get(codeB);
  if (!na || !nb) return null;
  // 1800x1005 지도 비율 보정
  const dx = (na.x - nb.x) * 1.79;
  const dy = na.y - nb.y;
  return Math.hypot(dx, dy);
}

export type GapRoomTier = 'FULL' | 'PARTIAL' | 'NONE';

export interface GapRoomEvaluation {
  tier: GapRoomTier;
  /** windowStartMin부터 실제로 비어 있는 분 수 */
  usableMinutes: number;
  /** 다음 수업/제보로 인해 비워줘야 하는 시각 (오늘 남은 일정이 없으면 null) */
  usableUntilMin: number | null;
  isFreeRestOfDay: boolean;
}

export function evaluateRoomForGap(
  room: Classroom,
  day: DayKey,
  windowStartMin: number,
  windowEndMin: number,
  activeReports: LiveReport[] = [],
  dayEndMin: number = DEFAULT_DAY_END_MIN,
): GapRoomEvaluation {
  if (windowEndMin <= windowStartMin) {
    return {
      tier: 'NONE',
      usableMinutes: 0,
      usableUntilMin: windowStartMin,
      isFreeRestOfDay: false,
    };
  }

  const sessions = [...(room.schedules[day] ?? [])].sort(
    (a, b) => a.startMin - b.startMin || a.endMin - b.endMin,
  );
  const lockReports = activeReports.filter((r) => r.reportType === 'LOCKED');

  // windowStartMin 시점에 이미 사용 중이거나 잠김 제보가 있으면 제외
  const occupiedAtStart = sessions.some(
    (s) => s.startMin <= windowStartMin && windowStartMin < s.endMin,
  );
  const lockedAtStart = lockReports.some(
    (r) => r.startMin <= windowStartMin && windowStartMin < r.endMin,
  );
  if (occupiedAtStart || lockedAtStart) {
    return {
      tier: 'NONE',
      usableMinutes: 0,
      usableUntilMin: windowStartMin,
      isFreeRestOfDay: false,
    };
  }

  let nextBusyStartMin: number | null = null;
  for (const s of sessions) {
    if (s.startMin > windowStartMin) {
      nextBusyStartMin =
        nextBusyStartMin === null ? s.startMin : Math.min(nextBusyStartMin, s.startMin);
      break;
    }
  }
  for (const r of lockReports) {
    if (r.startMin > windowStartMin) {
      nextBusyStartMin =
        nextBusyStartMin === null ? r.startMin : Math.min(nextBusyStartMin, r.startMin);
    }
  }

  const isFreeRestOfDay = nextBusyStartMin === null;
  const effectiveEnd = Math.max(dayEndMin, windowEndMin);
  const usableMinutes =
    nextBusyStartMin === null
      ? Math.max(0, effectiveEnd - windowStartMin)
      : nextBusyStartMin - windowStartMin;

  if (nextBusyStartMin === null || nextBusyStartMin >= windowEndMin) {
    return {
      tier: 'FULL',
      usableMinutes,
      usableUntilMin: nextBusyStartMin,
      isFreeRestOfDay,
    };
  }

  if (usableMinutes >= MIN_PARTIAL_GAP_MIN) {
    return {
      tier: 'PARTIAL',
      usableMinutes,
      usableUntilMin: nextBusyStartMin,
      isFreeRestOfDay: false,
    };
  }

  return {
    tier: 'NONE',
    usableMinutes,
    usableUntilMin: nextBusyStartMin,
    isFreeRestOfDay: false,
  };
}

export interface RankedGapRoom {
  room: Classroom;
  policySummary: RoomPolicySummary;
  evaluation: GapRoomEvaluation;
  proximityBadge: string | null;
  routeDistance: number;
  sameBuildingPriority: number; // 0: both/next/prev match, 1: nearby/other
}

export interface RankRoomsForGapParams {
  rooms: readonly { room: Classroom; policySummary: RoomPolicySummary }[];
  gap: MyFreeGap;
  windowStartMin: number;
  reportsByRoomOnDate: Record<string, LiveReport[]>;
  excludeSpecial?: boolean;
  excludeRestricted?: boolean;
  selectedBuilding?: string;
}

function computeProximityInfo(
  roomBuildingCode: string,
  prevBuildingCode: string | undefined,
  nextBuildingCode: string | undefined,
): { badge: string | null; routeDistance: number; sameBuildingPriority: number } {
  const hasPrev = Boolean(prevBuildingCode && NODE_BY_CODE.has(prevBuildingCode));
  const hasNext = Boolean(nextBuildingCode && NODE_BY_CODE.has(nextBuildingCode));

  if (hasPrev && hasNext && prevBuildingCode && nextBuildingCode) {
    const matchesPrev = roomBuildingCode === prevBuildingCode;
    const matchesNext = roomBuildingCode === nextBuildingCode;
    const dPrev = computeBuildingDistance(roomBuildingCode, prevBuildingCode) ?? 999;
    const dNext = computeBuildingDistance(roomBuildingCode, nextBuildingCode) ?? 999;
    const routeDistance = dPrev + dNext;

    if (matchesPrev && matchesNext) {
      return { badge: '직전·다음 수업 건물', routeDistance, sameBuildingPriority: 0 };
    }
    if (matchesNext) {
      return { badge: '다음 수업 건물', routeDistance, sameBuildingPriority: 0 };
    }
    if (matchesPrev) {
      return { badge: '직전 수업 건물', routeDistance, sameBuildingPriority: 0 };
    }

    const directDist = computeBuildingDistance(prevBuildingCode, nextBuildingCode) ?? 0;
    const detour = routeDistance - directDist;
    const isOnRoute = detour <= 30 || (directDist > 0 && routeDistance <= directDist * 1.45);
    return {
      badge: isOnRoute ? '동선 근처' : null,
      routeDistance,
      sameBuildingPriority: 1,
    };
  }

  if (hasNext && nextBuildingCode) {
    const dNext = computeBuildingDistance(roomBuildingCode, nextBuildingCode) ?? 999;
    if (roomBuildingCode === nextBuildingCode) {
      return { badge: '다음 수업 건물', routeDistance: 0, sameBuildingPriority: 0 };
    }
    return {
      badge: dNext <= 26 ? '근처 건물' : null,
      routeDistance: dNext,
      sameBuildingPriority: 1,
    };
  }

  if (hasPrev && prevBuildingCode) {
    const dPrev = computeBuildingDistance(roomBuildingCode, prevBuildingCode) ?? 999;
    if (roomBuildingCode === prevBuildingCode) {
      return { badge: '직전 수업 건물', routeDistance: 0, sameBuildingPriority: 0 };
    }
    return {
      badge: dPrev <= 26 ? '근처 건물' : null,
      routeDistance: dPrev,
      sameBuildingPriority: 1,
    };
  }

  return { badge: null, routeDistance: 0, sameBuildingPriority: 1 };
}

export function rankRoomsForGap({
  rooms,
  gap,
  windowStartMin,
  reportsByRoomOnDate,
  excludeSpecial = false,
  excludeRestricted = false,
  selectedBuilding = 'all',
}: RankRoomsForGapParams): { full: RankedGapRoom[]; partial: RankedGapRoom[] } {
  const full: RankedGapRoom[] = [];
  const partial: RankedGapRoom[] = [];

  const prevCode = gap.prevClass?.buildingCode;
  const nextCode = gap.nextClass?.buildingCode;

  for (const { room, policySummary } of rooms) {
    if (selectedBuilding !== 'all' && room.buildingCode !== selectedBuilding) continue;
    if (excludeSpecial && room.isSpecialRoom) continue;
    if (excludeRestricted && policySummary.hasRestricted) continue;

    const reps = reportsByRoomOnDate[room.id] ?? [];
    const evaluation = evaluateRoomForGap(room, gap.day, windowStartMin, gap.endMin, reps);
    if (evaluation.tier === 'NONE') continue;

    const prox = computeProximityInfo(room.buildingCode, prevCode, nextCode);
    const ranked: RankedGapRoom = {
      room,
      policySummary,
      evaluation,
      proximityBadge: prox.badge,
      routeDistance: prox.routeDistance,
      sameBuildingPriority: prox.sameBuildingPriority,
    };

    if (evaluation.tier === 'FULL') full.push(ranked);
    else partial.push(ranked);
  }

  const comparator = (a: RankedGapRoom, b: RankedGapRoom): number => {
    const safetyRank = (item: RankedGapRoom) => {
      if (item.policySummary.hasRestricted) return 2;
      if (item.policySummary.hasCaution) return 1;
      return 0;
    };
    const sa = safetyRank(a);
    const sb = safetyRank(b);
    if (sa !== sb) return sa - sb;

    // 실습실·특수공간은 평시 잠긴 경우가 많아 가장 후순위
    if (a.room.isSpecialRoom !== b.room.isSpecialRoom) {
      return a.room.isSpecialRoom ? 1 : -1;
    }

    if (a.sameBuildingPriority !== b.sameBuildingPriority) {
      return a.sameBuildingPriority - b.sameBuildingPriority;
    }

    if (Math.abs(a.routeDistance - b.routeDistance) > 0.5) {
      return a.routeDistance - b.routeDistance;
    }

    const floorDistA = Math.abs(a.room.floor - 1);
    const floorDistB = Math.abs(b.room.floor - 1);
    if (floorDistA !== floorDistB) return floorDistA - floorDistB;

    if (a.evaluation.isFreeRestOfDay !== b.evaluation.isFreeRestOfDay) {
      return a.evaluation.isFreeRestOfDay ? -1 : 1;
    }
    return b.evaluation.usableMinutes - a.evaluation.usableMinutes;
  };

  full.sort(comparator);
  partial.sort(comparator);

  return { full, partial };
}
