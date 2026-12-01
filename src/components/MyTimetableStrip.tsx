import { CalendarClock, ChevronRight } from 'lucide-react';
import { DAY_LABELS, type DayKey, type MyFreeGap, type MyTimetableState } from '../types/timetable';
import { formatDurationKo, formatMinutes } from '../lib/availability';

interface MyTimetableStripProps {
  timetable: MyTimetableState;
  activeDay: DayKey;
  dayGaps: MyFreeGap[];
  onOpenModal: () => void;
  onSelectGap: (gap: MyFreeGap) => void;
}

export function MyTimetableStrip({
  timetable,
  activeDay,
  dayGaps,
  onOpenModal,
  onSelectGap,
}: MyTimetableStripProps) {
  const totalItems = timetable.courses.length + timetable.customBlocks.length;

  if (totalItems === 0) {
    return (
      <div className="px-5 pt-4">
        <div className="flex items-center justify-between gap-3 rounded-[14px] bg-grey-50 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-[14px] font-bold text-grey-900">공강마다 빈 강의실 보기</p>
            <p className="mt-0.5 truncate text-[12.5px] text-grey-500">
              내 시간표를 넣으면 공강 시간에 빈 곳을 바로 보여 줘요
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenModal}
            className="h-9 shrink-0 rounded-[10px] bg-brand px-3.5 text-[13.5px] font-bold text-on-color transition-colors hover:bg-brand-hover"
          >
            내 시간표 넣기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="px-5 pt-4">
      <div className="rounded-[14px] bg-grey-50 px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-grey-800">
            <CalendarClock className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.75} />
            <span className="truncate">
              {DAY_LABELS[activeDay]}요일 내 공강{' '}
              {dayGaps.length > 0 ? `${dayGaps.length}개` : '없음'}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenModal}
            className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[12px] font-medium text-grey-600 hover:bg-grey-200/60 hover:text-grey-900"
          >
            편집
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>

        {dayGaps.length > 0 ? (
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {dayGaps.map((gap) => {
              const labelPrefix =
                gap.kind === 'BEFORE_FIRST'
                  ? '수업 전 '
                  : gap.kind === 'AFTER_LAST'
                    ? '수업 후 '
                    : '';
              const isBetween = gap.kind === 'BETWEEN_CLASSES';
              return (
                <button
                  key={gap.id}
                  type="button"
                  onClick={() => onSelectGap(gap)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                    isBetween
                      ? 'border-dashed border-sage-border bg-white text-grey-800 hover:border-sage hover:bg-sage-soft/60'
                      : 'border-grey-200 bg-white text-grey-700 hover:bg-grey-100'
                  }`}
                >
                  <span>
                    {labelPrefix}
                    {formatMinutes(gap.startMin)}~{formatMinutes(gap.endMin)}
                  </span>
                  <span className="text-[11.5px] opacity-80">
                    ({formatDurationKo(gap.durationMin)})
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="mt-1.5 text-[12px] text-grey-500">
            {DAY_LABELS[activeDay]}요일에 등록된 수업 사이 공강이 없어요. 시간표에서 직접 시간대를
            골라 찾을 수 있어요.
          </p>
        )}
      </div>
    </div>
  );
}
