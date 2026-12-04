import type { DayKey, MyTimetableState, ScheduleBlockItem } from '../types/timetable';
import { DEFAULT_TIMETABLE_END_MIN, DEFAULT_TIMETABLE_START_MIN } from './myTimetable';

/** 내 시간표 격자 공통 값과 계산 (MyTimetableModal·MyTimetableGrid에서 사용) */

export const PIXELS_PER_HOUR = 60;
export const SNAP_MIN = 30;

const WEEKDAYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

// 수업 블록: 과목 박스 C (화이트 글래스) 상단 컬러 도트 (index.css 의 --color-course-* 토큰)
export const COURSE_DOTS = [
  'bg-course-1-bar',
  'bg-course-2-bar',
  'bg-course-3-bar',
  'bg-course-4-bar',
  'bg-course-5-bar',
] as const;

export function snapMinutes(min: number): number {
  return Math.round(min / SNAP_MIN) * SNAP_MIN;
}

/** 좁은 공강 칸용 짧은 시간 표기 (예: 4h 45m) */
export function formatDurationCompact(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

/** 끌어서 고른 범위를 앞뒤 수업에 부딪히지 않는 빈 칸 안으로 줄입니다. 고를 수 없으면 null. */
export function clampSelectionToFreeSpace(
  dayBlocks: readonly ScheduleBlockItem[],
  anchorMin: number,
  targetMin: number,
  gridStartMin: number,
  gridEndMin: number,
): { startMin: number; endMin: number } | null {
  // anchorMin이 기존 블록 내부라면 선택 불가
  const insideBlock = dayBlocks.some((b) => b.startMin <= anchorMin && anchorMin < b.endMin);
  if (insideBlock) return null;

  let freeMinStart = gridStartMin;
  let freeMaxEnd = gridEndMin;
  for (const b of dayBlocks) {
    if (b.endMin <= anchorMin && b.endMin > freeMinStart) {
      freeMinStart = b.endMin;
    }
    if (b.startMin > anchorMin && b.startMin < freeMaxEnd) {
      freeMaxEnd = b.startMin;
    }
  }

  const rawStart = Math.min(anchorMin, targetMin);
  const rawEnd = Math.max(anchorMin, targetMin) + SNAP_MIN;
  const startMin = Math.max(freeMinStart, rawStart);
  const endMin = Math.min(freeMaxEnd, Math.max(startMin + SNAP_MIN, rawEnd));

  if (endMin - startMin < SNAP_MIN) return null;
  return { startMin, endMin };
}

/** '자료구조와' / '계산복잡도이론과' — 마지막 글자 받침에 맞춰 와·과를 붙인다. */
export function withAndParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1);
  const isHangul = code >= 0xac00 && code <= 0xd7a3;
  const hasFinal = isHangul && (code - 0xac00) % 28 !== 0;
  return `${word}${hasFinal ? '과' : '와'}`;
}

/** 평일 + (수업·일정이 있을 때만) 토·일 */
export function getVisibleDays(timetable: MyTimetableState): DayKey[] {
  const days = [...WEEKDAYS];
  const hasSat =
    timetable.courses.some((c) => c.slots.some((s) => s.day === 'sat')) ||
    timetable.customBlocks.some((b) => b.day === 'sat');
  const hasSun =
    timetable.courses.some((c) => c.slots.some((s) => s.day === 'sun')) ||
    timetable.customBlocks.some((b) => b.day === 'sun');
  if (hasSat) days.push('sat');
  if (hasSun) days.push('sun');
  return days;
}

/** 격자 위·아래 끝 시각. 등록된 모든 수업·개인일정을 포함하도록 정각 단위로 넓힙니다. */
export function getGridRange(timetable: MyTimetableState): {
  gridStartMin: number;
  gridEndMin: number;
} {
  let minStart = DEFAULT_TIMETABLE_START_MIN;
  let maxEnd = DEFAULT_TIMETABLE_END_MIN;
  for (const c of timetable.courses) {
    for (const s of c.slots) {
      if (s.startMin < minStart) minStart = s.startMin;
      if (s.endMin > maxEnd) maxEnd = s.endMin;
    }
  }
  for (const b of timetable.customBlocks) {
    if (b.startMin < minStart) minStart = b.startMin;
    if (b.endMin > maxEnd) maxEnd = b.endMin;
  }
  return {
    gridStartMin: Math.max(0, Math.floor(minStart / 60) * 60),
    // 등록된 모든 수업·개인일정 종료 시각을 반드시 포함 (정각이면 그대로, 아니면 다음 정각)
    gridEndMin: Math.min(24 * 60, Math.ceil(maxEnd / 60) * 60),
  };
}

/** 보이는 요일마다 목록을 만들고, 안 보이는 요일은 빈 목록으로 둡니다. */
export function mapVisibleDays<T>(
  visibleDays: readonly DayKey[],
  build: (day: DayKey) => T[],
): Record<DayKey, T[]> {
  const map: Record<DayKey, T[]> = {
    mon: [],
    tue: [],
    wed: [],
    thu: [],
    fri: [],
    sat: [],
    sun: [],
  };
  for (const d of visibleDays) {
    map[d] = build(d);
  }
  return map;
}
