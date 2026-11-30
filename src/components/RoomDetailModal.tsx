import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Hand,
  Lock,
  Star,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  DAY_KEYS,
  DAY_LABELS,
  type Classroom,
  type DayKey,
  type ExamPeriod,
  type LiveReport,
  type LiveReportType,
} from '../types/timetable';
import { ExamPeriodBanner } from './ExamPeriodBanner';
import {
  buildDayTimeline,
  evaluateRoomAvailability,
  formatDurationKo,
  formatMinutes,
} from '../lib/availability';

interface RoomDetailModalProps {
  room: Classroom;
  selectedDate: string;
  initialDay: DayKey;
  queryMin: number;
  activeExamPeriod: ExamPeriod | null;
  activeReports: LiveReport[];
  clientToken: string;
  isFavorite: boolean;
  onToggleFavorite: (roomId: string) => void;
  onCreateReport: (
    roomId: string,
    reportType: LiveReportType,
    reason: string,
    durationMin: number,
  ) => Promise<void>;
  onUpvoteReport: (reportId: string, currentUpvotes: number) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onDeleteSchedule: (scheduleId: string) => Promise<void>;
  onOpenRegisterForRoom: (room: Classroom) => void;
  onClose: () => void;
}

const IN_USE_REASONS = ['동아리/학회 모임', '보강/특강 진행', '팀플/스터디'];

export function RoomDetailModal({
  room,
  selectedDate,
  initialDay,
  queryMin,
  activeExamPeriod,
  activeReports,
  clientToken,
  isFavorite,
  onToggleFavorite,
  onCreateReport,
  onUpvoteReport,
  onDeleteReport,
  onDeleteSchedule,
  onOpenRegisterForRoom,
  onClose,
}: RoomDetailModalProps) {
  const [activeDay, setActiveDay] = useState<DayKey>(initialDay);
  const [showInUseForm, setShowInUseForm] = useState(false);
  const [selectedReason, setSelectedReason] = useState(IN_USE_REASONS[0]);
  const [durationMin, setDurationMin] = useState(90);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setActiveDay(initialDay);
    setShowInUseForm(false);
  }, [initialDay, room.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isSameDayAsQuery = activeDay === initialDay;
  const availability = evaluateRoomAvailability(
    room,
    activeDay,
    queryMin,
    undefined,
    isSameDayAsQuery ? activeReports : [],
  );
  const timeline = buildDayTimeline(room, activeDay);

  const hasSunday = (room.schedules.sun?.length ?? 0) > 0;
  const visibleDays = hasSunday ? DAY_KEYS : DAY_KEYS.slice(0, 6);

  const handleSubmitInUse = async () => {
    try {
      setSubmitting(true);
      await onCreateReport(room.id, 'IN_USE', selectedReason, durationMin);
      setShowInUseForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitLocked = async () => {
    try {
      setSubmitting(true);
      await onCreateReport(room.id, 'LOCKED', '출입문 잠김', 180);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-ink/30 backdrop-blur-[1px] sm:items-stretch sm:justify-end"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-[16px] bg-surface shadow-2xl sm:ml-auto sm:h-full sm:max-h-none sm:w-[480px] sm:rounded-none sm:border-l sm:border-line"
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-line px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[18px] font-bold tracking-tight text-ink">{room.displayName}</h2>
              <span className="font-num rounded-[4px] border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary">
                {room.shortCode}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              {room.buildingName} · {room.floorLabel}
            </p>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleFavorite(room.id)}
              aria-label={isFavorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
              className={`rounded-[6px] p-2 transition-colors hover:bg-surface-muted ${
                isFavorite ? 'text-ochre-dot' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Star
                className={`h-4 w-4 ${isFavorite ? 'fill-ochre-dot' : ''}`}
                strokeWidth={1.75}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="rounded-[6px] p-2 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isSameDayAsQuery && activeExamPeriod && (
            <ExamPeriodBanner examPeriod={activeExamPeriod} compact />
          )}

          {room.isSpecialRoom && (
            <div className="mb-3 flex items-start gap-2 rounded-[8px] border border-ochre-border bg-ochre-soft px-3 py-2.5 text-xs text-ochre">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>
                {room.roomNote || '실습·특수 강의실로 평시 출입문이 잠겨 있을 수 있습니다.'}
              </span>
            </div>
          )}

          {/* Status Summary Box */}
          <div
            className={`mb-4 rounded-[10px] border p-4 ${
              availability.status === 'LOCKED'
                ? 'border-line-strong bg-surface-muted/70'
                : availability.status === 'OCCUPIED'
                  ? 'border-vermilion-border bg-vermilion-soft'
                  : availability.status === 'SOON_OCCUPIED'
                    ? 'border-ochre-border bg-ochre-soft'
                    : 'border-sage-border bg-sage-soft'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary">
              <Clock className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
              <span className="font-num">
                {isSameDayAsQuery ? `${selectedDate.replace(/-/g, '.')} ` : ''}
                {DAY_LABELS[activeDay]}요일 {formatMinutes(queryMin)} 기준
              </span>
            </div>

            {availability.status === 'LOCKED' && availability.activeLockReport ? (
              <div className="mt-2">
                <p className="flex items-center gap-1.5 text-[15px] font-bold text-ink">
                  <Lock className="h-4 w-4 text-ink-secondary" strokeWidth={1.75} />
                  출입문 잠김이 제보된 강의실입니다
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  다른 학생이 문 잠김을 제보했습니다 (공감{' '}
                  <span className="font-num font-semibold">
                    {availability.activeLockReport.upvotes}
                  </span>
                  ). 다른 빈 강의실 이용을 권장합니다.
                </p>
              </div>
            ) : availability.status === 'OCCUPIED' && availability.currentSession ? (
              <div className="mt-2">
                <p className="text-[15px] font-bold text-vermilion">
                  현재 사용 중 ·{' '}
                  <span className="font-num">
                    {formatMinutes(availability.currentSession.endMin)}
                  </span>{' '}
                  종료 예정
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  종료까지{' '}
                  <strong className="font-num font-semibold text-vermilion">
                    {availability.currentEndsInMinutes}분
                  </strong>{' '}
                  남았습니다.
                  {availability.nextEmptyAtMin !== null &&
                    availability.nextEmptyAtMin > availability.currentSession.endMin && (
                      <>
                        {' '}
                        (연강 포함 공실 시각:{' '}
                        <span className="font-num font-semibold text-ink">
                          {formatMinutes(availability.nextEmptyAtMin)}
                        </span>
                        )
                      </>
                    )}
                </p>
                <p className="mt-2 rounded-[6px] border border-vermilion-border/70 bg-surface px-2.5 py-1.5 text-xs text-ink">
                  <strong className="font-semibold">{availability.currentSession.title}</strong>
                  {availability.currentSession.professor
                    ? ` · ${availability.currentSession.professor}`
                    : ''}{' '}
                  <span className="font-num text-ink-muted">
                    ({formatMinutes(availability.currentSession.startMin)}–
                    {formatMinutes(availability.currentSession.endMin)})
                  </span>
                </p>
              </div>
            ) : availability.status === 'SOON_OCCUPIED' && availability.nextSession ? (
              <div className="mt-2">
                <p className="text-[15px] font-bold text-ochre">
                  앞 일정 종료 ·{' '}
                  <span className="font-num">{availability.freeMinutes}분</span> 뒤 다음 일정 시작
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  <strong className="font-num font-semibold text-ink">
                    {formatMinutes(availability.nextSession.startMin)}
                  </strong>{' '}
                  일정({availability.nextSession.title})을 듣는다면 지금 입실하셔도 됩니다. 자습
                  목적이라면 다른 빈 강의실을 권장합니다.
                </p>
              </div>
            ) : (
              <div className="mt-2">
                <p className="flex items-center gap-1.5 text-[15px] font-bold text-sage">
                  <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  지금 바로 이용 가능합니다
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  {availability.isFreeRestOfDay ? (
                    <>오늘 남은 예정 일정이 없습니다.</>
                  ) : (
                    <>
                      다음 일정(
                      <span className="font-num font-medium text-ink">
                        {formatMinutes(availability.emptyUntilMin!)}
                      </span>{' '}
                      · {availability.nextSession?.title}) 전까지{' '}
                      <strong className="font-semibold text-sage">
                        {formatDurationKo(availability.freeMinutes)}
                      </strong>{' '}
                      비어있습니다.
                    </>
                  )}
                </p>
                {availability.prevSession && (
                  <p className="mt-1 text-[11px] text-ink-muted">
                    직전 일정({availability.prevSession.title})은{' '}
                    <span className="font-num">
                      {formatMinutes(availability.prevSession.endMin)}
                    </span>
                    에 종료되었습니다.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Live Crowdsource Reporting Bar */}
          {isSameDayAsQuery && (
            <div className="mb-4 rounded-[8px] border border-line bg-surface-subtle p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  현장 상황이 시간표와 다른가요?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setShowInUseForm((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-vermilion-border bg-surface px-2.5 py-1.5 text-xs font-medium text-vermilion transition-colors hover:bg-vermilion-soft"
                  >
                    <Hand className="h-3.5 w-3.5" strokeWidth={1.75} />
                    사용 중 제보
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitLocked}
                    className="inline-flex items-center gap-1 rounded-[6px] border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-muted hover:text-ink"
                  >
                    <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />문 잠김
                  </button>
                </div>
              </div>

              {showInUseForm && (
                <div className="mt-2.5 space-y-2.5 rounded-[8px] border border-line bg-surface p-3">
                  <div className="flex flex-wrap gap-1.5">
                    {IN_USE_REASONS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setSelectedReason(r)}
                        className={`rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                          selectedReason === r
                            ? 'border-vermilion bg-vermilion text-white'
                            : 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-xs">
                      <span className="text-ink-muted">예상 유지:</span>
                      {[60, 90, 120].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setDurationMin(m)}
                          className={`font-num rounded-[5px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            durationMin === m
                              ? 'border-ink bg-ink text-white'
                              : 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong'
                          }`}
                        >
                          {m === 60 ? '1시간' : m === 90 ? '1.5시간' : '2시간'}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleSubmitInUse}
                      className="rounded-[6px] bg-vermilion px-3 py-1 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      등록
                    </button>
                  </div>
                </div>
              )}

              {activeReports.length > 0 && (
                <div className="mt-2.5 space-y-1.5">
                  {activeReports.map((rep) => {
                    const isMine = rep.reporterToken === clientToken;
                    return (
                      <div
                        key={rep.id}
                        className="flex items-center justify-between gap-2 rounded-[8px] border border-line bg-surface px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          {rep.reportType === 'LOCKED' ? (
                            <Lock
                              className="h-3.5 w-3.5 shrink-0 text-ink-secondary"
                              strokeWidth={1.75}
                            />
                          ) : (
                            <Hand
                              className="h-3.5 w-3.5 shrink-0 text-vermilion"
                              strokeWidth={1.75}
                            />
                          )}
                          <span className="truncate font-semibold text-ink">
                            {rep.reportType === 'LOCKED' ? '문 잠김' : rep.reason}
                          </span>
                          <span className="font-num shrink-0 text-[11px] text-ink-muted">
                            ({formatMinutes(rep.startMin)}–{formatMinutes(rep.endMin)})
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onUpvoteReport(rep.id, rep.upvotes)}
                            className="inline-flex items-center gap-1 rounded-[5px] border border-line bg-surface-subtle px-2 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-brand-border hover:bg-brand-soft hover:text-brand"
                          >
                            <ThumbsUp className="h-3 w-3" strokeWidth={1.75} />
                            <span className="font-num">맞아요 {rep.upvotes}</span>
                          </button>
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => onDeleteReport(rep.id)}
                              className="rounded-[5px] border border-vermilion-border bg-vermilion-soft px-2 py-1 text-[11px] font-medium text-vermilion transition-opacity hover:opacity-85"
                            >
                              해제
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Day Switcher */}
          <div className="mb-4 flex items-center gap-1 rounded-[8px] bg-surface-muted p-1">
            {visibleDays.map((d) => {
              const count = room.schedules[d]?.length ?? 0;
              const active = activeDay === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setActiveDay(d)}
                  className={`flex-1 rounded-[6px] py-1.5 text-xs transition-colors ${
                    active
                      ? 'bg-surface font-semibold text-ink shadow-2xs'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {DAY_LABELS[d]}
                  <span className="font-num ml-0.5 text-[10px] text-ink-muted">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Full Day Chronological Ledger */}
          <div className="relative space-y-1.5">
            {timeline.map((seg, idx) => {
              const duration = seg.endMin - seg.startMin;
              const isNowInSeg = queryMin >= seg.startMin && queryMin < seg.endMin;
              const isLast = idx === timeline.length - 1;

              if (seg.type === 'EMPTY') {
                return (
                  <div
                    key={`empty-${seg.startMin}-${idx}`}
                    className="flex items-stretch gap-3"
                  >
                    <div className="font-num w-[84px] shrink-0 pt-2 text-[11px] text-ink-muted">
                      {formatMinutes(seg.startMin)}–{formatMinutes(seg.endMin)}
                    </div>

                    <div className="relative flex w-3 shrink-0 flex-col items-center">
                      <span
                        className={`mt-2.5 h-2 w-2 rounded-full ${
                          isNowInSeg ? 'bg-sage' : 'border border-line-strong bg-surface'
                        }`}
                      />
                      {!isLast && <span className="mt-1 w-px flex-1 bg-line" />}
                    </div>

                    <div
                      className={`min-w-0 flex-1 ${
                        isNowInSeg
                          ? 'rounded-[8px] border border-sage-border bg-sage-soft/70 px-3 py-2'
                          : 'py-1.5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={isNowInSeg ? 'font-semibold text-sage' : 'text-ink-muted'}>
                          {isNowInSeg ? '현재 공강' : '공강'} · {formatDurationKo(duration)}
                        </span>
                        {isNowInSeg && (
                          <span className="rounded-[4px] bg-sage px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            지금
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              const s = seg.session!;
              const isIrregular =
                s.source === 'NOTICE' ||
                s.source === 'CLUB' ||
                s.source === 'MAKEUP' ||
                s.source === 'SEMINAR';
              const isLiveReport = s.source === 'LIVE_REPORT';

              const cardStyle = isNowInSeg
                ? 'border-vermilion-border bg-vermilion-soft/60'
                : isIrregular
                  ? 'border-brand-border bg-brand-soft/45'
                  : 'border-line bg-surface';

              const stampLabel =
                s.source === 'NOTICE'
                  ? '공지 행사'
                  : s.source === 'CLUB'
                    ? '동아리'
                    : s.source === 'MAKEUP'
                      ? '보강·시험'
                      : s.source === 'SEMINAR'
                        ? '세미나'
                        : isLiveReport
                          ? '현장 제보'
                          : !s.source && s.level === 'grad'
                            ? '대학원'
                            : null;

              return (
                <div
                  key={`lec-${seg.startMin}-${idx}`}
                  className="flex items-stretch gap-3"
                >
                  <div className="font-num w-[84px] shrink-0 pt-2.5 text-[11px] font-medium text-ink-secondary">
                    {formatMinutes(s.startMin)}–{formatMinutes(s.endMin)}
                  </div>

                  <div className="relative flex w-3 shrink-0 flex-col items-center">
                    <span
                      className={`mt-3 h-2 w-2 rounded-full ${
                        isNowInSeg
                          ? 'bg-vermilion'
                          : isIrregular
                            ? 'bg-brand'
                            : 'bg-ink-muted/60'
                      }`}
                    />
                    {!isLast && <span className="mt-1 w-px flex-1 bg-line" />}
                  </div>

                  <div className={`min-w-0 flex-1 rounded-[8px] border px-3 py-2.5 ${cardStyle}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-[13px] font-semibold leading-snug text-ink">
                        {s.title}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {stampLabel && (
                          <span
                            className={`rounded-[4px] border px-1.5 py-0.5 text-[10px] font-semibold ${
                              isLiveReport
                                ? 'border-vermilion-border bg-vermilion-soft text-vermilion'
                                : isIrregular
                                  ? 'border-brand-border bg-brand-soft text-brand'
                                  : 'border-line bg-surface-subtle text-ink-secondary'
                            }`}
                          >
                            {stampLabel}
                          </span>
                        )}
                        {isNowInSeg && (
                          <span className="rounded-[4px] bg-vermilion px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            진행 중
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-ink-secondary">
                        {s.professor && <span>{s.professor}</span>}
                        {s.department && <span>· {s.department}</span>}
                        {s.rawTime && <span className="text-ink-muted">({s.rawTime})</span>}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {s.sourceUrl && (
                          <a
                            href={s.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-0.5 rounded-[4px] border border-brand-border bg-surface px-1.5 py-0.5 text-[11px] font-medium text-brand transition-colors hover:bg-brand hover:text-white"
                          >
                            공지 원문
                            <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                          </a>
                        )}
                        {s.scheduleId && (
                          <button
                            type="button"
                            onClick={() => onDeleteSchedule(s.scheduleId!)}
                            title="내가 등록한 일정 삭제"
                            className="rounded-[4px] p-1 text-ink-muted transition-colors hover:bg-surface hover:text-vermilion"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    </div>

                    {s.noticeTitle && s.noticeTitle !== s.title && (
                      <div className="mt-1 text-[10px] text-ink-muted">
                        출처 공지: {s.noticeTitle}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Action */}
        <div className="border-t border-line bg-surface-subtle px-5 py-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenRegisterForRoom(room);
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-brand-border bg-surface py-2 text-xs font-semibold text-brand transition-colors hover:bg-brand-soft"
          >
            <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.75} />이 강의실에 동아리·보강 일정
            등록하기
          </button>
        </div>
      </div>
    </div>
  );
}
