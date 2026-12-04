import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import {
  DAY_LABELS,
  type DayKey,
  type MyFreeGap,
  type ScheduleBlockItem,
} from '../types/timetable';
import { formatDurationKo, formatMinutes } from '../lib/availability';
import { COURSE_DOTS, formatDurationCompact, PIXELS_PER_HOUR } from '../lib/timetableGrid';
import type { DraftSelectionState } from '../hooks/useDraftSelection';

interface MyTimetableGridProps {
  visibleDays: DayKey[];
  gridStartMin: number;
  gridEndMin: number;
  blocksByDay: Record<DayKey, ScheduleBlockItem[]>;
  gapsByDay: Record<DayKey, MyFreeGap[]>;
  courseColorIndex: Map<string, number>;
  getGapRoomStats?: (
    day: DayKey,
    startMin: number,
    endMin: number,
  ) => { free: number; total: number } | null;
  draft: DraftSelectionState;
  /** 공강 칸을 누르면 그 시간 빈 강의실 찾기 */
  onPickGap: (gap: MyFreeGap) => void;
  onRemoveBlock: (block: ScheduleBlockItem) => void;
}

/** 내 시간표 주간 격자: 요일 머리줄, 시간 칸, 수업·공강·선택 영역, 아래 동작 막대 */
export function MyTimetableGrid({
  visibleDays,
  gridStartMin,
  gridEndMin,
  blocksByDay,
  gapsByDay,
  courseColorIndex,
  getGapRoomStats,
  draft,
  onPickGap,
  onRemoveBlock,
}: MyTimetableGridProps) {
  const { selection, pickedBlock, setPickedBlock, showCustomForm } = draft;
  const nowInfo = useNowInfo();

  const totalHours = (gridEndMin - gridStartMin) / 60;
  const gridHeightPx = totalHours * PIXELS_PER_HOUR;

  const hourTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let m = gridStartMin; m <= gridEndMin; m += 60) {
      ticks.push(m);
    }
    return ticks;
  }, [gridStartMin, gridEndMin]);

  // pt-2(8px) 보정: 절대 좌표를 본문 상단 여백만큼 내려 첫 시간 라벨이 잘리지 않게 함
  const minToTopPx = (min: number) => ((min - gridStartMin) / 60) * PIXELS_PER_HOUR + 8;
  const minToHeightPx = (start: number, end: number) =>
    Math.max(16, ((end - start) / 60) * PIXELS_PER_HOUR);

  return (
    <div className="rounded-[20px] glass-card p-3 sm:p-4">
      {/* Day Header */}
      <div className="timetable-day-header-sticky -mx-3 mb-1.5 rounded-t-[16px] px-3 pt-1 pb-2 sm:-mx-4 sm:px-4">
        <div
          className="timetable-week-grid items-center"
          style={{ '--timetable-day-count': visibleDays.length } as CSSProperties}
        >
          <div aria-hidden="true" />
          {visibleDays.map((day) => {
            const isToday = day === nowInfo.day;
            return (
              <div key={day} className="flex min-w-0 max-w-full justify-center overflow-hidden">
                <span
                  className={`inline-flex h-5 items-center justify-center rounded-full px-2 text-[12.5px] font-bold ${
                    isToday ? 'bg-brand text-on-color' : 'text-grey-600'
                  }`}
                >
                  {DAY_LABELS[day]}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Time Grid */}
      <div
        className="timetable-week-grid relative shrink-0 overflow-hidden select-none"
        style={
          {
            height: `${gridHeightPx + 8}px`,
            '--timetable-day-count': visibleDays.length,
          } as CSSProperties
        }
      >
        {/* Hour Labels */}
        <div className="relative min-w-0">
          {hourTicks.slice(0, -1).map((m) => (
            <div
              key={m}
              className="tabular-nums absolute right-1.5 text-[11px] font-medium text-grey-400"
              style={{
                top: `${Math.max(2, minToTopPx(m) - 6)}px`,
              }}
            >
              {Math.floor(m / 60)}
            </div>
          ))}
        </div>

        {/* Day Columns */}
        {visibleDays.map((day) => {
          const dayBlocks = blocksByDay[day];
          const dayGaps = gapsByDay[day];
          const daySel = selection?.day === day ? selection : null;
          const isToday = day === nowInfo.day;
          const showNow = isToday && nowInfo.min > gridStartMin && nowInfo.min < gridEndMin;

          return (
            <div
              key={day}
              onPointerDown={(e) => draft.handleColumnPointerDown(day, e)}
              onPointerMove={(e) => draft.handleColumnPointerMove(day, e)}
              className="relative min-w-0 max-w-full cursor-crosshair overflow-hidden border-l border-grey-900/6"
            >
              {hourTicks.slice(0, -1).map((m) => (
                <div
                  key={m}
                  className="pointer-events-none absolute inset-x-0 border-t border-grey-900/6"
                  style={{ top: `${minToTopPx(m)}px` }}
                />
              ))}

              {/* Free Gaps */}
              {dayGaps.map((gap) => {
                const isBetween = gap.kind === 'BETWEEN_CLASSES';
                const heightPx = minToHeightPx(gap.startMin, gap.endMin) - 6;
                const stats =
                  isBetween && getGapRoomStats
                    ? getGapRoomStats(gap.day, gap.startMin, gap.endMin)
                    : null;

                if (!isBetween) {
                  return (
                    <div
                      key={gap.id}
                      aria-hidden="true"
                      style={{
                        top: `${minToTopPx(gap.startMin) + 3}px`,
                        height: `${Math.max(16, heightPx)}px`,
                      }}
                      className="pointer-events-none absolute inset-x-1 z-0 flex items-start overflow-hidden px-1 pt-0.5"
                    >
                      <span className="text-[10px] leading-tight font-medium text-grey-400/75">
                        {gap.kind === 'BEFORE_FIRST' ? '수업 전' : '수업 후'}
                      </span>
                    </div>
                  );
                }

                return (
                  <button
                    key={gap.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPickGap(gap);
                    }}
                    title={`${DAY_LABELS[gap.day]} ${formatMinutes(gap.startMin)}~${formatMinutes(gap.endMin)} 빈 강의실 보기`}
                    style={{
                      top: `${minToTopPx(gap.startMin) + 3}px`,
                      height: `${Math.max(22, heightPx)}px`,
                    }}
                    className="absolute inset-x-[2px] z-10 flex min-w-0 max-w-full flex-col justify-center overflow-hidden rounded-[6px] border border-dashed border-sage/45 bg-sage-soft/80 px-1.5 py-1 text-left transition-colors hover:border-sage hover:bg-sage-soft"
                  >
                    <span className="tabular-nums truncate text-[11px] leading-tight font-extrabold text-sage">
                      공강 {formatDurationCompact(gap.durationMin)}
                    </span>
                    {stats && heightPx >= 38 && (
                      <span className="tabular-nums truncate text-[10px] leading-tight font-bold text-sage/90">
                        {stats.free}곳 빔 ›
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Draft Selection */}
              {daySel && (
                <div
                  style={{
                    top: `${minToTopPx(daySel.startMin) + 1}px`,
                    height: `${Math.max(18, minToHeightPx(daySel.startMin, daySel.endMin) - 2)}px`,
                    left: 3,
                    right: 3,
                  }}
                  className="timetable-selection-box"
                >
                  <span>
                    <span className="tabular-nums">{formatMinutes(daySel.startMin)}</span>
                    <span className="tabular-nums">~{formatMinutes(daySel.endMin)}</span>
                  </span>
                </div>
              )}

              {/* Course & Custom Blocks (C. 화이트 글래스 + 모바일 탭 선택 지원) */}
              {dayBlocks.map((block) => {
                const colorIdx = courseColorIndex.get(block.sourceId) ?? 0;
                const dotClass = block.kind === 'COURSE' ? COURSE_DOTS[colorIdx] : 'bg-grey-400';
                const heightPx = minToHeightPx(block.startMin, block.endMin);
                const titleClamp = heightPx < 48 ? 'line-clamp-2' : 'line-clamp-3';
                const isPicked = pickedBlock?.key === block.key;
                return (
                  <div
                    key={block.key}
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      draft.togglePickedBlock(block);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        draft.togglePickedBlock(block);
                      }
                    }}
                    style={{
                      top: `${minToTopPx(block.startMin) + 1}px`,
                      height: `${Math.max(20, heightPx - 2)}px`,
                    }}
                    className={`timetable-course-card group absolute inset-x-[2px] cursor-pointer px-1.5 py-1 text-left transition-all ${
                      isPicked ? 'z-20 ring-2 ring-brand shadow-sm' : 'z-10 hover:bg-white/95'
                    }`}
                  >
                    <button
                      type="button"
                      aria-label={`${block.title} 빼기`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveBlock(block);
                        if (isPicked) setPickedBlock(null);
                      }}
                      className="absolute top-1 right-0.5 z-10 hidden rounded-full bg-white/90 p-0.5 text-grey-600 shadow-xs hover:text-vermilion sm:group-hover:block"
                    >
                      <X className="h-3 w-3" strokeWidth={2} />
                    </button>
                    <div className="flex items-start gap-1">
                      <span
                        aria-hidden="true"
                        className={`mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`}
                      />
                      <div className={`timetable-course-title min-w-0 text-grey-900 ${titleClamp}`}>
                        {block.title}
                      </div>
                    </div>
                    {heightPx >= 42 && (
                      <div className="mt-0.5 truncate pl-2.5 text-[10px] font-medium text-grey-500">
                        {block.roomShortCode ?? block.subtitle}
                      </div>
                    )}
                  </div>
                );
              })}

              {showNow && (
                <div
                  className="pointer-events-none absolute inset-x-0 z-30 h-0.5 bg-grey-900"
                  style={{ top: `${minToTopPx(nowInfo.min)}px` }}
                >
                  <span className="absolute -top-[3px] -left-1 h-2 w-2 rounded-full bg-grey-900" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Selection Action Bar / Picked Course Bar / Legend */}
      {selection ? (
        <div className="mt-3 rounded-[14px] bg-white/85 p-3.5 shadow-xs ring-1 ring-black/5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[14px] font-bold text-grey-900">
              {DAY_LABELS[selection.day]}요일 {formatMinutes(selection.startMin)}~
              {formatMinutes(selection.endMin)}
              <span className="ml-1.5 font-medium text-grey-500">
                {formatDurationKo(selection.endMin - selection.startMin)}
              </span>
            </p>
            <div className="flex items-center gap-1 text-[12px] text-grey-600">
              <span className="mr-0.5">시작</span>
              <StepButton onClick={() => draft.adjustSelectionStart(-30)}>−30분</StepButton>
              <StepButton onClick={() => draft.adjustSelectionStart(30)}>+30분</StepButton>
              <span className="mr-0.5 ml-2">끝</span>
              <StepButton onClick={() => draft.adjustSelectionEnd(-30)}>−30분</StepButton>
              <StepButton onClick={() => draft.adjustSelectionEnd(30)}>+30분</StepButton>
              <button
                type="button"
                aria-label="선택 취소"
                onClick={draft.cancelSelection}
                className="ml-1 rounded-full p-1 text-grey-400 hover:bg-grey-200 hover:text-grey-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {!showCustomForm ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={draft.handleFindRoomsForSelection}
                className="h-9 rounded-[10px] bg-brand px-3.5 text-[13.5px] font-bold text-on-color hover:bg-brand-hover"
              >
                이 시간 빈 강의실 보기
              </button>
              <button
                type="button"
                onClick={() => draft.setShowCustomForm(true)}
                className="h-9 rounded-[10px] bg-white px-3.5 text-[13.5px] font-semibold text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100"
              >
                개인 일정으로 채우기
              </button>
            </div>
          ) : (
            <form onSubmit={draft.handleSaveCustomBlock} className="mt-3 flex gap-2">
              <input
                type="text"
                value={draft.customTitle}
                onChange={(e) => draft.setCustomTitle(e.target.value)}
                placeholder="알바, 동아리, 온라인 수업"
                autoFocus
                className="h-9 flex-1 rounded-[10px] border border-grey-200 bg-white px-3 text-[13.5px] text-grey-900 focus:border-brand focus:outline-none"
              />
              <button
                type="submit"
                className="h-9 rounded-[10px] bg-brand px-4 text-[13.5px] font-bold text-on-color hover:bg-brand-hover"
              >
                추가
              </button>
            </form>
          )}
        </div>
      ) : pickedBlock ? (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-[14px] bg-white/88 px-3.5 py-2.5 shadow-xs ring-1 ring-black/5">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold text-grey-900">{pickedBlock.title}</p>
            <p className="truncate text-[11.5px] text-grey-500">
              {DAY_LABELS[pickedBlock.day]}요일 {formatMinutes(pickedBlock.startMin)}~
              {formatMinutes(pickedBlock.endMin)}
              {pickedBlock.roomShortCode ? ` · ${pickedBlock.roomShortCode}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onRemoveBlock(pickedBlock);
                setPickedBlock(null);
              }}
              className="rounded-full bg-vermilion-soft px-3 py-1.5 text-[12px] font-bold text-vermilion hover:opacity-85"
            >
              {pickedBlock.kind === 'COURSE' ? '과목 빼기' : '일정 삭제'}
            </button>
            <button
              type="button"
              onClick={() => setPickedBlock(null)}
              aria-label="선택 닫기"
              className="rounded-full p-1 text-grey-400 hover:bg-grey-100 hover:text-grey-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-grey-600">
          <span className="inline-flex items-center gap-1.5">
            <i className="h-2 w-2 rounded-full bg-course-1-bar" aria-hidden="true" />
            수업 · 눌러서 빼기
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="h-3 w-3 rounded-[3px] border border-dashed border-sage/55 bg-sage-soft/80" />
            공강 · 눌러서 빈 강의실
          </span>
          <span>빈 칸을 끌어서(모바일은 탭) 개인 일정 추가</span>
        </div>
      )}
    </div>
  );
}

function StepButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-7 rounded-[7px] bg-white px-2 font-semibold text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100"
    >
      {children}
    </button>
  );
}

const DAY_BY_INDEX: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** 오늘 요일과 현재 시각(분). 1분마다 갱신해 격자의 '지금' 선을 움직인다. */
function useNowInfo(): { day: DayKey; min: number } {
  const read = () => {
    const d = new Date();
    return { day: DAY_BY_INDEX[d.getDay()], min: d.getHours() * 60 + d.getMinutes() };
  };
  const [now, setNow] = useState(read);
  useEffect(() => {
    const t = window.setInterval(() => setNow(read()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}
