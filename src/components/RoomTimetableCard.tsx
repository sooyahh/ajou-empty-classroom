import { ExternalLink, Trash2, X } from 'lucide-react';
import {
  DAY_LABELS,
  type Classroom,
  type DayKey,
  type LectureSession,
  type TimelineSegment,
} from '../types/timetable';
import { formatDurationKo, formatMinutes } from '../lib/availability';
import { getSessionStamp, isIrregularSource } from '../lib/sessionSource';

export type DetailViewMode = 'daily' | 'weekly';

export interface PickedSession {
  day: DayKey;
  session: LectureSession;
}

interface RoomTimetableCardProps {
  room: Classroom;
  visibleDays: DayKey[];
  initialDay: DayKey;
  activeDay: DayKey;
  queryMin: number;
  timeline: TimelineSegment[];
  viewMode: DetailViewMode;
  onViewModeChange: (mode: DetailViewMode) => void;
  onDayChange: (day: DayKey) => void;
  selectedSession: PickedSession | null;
  onSelectSession: (picked: PickedSession | null) => void;
  onDeleteSchedule: (scheduleId: string) => Promise<void>;
}

/** 강의실 시간표 카드: 일간 일정 / 주간 시간표 전환 */
export function RoomTimetableCard({
  room,
  visibleDays,
  initialDay,
  activeDay,
  queryMin,
  timeline,
  viewMode,
  onViewModeChange,
  onDayChange,
  selectedSession,
  onSelectSession,
  onDeleteSchedule,
}: RoomTimetableCardProps) {
  return (
    <div className="rounded-[20px] glass-card p-4">
      {/* View Mode Switcher: Daily vs Weekly Timetable */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-extrabold text-grey-900">강의실 시간표</h3>
        <div className="inline-flex rounded-[10px] glass-well p-0.5">
          <button
            type="button"
            onClick={() => onViewModeChange('daily')}
            className={`rounded-[8px] px-3 py-1 text-[12px] font-semibold ${
              viewMode === 'daily'
                ? 'bg-white text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-grey-600 hover:text-grey-900'
            }`}
          >
            일간 일정
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('weekly')}
            className={`rounded-[8px] px-3 py-1 text-[12px] font-semibold ${
              viewMode === 'weekly'
                ? 'bg-white text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-grey-600 hover:text-grey-900'
            }`}
          >
            주간 시간표
          </button>
        </div>
      </div>

      {viewMode === 'daily' ? (
        <DailyRoomSchedule
          room={room}
          visibleDays={visibleDays}
          activeDay={activeDay}
          queryMin={queryMin}
          timeline={timeline}
          onDayChange={onDayChange}
          onDeleteSchedule={onDeleteSchedule}
        />
      ) : (
        <WeeklyRoomGrid
          room={room}
          visibleDays={visibleDays}
          initialDay={initialDay}
          queryMin={queryMin}
          selectedSession={selectedSession}
          onSelectSession={onSelectSession}
          onOpenDay={(d) => {
            onDayChange(d);
            onViewModeChange('daily');
          }}
        />
      )}
    </div>
  );
}

interface DailyRoomScheduleProps {
  room: Classroom;
  visibleDays: DayKey[];
  activeDay: DayKey;
  queryMin: number;
  timeline: TimelineSegment[];
  onDayChange: (day: DayKey) => void;
  onDeleteSchedule: (scheduleId: string) => Promise<void>;
}

/** 일간 일정: 요일 고르기 + 그날 수업·빈 시간 목록 (빈 시간은 초록) */
function DailyRoomSchedule({
  room,
  visibleDays,
  activeDay,
  queryMin,
  timeline,
  onDayChange,
  onDeleteSchedule,
}: DailyRoomScheduleProps) {
  return (
    <>
      <div className="mb-3 flex items-center gap-1 rounded-[10px] glass-well p-1">
        {visibleDays.map((d) => {
          const count = room.schedules[d]?.length ?? 0;
          const active = activeDay === d;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onDayChange(d)}
              className={`flex-1 rounded-[8px] py-1.5 text-[12.5px] font-semibold ${
                active
                  ? 'bg-white text-grey-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                  : 'text-grey-600 hover:text-grey-900'
              }`}
            >
              {DAY_LABELS[d]}
              <span className="ml-0.5 text-[11px] text-grey-400">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Daily Chronological Schedule (EMPTY intervals highlighted in green!) */}
      <div className="space-y-1.5">
        {timeline.map((seg, idx) => {
          const duration = seg.endMin - seg.startMin;
          const isNowInSeg = queryMin >= seg.startMin && queryMin < seg.endMin;

          if (seg.type === 'EMPTY') {
            return (
              <div
                key={`empty-${seg.startMin}-${idx}`}
                className={`flex items-center justify-between gap-2 rounded-[12px] px-3.5 py-2.5 text-[12.5px] ${
                  isNowInSeg
                    ? 'border border-sage/35 bg-sage-soft/90 text-sage shadow-xs'
                    : 'border border-sage/20 bg-sage-soft/55 text-sage'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="tabular-nums shrink-0 font-bold">
                    {formatMinutes(seg.startMin)}–{formatMinutes(seg.endMin)}
                  </span>
                  <span className="truncate font-semibold">
                    · {isNowInSeg ? '지금 비어 있음' : '비어 있음'}
                  </span>
                </div>
                <span className="tabular-nums shrink-0 font-extrabold">
                  {formatDurationKo(duration)}
                </span>
              </div>
            );
          }

          const s = seg.session!;
          const isIrregular = isIrregularSource(s.source);
          const isLiveReport = s.source === 'LIVE_REPORT';
          const stampLabel = getSessionStamp(s);

          const rowBg = isNowInSeg
            ? 'bg-brand-soft/85'
            : isLiveReport
              ? 'bg-vermilion-soft/75'
              : isIrregular
                ? 'bg-ochre-soft/80'
                : 'bg-white/65';

          return (
            <div
              key={`lec-${seg.startMin}-${idx}`}
              className={`rounded-[12px] px-3.5 py-2.5 ${rowBg}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-grey-500">
                    <span className="tabular-nums">
                      {formatMinutes(s.startMin)}–{formatMinutes(s.endMin)}
                    </span>
                    {stampLabel && (
                      <span
                        className={`font-semibold ${
                          isLiveReport
                            ? 'text-vermilion'
                            : isIrregular
                              ? 'text-ochre'
                              : 'text-brand'
                        }`}
                      >
                        · {stampLabel}
                      </span>
                    )}
                    {isNowInSeg && <span className="font-bold text-brand">· 진행 중</span>}
                  </div>
                  <div className="mt-0.5 text-[13.5px] font-bold text-grey-900">{s.title}</div>
                  {(s.professor || s.department || s.rawTime) && (
                    <div className="mt-0.5 text-[12px] text-grey-500">
                      {[s.professor, s.department].filter(Boolean).join(' · ')}
                      {s.rawTime ? ` (${s.rawTime})` : ''}
                    </div>
                  )}
                  {s.noticeTitle && s.noticeTitle !== s.title && (
                    <div className="mt-0.5 text-[11px] text-grey-500">
                      출처 공지: {s.noticeTitle}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {s.sourceUrl && (
                    <a
                      href={s.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-brand shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:bg-brand-soft"
                    >
                      원문
                      <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                    </a>
                  )}
                  {s.scheduleId && (
                    <button
                      type="button"
                      onClick={() => onDeleteSchedule(s.scheduleId!)}
                      title="내가 등록한 일정 삭제"
                      className="rounded-full p-1.5 text-grey-400 hover:bg-white hover:text-vermilion"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** 주간 격자 위·아래 끝 시각 (기본 9~21시, 이른·늦은 수업이 있으면 넓힘. 7~24시 안) */
function getRoomGridHours(room: Classroom, visibleDays: DayKey[]) {
  let minH = 9;
  let maxH = 21;
  for (const d of visibleDays) {
    for (const s of room.schedules[d] ?? []) {
      minH = Math.min(minH, Math.floor(s.startMin / 60));
      maxH = Math.max(maxH, Math.ceil(s.endMin / 60));
    }
  }
  return {
    gridStartHour: Math.max(7, minH),
    gridEndHour: Math.min(24, maxH),
  };
}

const HOUR_HEIGHT_PX = 38;

interface WeeklyRoomGridProps {
  room: Classroom;
  visibleDays: DayKey[];
  initialDay: DayKey;
  queryMin: number;
  selectedSession: PickedSession | null;
  onSelectSession: (picked: PickedSession | null) => void;
  /** 요일 머리칸을 누르면 그 요일 일간 일정으로 */
  onOpenDay: (day: DayKey) => void;
}

/** 주간 시간표 격자 + 고른 수업 상세 */
function WeeklyRoomGrid({
  room,
  visibleDays,
  initialDay,
  queryMin,
  selectedSession,
  onSelectSession,
  onOpenDay,
}: WeeklyRoomGridProps) {
  const { gridStartHour, gridEndHour } = getRoomGridHours(room, visibleDays);
  const gridStartMin = gridStartHour * 60;
  const gridEndMin = gridEndHour * 60;
  const gridSpanMin = Math.max(60, gridEndMin - gridStartMin);
  const gridHours = Array.from(
    { length: gridEndHour - gridStartHour },
    (_, i) => gridStartHour + i,
  );
  const hourHeightPx = HOUR_HEIGHT_PX;
  const totalGridHeightPx = gridHours.length * hourHeightPx;

  return (
    <div>
      <div className="overflow-hidden rounded-[14px] border border-white/80 bg-white/75">
        {/* Day Columns Header */}
        <div
          className="grid border-b border-grey-200 bg-grey-50 text-center text-[12px] font-semibold text-grey-600"
          style={{
            gridTemplateColumns: `34px repeat(${visibleDays.length}, minmax(0, 1fr))`,
          }}
        >
          <div className="py-2" />
          {visibleDays.map((d) => {
            const isTodayCol = d === initialDay;
            return (
              <button
                key={d}
                type="button"
                onClick={() => onOpenDay(d)}
                className={`border-l border-grey-200 py-2 transition-colors hover:bg-grey-100 ${
                  isTodayCol ? 'text-brand' : 'text-grey-700'
                }`}
              >
                {DAY_LABELS[d]}
              </button>
            );
          })}
        </div>

        {/* Time Axis + Day Columns */}
        <div
          className="grid"
          style={{
            gridTemplateColumns: `34px repeat(${visibleDays.length}, minmax(0, 1fr))`,
            height: `${totalGridHeightPx}px`,
          }}
        >
          {/* Hour Labels */}
          <div className="relative bg-grey-50/50 text-right text-[10px] font-medium text-grey-400">
            {gridHours.map((h, i) => (
              <div
                key={h}
                style={{ top: `${i * hourHeightPx}px`, height: `${hourHeightPx}px` }}
                className="absolute inset-x-0 border-t border-grey-100 pr-1.5 pt-0.5 first:border-t-0"
              >
                {h}
              </div>
            ))}
          </div>

          {/* Columns per Day */}
          {visibleDays.map((d) => {
            const sessions = room.schedules[d] ?? [];
            const isQueryCol = d === initialDay;
            const nowLineTopPct =
              isQueryCol && queryMin >= gridStartMin && queryMin <= gridEndMin
                ? ((queryMin - gridStartMin) / gridSpanMin) * 100
                : null;

            return (
              <div key={d} className="relative border-l border-grey-100">
                {gridHours.map((h, i) => (
                  <div
                    key={h}
                    style={{ top: `${i * hourHeightPx}px`, height: `${hourHeightPx}px` }}
                    className="pointer-events-none absolute inset-x-0 border-t border-grey-100 first:border-t-0"
                  />
                ))}

                {sessions.map((s, idx) => {
                  const clampedStart = Math.max(gridStartMin, Math.min(gridEndMin, s.startMin));
                  const clampedEnd = Math.max(gridStartMin, Math.min(gridEndMin, s.endMin));
                  if (clampedEnd <= clampedStart) return null;

                  const topPct = ((clampedStart - gridStartMin) / gridSpanMin) * 100;
                  const heightPct = ((clampedEnd - clampedStart) / gridSpanMin) * 100;
                  const isIrregular = isIrregularSource(s.source);
                  const isLiveReport = s.source === 'LIVE_REPORT';
                  const isPicked = selectedSession?.day === d && selectedSession?.session === s;

                  const blockTone = isLiveReport
                    ? 'bg-vermilion-soft border-l-vermilion text-grey-900'
                    : isIrregular
                      ? 'bg-ochre-soft border-l-ochre-dot text-grey-900'
                      : 'bg-brand-soft border-l-brand text-grey-900';

                  return (
                    <button
                      key={`${d}-${s.startMin}-${idx}`}
                      type="button"
                      onClick={() => onSelectSession({ day: d, session: s })}
                      style={{
                        top: `${topPct}%`,
                        height: `${heightPct}%`,
                      }}
                      className={`absolute inset-x-[2px] overflow-hidden rounded-[4px] border-l-[2.5px] px-1 py-0.5 text-left transition-shadow ${blockTone} ${
                        isPicked ? 'z-20 ring-2 ring-brand' : 'z-10 hover:brightness-97'
                      }`}
                    >
                      <div className="line-clamp-2 text-[10px] font-semibold leading-[1.2]">
                        {s.title}
                      </div>
                      {s.endMin - s.startMin >= 70 && s.professor && (
                        <div className="mt-0.5 truncate text-[9px] text-grey-600">
                          {s.professor}
                        </div>
                      )}
                    </button>
                  );
                })}

                {nowLineTopPct !== null && (
                  <div
                    style={{ top: `${nowLineTopPct}%` }}
                    className="pointer-events-none absolute inset-x-0 z-30 flex items-center"
                  >
                    <span className="-ml-1 h-2 w-2 rounded-full bg-sage" />
                    <span className="h-[1.5px] flex-1 bg-sage" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Session Detail Card below Weekly Grid */}
      {selectedSession ? (
        (() => {
          const selectedSessionStamp = getSessionStamp(selectedSession.session);
          return (
            <div className="mt-3 rounded-[12px] bg-grey-50 px-3.5 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-brand">
                    {DAY_LABELS[selectedSession.day]}요일{' '}
                    {formatMinutes(selectedSession.session.startMin)}–
                    {formatMinutes(selectedSession.session.endMin)}
                    {selectedSessionStamp ? ` · ${selectedSessionStamp}` : ''}
                  </p>
                  <p className="mt-0.5 text-[14px] font-bold text-grey-900">
                    {selectedSession.session.title}
                  </p>
                  {(selectedSession.session.professor || selectedSession.session.department) && (
                    <p className="mt-0.5 text-[12px] text-grey-600">
                      {[selectedSession.session.professor, selectedSession.session.department]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectSession(null)}
                  aria-label="선택 닫기"
                  className="rounded-full p-1 text-grey-400 hover:bg-grey-200 hover:text-grey-700"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          );
        })()
      ) : (
        <p className="mt-2.5 text-center text-[12px] text-grey-500">
          수업 블록을 누르면 상세 정보를 볼 수 있어요
        </p>
      )}
    </div>
  );
}
