import {
  AlertTriangle,
  Building2,
  ChevronDown,
  Clock,
  ExternalLink,
  Lock,
  MapPin,
  Moon,
  Phone,
  ShieldAlert,
} from 'lucide-react';
import {
  DAY_LABELS,
  type Classroom,
  type CommunitySchedule,
  type DayKey,
  type ExamPeriod,
  type RoomAvailability,
  type RoomPolicySummary,
  type RoomReservationGuide,
} from '../types/timetable';
import { ExamPeriodBanner } from './ExamPeriodBanner';
import { formatDurationKo, formatMinutes } from '../lib/availability';
import { getStudyAlternativeLink } from '../lib/roomReservation';

interface RoomStatusCardProps {
  availability: RoomAvailability;
  isRestrictedEmpty: boolean;
  isSameDayAsQuery: boolean;
  selectedDate: string;
  activeDay: DayKey;
  queryMin: number;
}

/** 강의실 상세 맨 위: 지금(조회 시각) 이 강의실 상태 요약 */
export function RoomStatusCard({
  availability,
  isRestrictedEmpty,
  isSameDayAsQuery,
  selectedDate,
  activeDay,
  queryMin,
}: RoomStatusCardProps) {
  const statusCardClass =
    availability.status === 'EMPTY'
      ? isRestrictedEmpty
        ? 'glass-card'
        : 'border border-sage-border bg-sage-soft/90'
      : availability.status === 'SOON_OCCUPIED'
        ? 'border border-ochre-border bg-ochre-soft/90'
        : 'glass-card';

  return (
    <div className={`rounded-[20px] px-4 py-4 shadow-xs ${statusCardClass}`}>
      <p className="text-[12px] font-semibold text-grey-600 tabular-nums">
        {isSameDayAsQuery ? `${selectedDate.replace(/-/g, '.')} ` : ''}
        {DAY_LABELS[activeDay]}요일 {formatMinutes(queryMin)} 기준
      </p>

      {availability.status === 'LOCKED' && availability.activeLockReport ? (
        <div className="mt-1.5">
          <p className="flex items-center gap-1.5 text-[18px] font-extrabold text-grey-900">
            <Lock className="h-4 w-4 text-grey-600" strokeWidth={2} />문 잠김이 제보된 강의실이에요
          </p>
          <p className="mt-1 text-[13px] text-grey-600">
            다른 학생이 문 잠김을 제보했어요 (공감 {availability.activeLockReport.upvotes}명). 다른
            빈 강의실을 이용해 주세요.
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
            <strong className="font-bold text-grey-900">{availability.currentSession.title}</strong>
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
  );
}

interface RoomNoticesCardProps {
  room: Classroom;
  isSameDayAsQuery: boolean;
  activeExamPeriod: ExamPeriod | null;
  policySummary?: RoomPolicySummary;
  pendingSchedules: CommunitySchedule[];
  showNotices: boolean;
  onToggle: () => void;
  onOpenEventsDrawer?: () => void;
  onClose: () => void;
}

/** 이용 참고사항(시험기간·실습실·미확인 제보·이용 정책) 접기/펼치기 카드. 없으면 그리지 않음 */
export function RoomNoticesCard({
  room,
  isSameDayAsQuery,
  activeExamPeriod,
  policySummary,
  pendingSchedules,
  showNotices,
  onToggle,
  onOpenEventsDrawer,
  onClose,
}: RoomNoticesCardProps) {
  const hasExamNotice = isSameDayAsQuery && Boolean(activeExamPeriod);
  const hasPendingNotice = isSameDayAsQuery && pendingSchedules.length > 0;
  const activePolicies = policySummary?.activePolicies ?? [];
  const noticeCount =
    (hasExamNotice ? 1 : 0) +
    (room.isSpecialRoom ? 1 : 0) +
    (hasPendingNotice ? 1 : 0) +
    activePolicies.length;
  if (noticeCount === 0) return null;

  const noticeTags: string[] = [];
  if (hasExamNotice) noticeTags.push('시험기간');
  if (room.isSpecialRoom) noticeTags.push('실습실');
  if (hasPendingNotice) noticeTags.push(`미확인 ${pendingSchedules.length}건`);
  for (const pol of activePolicies.slice(0, 2)) {
    noticeTags.push(pol.shortBadge || pol.title);
  }

  return (
    <div className="rounded-[16px] glass-card px-3.5 py-2.5">
      <button
        type="button"
        onClick={onToggle}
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
                    · {formatMinutes(sch.startMin)}–{formatMinutes(sch.endMin)} {sch.organization} (
                    {sch.title})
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
                    isRestricted ? 'bg-vermilion-soft text-vermilion' : 'bg-ochre-soft text-ochre'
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
                <Moon className="mt-0.5 h-4 w-4 shrink-0 text-grey-500" strokeWidth={1.75} />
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
  );
}

interface ReservationGuideCardProps {
  reservationGuide: RoomReservationGuide;
  showReservationGuide: boolean;
  onToggle: () => void;
}

/** 스터디·회의 대관 안내 접기/펼치기 카드 */
export function ReservationGuideCard({
  reservationGuide,
  showReservationGuide,
  onToggle,
}: ReservationGuideCardProps) {
  const studyAlternative = getStudyAlternativeLink();
  const reservationBadgeTone =
    reservationGuide.channelType === 'ONLINE_PORTAL'
      ? 'bg-brand-soft text-brand'
      : reservationGuide.channelType === 'RESTRICTED'
        ? 'bg-grey-200 text-grey-700'
        : 'bg-white text-grey-700';

  return (
    <div className="rounded-[18px] glass-card">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={showReservationGuide}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Building2 className="h-4 w-4 shrink-0 text-grey-600" strokeWidth={1.75} />
            <span className="text-[13px] font-semibold text-grey-900">스터디·회의 대관 안내</span>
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
  );
}
