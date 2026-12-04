import { describe, expect, it } from 'vitest';
import type { MyTimetableState, ScheduleBlockItem } from '../types/timetable';
import {
  clampSelectionToFreeSpace,
  formatDurationCompact,
  getGridRange,
  getVisibleDays,
  mapVisibleDays,
  withAndParticle,
} from './timetableGrid';

const block = (startMin: number, endMin: number): ScheduleBlockItem => ({
  key: `b-${startMin}`,
  sourceId: `b-${startMin}`,
  kind: 'COURSE',
  day: 'mon',
  startMin,
  endMin,
  title: '수업',
  subtitle: '',
  colorIndex: 0,
});

const emptyTimetable: MyTimetableState = { semesterCode: '2026-2', courses: [], customBlocks: [] };

describe('clampSelectionToFreeSpace', () => {
  const blocks = [block(600, 690), block(780, 870)]; // 10:00~11:30, 13:00~14:30

  it('수업 사이 빈 칸 안으로 범위를 줄인다', () => {
    expect(clampSelectionToFreeSpace(blocks, 720, 900, 540, 1080)).toEqual({
      startMin: 720,
      endMin: 780,
    });
    expect(clampSelectionToFreeSpace(blocks, 720, 600, 540, 1080)).toEqual({
      startMin: 690,
      endMin: 750,
    });
  });

  it('수업 안에서 시작하면 고를 수 없다', () => {
    expect(clampSelectionToFreeSpace(blocks, 630, 660, 540, 1080)).toBeNull();
  });
});

describe('작은 표기 도우미', () => {
  it('짧은 시간 표기', () => {
    expect(formatDurationCompact(285)).toBe('4h 45m');
    expect(formatDurationCompact(120)).toBe('2h');
    expect(formatDurationCompact(30)).toBe('30m');
  });

  it('받침에 맞춰 와/과', () => {
    expect(withAndParticle('자료구조')).toBe('자료구조와');
    expect(withAndParticle('계산복잡도이론')).toBe('계산복잡도이론과');
  });
});

describe('격자 범위와 요일', () => {
  it('빈 시간표는 평일 9~18시', () => {
    expect(getVisibleDays(emptyTimetable)).toEqual(['mon', 'tue', 'wed', 'thu', 'fri']);
    expect(getGridRange(emptyTimetable)).toEqual({ gridStartMin: 540, gridEndMin: 1080 });
  });

  it('토요일 일정과 늦은 일정이 있으면 격자를 넓힌다', () => {
    const timetable: MyTimetableState = {
      ...emptyTimetable,
      customBlocks: [{ id: 'x', title: '알바', day: 'sat', startMin: 510, endMin: 1150 }],
    };
    expect(getVisibleDays(timetable)).toContain('sat');
    expect(getGridRange(timetable)).toEqual({ gridStartMin: 480, gridEndMin: 1200 });
  });

  it('안 보이는 요일은 빈 목록', () => {
    const map = mapVisibleDays(['mon'], (d) => [d]);
    expect(map.mon).toEqual(['mon']);
    expect(map.sat).toEqual([]);
  });
});
