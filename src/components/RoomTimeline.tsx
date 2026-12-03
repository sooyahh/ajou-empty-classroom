import { useMemo } from 'react';
import type { DayKey, LectureSession } from '../types/timetable';
import {
  buildTimelineBar,
  getTimelineTicks,
  type TimelineBarKind,
  type TimelineRange,
} from '../lib/availability';

/** 목록 하나가 공유하는 타임라인 축 정보. */
export interface ListTimeline {
  range: TimelineRange;
  day: DayKey;
  queryMin: number;
}

const BLOCK_CLASS: Record<TimelineBarKind, string> = {
  LECTURE_PAST: 'bg-grey-300',
  LECTURE: 'bg-[var(--color-occupied)]',
  LECTURE_SOON: 'bg-ochre-dot',
  FREE: 'bg-sage',
};

function pct(min: number, range: TimelineRange): string {
  return `${((min - range.startMin) / (range.endMin - range.startMin)) * 100}%`;
}

function span(a: number, b: number, range: TimelineRange): string {
  return `${((b - a) / (range.endMin - range.startMin)) * 100}%`;
}

export function TimelineBar({
  sessions,
  timeline,
  soonStartMin,
  showTicks = false,
}: {
  sessions: readonly LectureSession[];
  timeline: ListTimeline;
  soonStartMin: number | null;
  showTicks?: boolean;
}) {
  const { range, queryMin } = timeline;
  const blocks = useMemo(
    () => buildTimelineBar(sessions, range, queryMin, soonStartMin),
    [sessions, range, queryMin, soonStartMin],
  );
  const showNow = queryMin >= range.startMin && queryMin <= range.endMin;

  return (
    <div className="mt-2" aria-hidden="true">
      <div className="relative h-1.5 rounded-full bg-grey-200/65">
        {blocks.map((b) => (
          <div
            key={`${b.kind}-${b.startMin}`}
            className={`absolute inset-y-0 rounded-[2px] ${BLOCK_CLASS[b.kind]}`}
            style={{ left: pct(b.startMin, range), width: span(b.startMin, b.endMin, range) }}
          />
        ))}
        {showNow && (
          <div
            className="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-grey-900"
            style={{ left: pct(queryMin, range) }}
          />
        )}
      </div>
      {showTicks && <TimelineTicks range={range} />}
    </div>
  );
}

/** 막대 바로 아래 시간 눈금 (3시간 등간격) */
function TimelineTicks({ range }: { range: TimelineRange }) {
  const ticks = getTimelineTicks(range);
  return (
    <div className="relative mt-1 h-3.5 text-[10.5px] leading-none text-grey-400">
      {ticks.map((t, i) => (
        <span
          key={t}
          className={`absolute top-0 whitespace-nowrap ${
            i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2'
          }`}
          style={{ left: pct(t, range) }}
        >
          {Math.round(t / 60)}시
        </span>
      ))}
    </div>
  );
}
