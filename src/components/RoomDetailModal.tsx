import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarPlus,
  ChevronDown,
  Clock,
  ExternalLink,
  Hand,
  Lock,
  MapPin,
  Moon,
  Phone,
  ShieldAlert,
  Star,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import {
  DAY_KEYS,
  DAY_LABELS,
  type Classroom,
  type CommunitySchedule,
  type DayKey,
  type ExamPeriod,
  type LectureSession,
  type LiveReport,
  type LiveReportType,
  type RoomPolicySummary,
  type SessionSource,
} from '../types/timetable';
import { ExamPeriodBanner } from './ExamPeriodBanner';
import {
  buildDayTimeline,
  evaluateRoomAvailability,
  formatDurationKo,
  formatMinutes,
} from '../lib/availability';
import { getStudyAlternativeLink, resolveRoomReservationGuide } from '../lib/roomReservation';

interface RoomDetailModalProps {
  room: Classroom;
  selectedDate: string;
  initialDay: DayKey;
  queryMin: number;
  activeExamPeriod: ExamPeriod | null;
  policySummary?: RoomPolicySummary;
  activeReports: LiveReport[];
  pendingSchedules?: CommunitySchedule[];
  clientToken: string;
  isFavorite: boolean;
  onToggleFavorite: (roomId: string) => void;
  onCreateReport: (
    roomId: string,
    reportType: LiveReportType,
    reason: string,
    durationMin: number,
  ) => Promise<void>;
  onUpvoteReport: (reportId: string) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
  onDeleteSchedule: (scheduleId: string) => Promise<void>;
  onOpenRegisterForRoom: (room: Classroom) => void;
  onOpenEventsDrawer?: () => void;
  onClose: () => void;
}

type DetailViewMode = 'daily' | 'weekly';

const IN_USE_REASONS = ['동아리·학회 모임', '보강·특강 진행', '팀플·스터디'];

function isIrregularSource(source?: SessionSource): boolean {
  return (
    source === 'NOTICE' ||
    source === 'CLOSURE' ||
    source === 'CLUB' ||
    source === 'MAKEUP' ||
    source === 'SEMINAR'
  );
}

function getSessionStamp(s: LectureSession): string | null {
  if (s.source === 'NOTICE') return '공지 행사';
  if (s.source === 'CLOSURE') return '출입 통제';
  if (s.source === 'CLUB') return '동아리';
  if (s.source === 'MAKEUP') return '보강·시험';
  if (s.source === 'SEMINAR') return '세미나';
  if (s.source === 'LIVE_REPORT') return '현장 제보';
  if (!s.source && s.level === 'grad') return '대학원';
  return null;
}

export function RoomDetailModal({
  room,
  selectedDate,
  initialDay,
  queryMin,
  activeExamPeriod,
  policySummary,
  activeReports,
  pendingSchedules = [],
  clientToken,
  isFavorite,
  onToggleFavorite,
  onCreateReport,
  onUpvoteReport,
  onDeleteReport,
  onDeleteSchedule,
  onOpenRegisterForRoom,
  onOpenEventsDrawer,
  onClose,
}: RoomDetailModalProps) {
  const reservationGuide = resolveRoomReservationGuide(room);
  const studyAlternative = getStudyAlternativeLink();
  const reservationBadgeTone =
    reservationGuide.channelType === 'ONLINE_PORTAL'
      ? 'bg-brand-soft text-brand'
      : reservationGuide.channelType === 'RESTRICTED'
        ? 'bg-grey-200 text-grey-700'
        : 'bg-white text-grey-700';

  const [viewMode, setViewMode] = useState<DetailViewMode>('daily');
  const [activeDay, setActiveDay] = useState<DayKey>(initialDay);
  const [selectedSession, setSelectedSession] = useState<{
    day: DayKey;
    session: LectureSession;
  } | null>(null);
  const [showInUseForm, setShowInUseForm] = useState(false);
  const [selectedReason, setSelectedReason] = useState(IN_USE_REASONS[0]);
  const [durationMin, setDurationMin] = useState(90);
  const [submitting, setSubmitting] = useState(false);
  const [showReservationGuide, setShowReservationGuide] = useState(
    reservationGuide.channelType === 'ONLINE_PORTAL',
  );
  const [showNotices, setShowNotices] = useState(Boolean(policySummary?.hasRestricted));

  useEffect(() => {
    setActiveDay(initialDay);
    setShowInUseForm(false);
    setSelectedSession(null);
    setShowReservationGuide(reservationGuide.channelType === 'ONLINE_PORTAL');
    setShowNotices(Boolean(policySummary?.hasRestricted));
  }, [initialDay, room.id, reservationGuide.channelType, policySummary?.hasRestricted]);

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

  const hasSaturday = (room.schedules.sat?.length ?? 0) > 0 || initialDay === 'sat';
  const hasSunday = (room.schedules.sun?.length ?? 0) > 0 || initialDay === 'sun';
  const visibleDays: DayKey[] = hasSunday
    ? DAY_KEYS
    : hasSaturday
      ? DAY_KEYS.slice(0, 6)
      : DAY_KEYS.slice(0, 5);

  // Weekly grid hour bounds (09:00 ~ 21:00 default, expands if early/late lectures exist)
  const { gridStartHour, gridEndHour } = useMemo(() => {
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
  }, [room.schedules, visibleDays]);

  const gridStartMin = gridStartHour * 60;
  const gridEndMin = gridEndHour * 60;
  const gridSpanMin = Math.max(60, gridEndMin - gridStartMin);
  const gridHours = Array.from(
    { length: gridEndHour - gridStartHour },
    (_, i) => gridStartHour + i,
  );
  const hourHeightPx = 38;
  const totalGridHeightPx = gridHours.length * hourHeightPx;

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

  const isRestrictedEmpty =
    availability.status === 'EMPTY' && Boolean(policySummary?.hasRestricted);

  const statusCardClass =
    availability.status === 'EMPTY'
      ? isRestrictedEmpty
        ? 'glass-card'
        : 'border border-sage-border bg-sage-soft/90'
      : availability.status === 'SOON_OCCUPIED'
        ? 'border border-ochre-border bg-ochre-soft/90'
        : 'glass-card';

  const hasExamNotice = isSameDayAsQuery && Boolean(activeExamPeriod);
  const hasPendingNotice = isSameDayAsQuery && pendingSchedules.length > 0;
  const activePolicies = policySummary?.activePolicies ?? [];
  const noticeCount =
    (hasExamNotice ? 1 : 0) +
    (room.isSpecialRoom ? 1 : 0) +
    (hasPendingNotice ? 1 : 0) +
    activePolicies.length;

  const noticeTags: string[] = [];
  if (hasExamNotice) noticeTags.push('시험기간');
  if (room.isSpecialRoom) noticeTags.push('실습실');
  if (hasPendingNotice) noticeTags.push(`미확인 ${pendingSchedules.length}건`);
  for (const pol of activePolicies.slice(0, 2)) {
    noticeTags.push(pol.shortBadge || pol.title);
  }

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-scrim/20 backdrop-blur-[2px] lg:items-stretch lg:justify-end lg:bg-transparent lg:p-3 lg:backdrop-blur-none"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${room.displayName} 상세 시간표`}
        onClick={(e) => e.stopPropagation()}
        className="glass-sheet animate-sheet flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-[26px] lg:ml-auto lg:h-full lg:max-h-none lg:w-[404px] lg:rounded-[24px] xl:w-[432px]"
      >
        {/* Mobile Handle */}
        <div
          className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-grey-400/60 lg:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/60 px-5 pt-4 pb-3">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="mb-1 hidden items-center gap-1 text-[12.5px] font-bold text-brand hover:underline lg:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
              목록으로
            </button>
            <h2 className="truncate text-[20px] font-extrabold tracking-tight text-grey-900">
              {room.displayName}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-grey-600">
              {room.buildingName} · {room.floorLabel}
              {room.isSpecialRoom ? ' · 실습실' : ''}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleFavorite(room.id)}
              aria-label={isFavorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
              className={`flex h-8 w-8 items-center justify-center rounded-full bg-white/65 transition-colors hover:bg-white ${
                isFavorite ? 'text-ochre-dot' : 'text-grey-500 hover:text-grey-800'
              }`}
            >
              <Star
                className={`h-[17px] w-[17px] ${isFavorite ? 'fill-ochre-dot' : ''}`}
                strokeWidth={1.75}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/65 text-grey-500 transition-colors hover:bg-white hover:text-grey-900"
            >
              <X className="h-[17px] w-[17px]" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5 sm:px-5 no-scrollbar">
          {/* 1. Hero Status Summary Card FIRST */}
          <div className={`rounded-[20px] px-4 py-4 shadow-xs ${statusCardClass}`}>
            <p className="text-[12px] font-semibold text-grey-600 tabular-nums">
              {isSameDayAsQuery ? `${selectedDate.replace(/-/g, '.')} ` : ''}
              {DAY_LABELS[activeDay]}요일 {formatMinutes(queryMin)} 기준
            </p>

            {availability.status === 'LOCKED' && availability.activeLockReport ? (
              <div className="mt-1.5">
                <p className="flex items-center gap-1.5 text-[18px] font-extrabold text-grey-900">
                  <Lock className="h-4 w-4 text-grey-600" strokeWidth={2} />문 잠김이 제보된
                  강의실이에요
                </p>
                <p className="mt-1 text-[13px] text-grey-600">
                  다른 학생이 문 잠김을 제보했어요 (공감 {availability.activeLockReport.upvotes}명).
                  다른 빈 강의실을 이용해 주세요.
                </p>
              </div>
            ) : availability.status === 'OCCUPIED' && availability.currentSession ? (
              <div className="mt-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-[18px] font-extrabold text-grey-900">
                    {availability.currentSession.source === 'CLOSURE'
                      ? `${formatMinutes(availability.currentSession.endMin)}까지 출입 통제예요`
                      : `${formatMinutes(availability.currentSession.endMin)}에 수업이 끝나요`}
                  </p>
                  <span className="shrink-0 text-[13.5px] font-bold text-grey-600 tabular-nums">
                    {availability.currentEndsInMinutes}분 남음
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-grey-700">
                  <strong className="font-bold text-grey-900">
                    {availability.currentSession.title}
                  </strong>
                  {availability.currentSession.professor
                    ? ` · ${availability.currentSession.professor}`
                    : ''}{' '}
                  ({formatMinutes(availability.currentSession.startMin)}–
                  {formatMinutes(availability.currentSession.endMin)})
                </p>
                {availability.nextEmptyAtMin !== null &&
                  availability.nextEmptyAtMin > availability.currentSession.endMin && (
                    <p className="mt-1 text-[12px] text-grey-500">
                      연강 포함 실제 공실 시각: {formatMinutes(availability.nextEmptyAtMin)}
                    </p>
                  )}
              </div>
            ) : availability.status === 'SOON_OCCUPIED' && availability.nextSession ? (
              <div className="mt-1.5">
                <p className="text-[19px] font-extrabold text-ochre tabular-nums">
                  {availability.freeMinutes}분 뒤 다음 일정 시작
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-grey-700">
                  <strong className="font-semibold text-grey-900">
                    {formatMinutes(availability.nextSession.startMin)}
                  </strong>{' '}
                  {availability.nextSession.title} 수강 시 지금 입실할 수 있어요.
                </p>
              </div>
            ) : (
              <div className="mt-1.5">
                <div className="flex items-center gap-1.5">
                  {!isRestrictedEmpty && (
                    <span className="h-2 w-2 rounded-full bg-sage" aria-hidden="true" />
                  )}
                  <p
                    className={`text-[13px] font-bold ${
                      isRestrictedEmpty ? 'text-grey-900' : 'text-sage'
                    }`}
                  >
                    {isRestrictedEmpty
                      ? '예정 수업은 없지만 이용이 제한된 공간이에요'
                      : '지금 바로 쓸 수 있어요'}
                  </p>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <p
                    className={`text-[21px] font-extrabold tracking-tight tabular-nums ${
                      isRestrictedEmpty ? 'text-grey-900' : 'text-sage'
                    }`}
                  >
                    {availability.isFreeRestOfDay
                      ? '오늘 계속 비어 있음'
                      : `${formatDurationKo(availability.freeMinutes)} 여유`}
                  </p>
                  {!availability.isFreeRestOfDay && (
                    <span className="shrink-0 text-[12.5px] font-bold text-grey-800 tabular-nums">
                      {formatMinutes(availability.emptyUntilMin!)}까지
                    </span>
                  )}
                </div>
                {!availability.isFreeRestOfDay && availability.nextSession && (
                  <p className="mt-1 text-[12.5px] text-grey-600">
                    다음 일정: {formatMinutes(availability.nextSession.startMin)}{' '}
                    {availability.nextSession.title}
                  </p>
                )}
                {availability.prevSession && (
                  <p className="mt-0.5 text-[12px] text-grey-500">
                    직전 일정({availability.prevSession.title}){' '}
                    {formatMinutes(availability.prevSession.endMin)} 종료
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 2. Collapsible Notices & Policies Summary */}
          {noticeCount > 0 && (
            <div className="rounded-[16px] glass-card px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setShowNotices((v) => !v)}
                aria-expanded={showNotices}
                className="flex w-full items-center justify-between gap-2 text-left text-[12.5px]"
              >
                <span
                  className={`flex min-w-0 items-center gap-1.5 font-bold ${
                    policySummary?.hasRestricted ? 'text-vermilion' : 'text-ochre'
                  }`}
                >
                  {policySummary?.hasRestricted ? (
                    <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                  )}
                  <span className="truncate">
                    이용 참고사항 {noticeCount}건 ({noticeTags.join(' · ')})
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 text-[12px] font-semibold text-grey-500">
                  {showNotices ? '접기' : '펼치기'}
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${showNotices ? 'rotate-180' : ''}`}
                    strokeWidth={2}
                  />
                </span>
              </button>

              {showNotices && (
                <div className="mt-2.5 space-y-2 border-t border-white/60 pt-2.5">
                  {hasExamNotice && activeExamPeriod && (
                    <ExamPeriodBanner examPeriod={activeExamPeriod} compact />
                  )}

                  {room.isSpecialRoom && (
                    <div className="flex items-start gap-2 rounded-[12px] bg-ochre-soft px-3.5 py-2.5 text-[12.5px] text-ochre">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span className="leading-snug">
                        {room.roomNote || '실습·특수 강의실이라 평시 출입문이 잠겨 있을 수 있어요.'}
                      </span>
                    </div>
                  )}

                  {hasPendingNotice && (
                    <div className="rounded-[12px] border border-ochre/25 bg-ochre-soft/80 px-3.5 py-2.5 text-[12.5px] text-grey-800">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ochre">
                          미확인 동아리·보강 제보 {pendingSchedules.length}건 (시간표 미반영)
                        </span>
                        {onOpenEventsDrawer && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenEventsDrawer();
                            }}
                            className="shrink-0 font-semibold text-brand hover:underline"
                          >
                            확인·신고하기
                          </button>
                        )}
                      </div>
                      <ul className="mt-1.5 space-y-1 text-[12px] text-grey-700">
                        {pendingSchedules.map((sch) => (
                          <li key={sch.id}>
                            · {formatMinutes(sch.startMin)}–{formatMinutes(sch.endMin)}{' '}
                            {sch.organization} ({sch.title})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activePolicies.map((pol) => {
                    if (pol.level === 'RESTRICTED' || pol.level === 'CAUTION') {
                      const isRestricted = pol.level === 'RESTRICTED';
                      return (
                        <div
                          key={pol.id}
                          className={`flex items-start gap-2 rounded-[12px] px-3.5 py-2.5 text-[12.5px] ${
                            isRestricted
                              ? 'bg-vermilion-soft text-vermilion'
                              : 'bg-ochre-soft text-ochre'
                          }`}
                        >
                          {isRestricted ? (
                            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                          )}
                          <div className="min-w-0 leading-snug">
                            <div className="font-semibold">{pol.title}</div>
                            <p className="mt-0.5 text-[12px] opacity-90">
                              {pol.description}
                              {pol.sourceUrl && (
                                <>
                                  {' '}
                                  <a
                                    href={pol.sourceUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-semibold underline underline-offset-2"
                                  >
                                    {pol.sourceLabel ?? '안내 원문'}
                                  </a>
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={pol.id}
                        className="flex items-start gap-2 rounded-[12px] bg-white/75 px-3.5 py-2.5 text-[12.5px] text-grey-700"
                      >
                        <Moon
                          className="mt-0.5 h-4 w-4 shrink-0 text-grey-500"
                          strokeWidth={1.75}
                        />
                        <div className="min-w-0 leading-snug">
                          <div className="font-semibold text-grey-900">{pol.title}</div>
                          <p className="mt-0.5 text-[12px] text-grey-600">
                            {pol.description}
                            {pol.sourceUrl && (
                              <>
                                {' '}
                                <a
                                  href={pol.sourceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-medium text-brand hover:underline"
                                >
                                  {pol.sourceLabel ?? '안내 원문'}
                                </a>
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Live Crowdsource Reporting Strip */}
          {isSameDayAsQuery && (
            <div className="rounded-[18px] glass-card px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12.5px] font-bold text-grey-800">
                  현장 상황이 시간표와 다른가요?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setShowInUseForm((v) => !v)}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-white/85 px-3 text-[12px] font-bold text-vermilion ring-1 ring-white transition-colors hover:bg-vermilion-soft"
                  >
                    <Hand className="h-3.5 w-3.5" strokeWidth={1.75} />
                    사용 중 제보
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitLocked}
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-white/85 px-3 text-[12px] font-bold text-grey-700 ring-1 ring-white transition-colors hover:bg-white"
                  >
                    <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />문 잠김
                  </button>
                </div>
              </div>

              {showInUseForm && (
                <div className="mt-3 space-y-2.5 rounded-[12px] bg-white p-3 shadow-[0_1px_4px_rgba(0,0,0,0.05)]">
                  <div className="flex flex-wrap gap-1.5">
                    {IN_USE_REASONS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setSelectedReason(r)}
                        className={`rounded-full px-3 py-1 text-[12px] font-medium ${
                          selectedReason === r
                            ? 'bg-brand-soft text-brand ring-1 ring-brand-border'
                            : 'bg-grey-100 text-grey-700 hover:bg-grey-200'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 text-[12px]">
                      <span className="text-grey-500">예상 시간</span>
                      {[60, 90, 120].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setDurationMin(m)}
                          className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                            durationMin === m
                              ? 'bg-brand-soft text-brand ring-1 ring-brand-border'
                              : 'bg-grey-100 text-grey-600 hover:bg-grey-200'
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
                      className="rounded-full bg-vermilion px-3.5 py-1 text-[12px] font-semibold text-on-color hover:opacity-90 disabled:opacity-60"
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
                        className="flex items-center justify-between gap-2 rounded-[10px] bg-white px-3 py-2 text-[12px]"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          {rep.reportType === 'LOCKED' ? (
                            <Lock
                              className="h-3.5 w-3.5 shrink-0 text-grey-600"
                              strokeWidth={1.75}
                            />
                          ) : (
                            <Hand
                              className="h-3.5 w-3.5 shrink-0 text-vermilion"
                              strokeWidth={1.75}
                            />
                          )}
                          <span className="truncate font-semibold text-grey-900">
                            {rep.reportType === 'LOCKED' ? '문 잠김' : rep.reason}
                          </span>
                          <span className="shrink-0 text-[11px] text-grey-500">
                            {formatMinutes(rep.startMin)}–{formatMinutes(rep.endMin)}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onUpvoteReport(rep.id)}
                            className="inline-flex items-center gap-1 rounded-full bg-grey-100 px-2.5 py-1 text-[11px] font-medium text-grey-700 hover:bg-brand-soft hover:text-brand"
                          >
                            <ThumbsUp className="h-3 w-3" strokeWidth={1.75} />
                            맞아요 {rep.upvotes}
                          </button>
                          {isMine && (
                            <button
                              type="button"
                              onClick={() => onDeleteReport(rep.id)}
                              className="rounded-full bg-vermilion-soft px-2.5 py-1 text-[11px] font-medium text-vermilion hover:opacity-85"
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

          {/* 3. Timetable Card */}
          <div className="rounded-[20px] glass-card p-4">
            {/* View Mode Switcher: Daily vs Weekly Timetable */}
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-extrabold text-grey-900">강의실 시간표</h3>
              <div className="inline-flex rounded-[10px] glass-well p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('daily')}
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
                  onClick={() => setViewMode('weekly')}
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
              <>
                {/* Day Switcher */}
                <div className="mb-3 flex items-center gap-1 rounded-[10px] glass-well p-1">
                  {visibleDays.map((d) => {
                    const count = room.schedules[d]?.length ?? 0;
                    const active = activeDay === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setActiveDay(d)}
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
                              {isNowInSeg && (
                                <span className="font-bold text-brand">· 진행 중</span>
                              )}
                            </div>
                            <div className="mt-0.5 text-[13.5px] font-bold text-grey-900">
                              {s.title}
                            </div>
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
            ) : (
              /* Weekly Timetable Grid (White Glass Blocks) */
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
                          onClick={() => {
                            setActiveDay(d);
                            setViewMode('daily');
                          }}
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
                            const clampedStart = Math.max(
                              gridStartMin,
                              Math.min(gridEndMin, s.startMin),
                            );
                            const clampedEnd = Math.max(
                              gridStartMin,
                              Math.min(gridEndMin, s.endMin),
                            );
                            if (clampedEnd <= clampedStart) return null;

                            const topPct = ((clampedStart - gridStartMin) / gridSpanMin) * 100;
                            const heightPct = ((clampedEnd - clampedStart) / gridSpanMin) * 100;
                            const isIrregular = isIrregularSource(s.source);
                            const isLiveReport = s.source === 'LIVE_REPORT';
                            const isPicked =
                              selectedSession?.day === d && selectedSession?.session === s;

                            const blockTone = isLiveReport
                              ? 'bg-vermilion-soft border-l-vermilion text-grey-900'
                              : isIrregular
                                ? 'bg-ochre-soft border-l-ochre-dot text-grey-900'
                                : 'bg-brand-soft border-l-brand text-grey-900';

                            return (
                              <button
                                key={`${d}-${s.startMin}-${idx}`}
                                type="button"
                                onClick={() => setSelectedSession({ day: d, session: s })}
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
                            {(selectedSession.session.professor ||
                              selectedSession.session.department) && (
                              <p className="mt-0.5 text-[12px] text-grey-600">
                                {[
                                  selectedSession.session.professor,
                                  selectedSession.session.department,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedSession(null)}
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
            )}
          </div>

          {/* Collapsible Room Reservation Guide */}
          <div className="rounded-[18px] glass-card">
            <button
              type="button"
              onClick={() => setShowReservationGuide((v) => !v)}
              aria-expanded={showReservationGuide}
              className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Building2 className="h-4 w-4 shrink-0 text-grey-600" strokeWidth={1.75} />
                  <span className="text-[13px] font-semibold text-grey-900">
                    스터디·회의 대관 안내
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${reservationBadgeTone}`}
                  >
                    {reservationGuide.badge}
                  </span>
                </div>
                <p className="mt-0.5 truncate pl-5.5 text-[12px] text-grey-500">
                  {reservationGuide.officeName}
                </p>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-grey-400 transition-transform ${
                  showReservationGuide ? 'rotate-180' : ''
                }`}
                strokeWidth={1.75}
              />
            </button>

            {showReservationGuide && (
              <div className="border-t border-grey-200/70 px-4 pt-3 pb-3.5 text-[12.5px] text-grey-700">
                <p className="leading-relaxed">{reservationGuide.summary}</p>

                {(reservationGuide.officeLocation ||
                  reservationGuide.officePhone ||
                  reservationGuide.leadTime) && (
                  <div className="mt-2.5 space-y-1 text-[12px] text-grey-600">
                    {reservationGuide.officeLocation && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-grey-400" strokeWidth={1.75} />
                        <span>위치: {reservationGuide.officeLocation}</span>
                      </div>
                    )}
                    {reservationGuide.officePhone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-grey-400" strokeWidth={1.75} />
                        <span>
                          문의:{' '}
                          <a
                            href={`tel:${reservationGuide.officePhone}`}
                            className="font-medium text-brand hover:underline"
                          >
                            {reservationGuide.officePhone}
                          </a>
                        </span>
                      </div>
                    )}
                    {reservationGuide.leadTime && (
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-grey-400" strokeWidth={1.75} />
                        <span>{reservationGuide.leadTime}</span>
                      </div>
                    )}
                  </div>
                )}

                {reservationGuide.primaryLink && (
                  <div className="mt-3">
                    <a
                      href={reservationGuide.primaryLink.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-brand shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:bg-brand-soft"
                    >
                      {reservationGuide.primaryLink.label}
                      <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                    </a>
                  </div>
                )}

                {reservationGuide.showStudyAlternatives && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-grey-200/70 pt-2.5 text-[12px] text-grey-600">
                    <span>2~6인 소규모 스터디·회의라면?</span>
                    <a
                      href={studyAlternative.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                    >
                      {studyAlternative.label}
                      <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Bottom CTA */}
        <div className="border-t border-white/60 px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenRegisterForRoom(room);
            }}
            className="tactile-press flex w-full items-center justify-center gap-1.5 rounded-[14px] bg-white/80 py-3 text-[14px] font-bold text-grey-900 ring-1 ring-white transition-colors hover:bg-white"
          >
            <CalendarPlus className="h-4 w-4 text-brand" strokeWidth={1.75} />이 강의실에
            동아리·보강 일정 등록하기
          </button>
        </div>
      </div>
    </div>
  );
}
