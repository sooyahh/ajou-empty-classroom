import { useEffect, useState } from 'react';
import { useEscapeToClose } from '../hooks/useEscapeToClose';
import { useRoomReportForm } from '../hooks/useRoomReportForm';
import { ArrowLeft, CalendarPlus, Star, X } from 'lucide-react';
import {
  DAY_KEYS,
  type Classroom,
  type CommunitySchedule,
  type DayKey,
  type ExamPeriod,
  type LiveReport,
  type LiveReportType,
  type RoomPolicySummary,
} from '../types/timetable';
import { buildDayTimeline, evaluateRoomAvailability } from '../lib/availability';
import { resolveRoomReservationGuide } from '../lib/roomReservation';
import { ReservationGuideCard, RoomNoticesCard, RoomStatusCard } from './RoomDetailCards';
import { LiveReportStrip } from './LiveReportStrip';
import { RoomTimetableCard, type DetailViewMode, type PickedSession } from './RoomTimetableCard';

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

  const [viewMode, setViewMode] = useState<DetailViewMode>('daily');
  const [activeDay, setActiveDay] = useState<DayKey>(initialDay);
  const [selectedSession, setSelectedSession] = useState<PickedSession | null>(null);
  const reportForm = useRoomReportForm(room.id, onCreateReport);
  const { setShowInUseForm } = reportForm;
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
  }, [
    initialDay,
    room.id,
    reservationGuide.channelType,
    policySummary?.hasRestricted,
    setShowInUseForm,
  ]);

  useEscapeToClose(onClose);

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

  const isRestrictedEmpty =
    availability.status === 'EMPTY' && Boolean(policySummary?.hasRestricted);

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
          <RoomStatusCard
            availability={availability}
            isRestrictedEmpty={isRestrictedEmpty}
            isSameDayAsQuery={isSameDayAsQuery}
            selectedDate={selectedDate}
            activeDay={activeDay}
            queryMin={queryMin}
          />

          {/* 2. Collapsible Notices & Policies Summary */}
          <RoomNoticesCard
            room={room}
            isSameDayAsQuery={isSameDayAsQuery}
            activeExamPeriod={activeExamPeriod}
            policySummary={policySummary}
            pendingSchedules={pendingSchedules}
            showNotices={showNotices}
            onToggle={() => setShowNotices((v) => !v)}
            onOpenEventsDrawer={onOpenEventsDrawer}
            onClose={onClose}
          />

          {/* Live Crowdsource Reporting Strip */}
          {isSameDayAsQuery && (
            <LiveReportStrip
              form={reportForm}
              activeReports={activeReports}
              clientToken={clientToken}
              onUpvoteReport={onUpvoteReport}
              onDeleteReport={onDeleteReport}
            />
          )}

          {/* 3. Timetable Card */}
          <RoomTimetableCard
            room={room}
            visibleDays={visibleDays}
            initialDay={initialDay}
            activeDay={activeDay}
            queryMin={queryMin}
            timeline={timeline}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onDayChange={setActiveDay}
            selectedSession={selectedSession}
            onSelectSession={setSelectedSession}
            onDeleteSchedule={onDeleteSchedule}
          />

          {/* Collapsible Room Reservation Guide */}
          <ReservationGuideCard
            reservationGuide={reservationGuide}
            showReservationGuide={showReservationGuide}
            onToggle={() => setShowReservationGuide((v) => !v)}
          />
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
