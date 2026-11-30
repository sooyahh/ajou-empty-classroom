import { useMemo } from 'react';
import type { DayKey, LectureSession } from '../types/timetable';
import {
  buildTimelineBar,
  formatMinutes,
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
  LECTURE: 'bg-grey-400',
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
}: {
  sessions: readonly LectureSession[];
  timeline: ListTimeline;
  soonStartMin: number | null;
}) {
  const { range, queryMin } = timeline;
  const blocks = useMemo(
    () => buildTimelineBar(sessions, range, queryMin, soonStartMin),
    [sessions, range, queryMin, soonStartMin],
  );
  const ticks = useMemo(() => getTimelineTicks(range), [range]);
  const showNow = queryMin >= range.startMin && queryMin <= range.endMin;

  return (
    <div className="relative mt-2 h-2 rounded-full bg-grey-100" aria-hidden="true">
      {ticks.slice(1, -1).map((t) => (
        <div
          key={t}
          className="pointer-events-none absolute -top-0.5 -bottom-0.5 z-0 w-px -translate-x-1/2 bg-grey-200"
          style={{ left: pct(t, range) }}
        />
      ))}
      {blocks.map((b) => (
        <div
          key={`block-${b.kind}-${b.startMin}`}
          className={`absolute inset-y-0 z-[1] rounded-[2px] ${BLOCK_CLASS[b.kind]}`}
          style={{ left: pct(b.startMin, range), width: span(b.startMin, b.endMin, range) }}
        />
      ))}
      {showNow && (
        <div
          className="absolute -top-1 z-[2] h-4 w-0.5 -translate-x-1/2 rounded-full bg-grey-900"
          style={{ left: pct(queryMin, range) }}
        />
      )}
    </div>
  );
}

export function TimelineAxis({ timeline }: { timeline: ListTimeline }) {
  const { range, queryMin } = timeline;
  const ticks = getTimelineTicks(range);
  const showNow = queryMin >= range.startMin && queryMin <= range.endMin;

  return (
    <div
      className="sticky top-0 z-10 border-b border-grey-100 bg-white/95 px-5 py-1.5 backdrop-blur-xs"
      aria-label={`시간 축 ${formatMinutes(range.startMin)}~${formatMinutes(range.endMin)}`}
    >
      <div className="relative h-4 text-[11px] font-medium text-grey-500">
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
        {showNow && (
          <span
            className="absolute bottom-0 h-1 w-1 -translate-x-1/2 rounded-full bg-grey-900"
            style={{ left: pct(queryMin, range) }}
            aria-hidden="true"
          />
        )}
      </div>
    </div>
  );
}
