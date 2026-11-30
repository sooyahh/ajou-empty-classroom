import { ArrowLeft, CalendarClock, MapPin, Navigation, SlidersHorizontal, X } from 'lucide-react';
import { DAY_LABELS, type BuildingInfo, type Classroom, type MyFreeGap } from '../types/timetable';
import { formatDurationKo, formatMinutes } from '../lib/availability';
import type { RankedGapRoom } from '../lib/myTimetable';
import { TimelineAxis, TimelineBar, type ListTimeline } from './RoomTimeline';

interface GapRecommendationPanelProps {
  gap: MyFreeGap;
  windowStartMin: number;
  canToggleNowStart: boolean;
  useNowStart: boolean;
  onToggleUseNowStart: (val: boolean) => void;
  fullRooms: RankedGapRoom[];
  partialRooms: RankedGapRoom[];
  timeline: ListTimeline;
  excludeSpecial: boolean;
  onToggleExcludeSpecial: (val: boolean) => void;
  excludeRestricted: boolean;
  onToggleExcludeRestricted: (val: boolean) => void;
  selectedBuildingMeta: BuildingInfo | null;
  onClearBuilding: () => void;
  onExit: () => void;
  onOpenMyTimetable: () => void;
  onSelectRoom: (room: Classroom) => void;
}

function formatRouteSummary(gap: MyFreeGap): string {
  if (gap.kind === 'CUSTOM') {
    return '직접 선택한 시간대 기준';
  }
  const prevLabel = gap.prevClass
    ? `${gap.prevClass.buildingName ?? '온라인'}(${gap.prevClass.title})`
    : null;
  const nextLabel = gap.nextClass
    ? `${gap.nextClass.buildingName ?? '온라인'}(${gap.nextClass.title})`
    : null;

  if (prevLabel && nextLabel) {
    return `${prevLabel} → ${nextLabel} 동선순`;
  }
  if (nextLabel) {
    return `${nextLabel} 근처 우선`;
  }
  if (prevLabel) {
    return `${prevLabel} 근처 우선`;
  }
  return '캠퍼스 전체 추천';
}

function GapRoomCard({
  item,
  windowStartMin,
  timeline,
  onSelect,
}: {
  item: RankedGapRoom;
  windowStartMin: number;
  timeline: ListTimeline;
  onSelect: (room: Classroom) => void;
}) {
  const { room, policySummary, evaluation, proximityBadge } = item;
  const isFull = evaluation.tier === 'FULL';

  const visibleBadge = policySummary.activePolicies.find(
    (p) => p.level !== 'INFO' && p.shortBadge && p.shortBadge.trim().length > 0,
  );

  const detailText = evaluation.isFreeRestOfDay
    ? '오늘 남은 수업 없음'
    : evaluation.usableUntilMin !== null
      ? `${formatMinutes(evaluation.usableUntilMin)}까지 비어 있음`
      : '';

  const rightLabel = evaluation.isFreeRestOfDay
    ? '오늘 계속'
    : formatDurationKo(evaluation.usableMinutes);

  const displayTitle = room.displayName.replace(/호{2,}$/, '호');

  return (
    <button
      type="button"
      onClick={() => onSelect(room)}
      className="block w-full px-5 py-3.5 text-left transition-colors hover:bg-grey-50 active:bg-grey-100"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[15.5px] font-semibold text-grey-900">
              {displayTitle}
            </span>
            {proximityBadge && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand">
                <MapPin className="h-3 w-3" strokeWidth={2} />
                {proximityBadge}
              </span>
            )}
            {room.isSpecialRoom && (
              <span className="rounded-full bg-grey-100 px-2 py-0.5 text-[11px] font-medium text-grey-600">
                실습실
              </span>
            )}
            {visibleBadge?.shortBadge && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  visibleBadge.level === 'RESTRICTED'
                    ? 'bg-vermilion-soft text-vermilion'
                    : 'bg-ochre-soft text-ochre'
                }`}
              >
                {visibleBadge.shortBadge}
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-[13.5px] text-grey-600">
            <span className={`font-semibold ${isFull ? 'text-sage' : 'text-ochre'}`}>
              {isFull ? '공강 내내 가능' : '부분 가용'}
            </span>
            {detailText && (
              <span>
                {' '}
                · {formatMinutes(windowStartMin)}~
                {evaluation.usableUntilMin !== null
                  ? formatMinutes(evaluation.usableUntilMin)
                  : '종료'}{' '}
                ({detailText})
              </span>
            )}
          </div>
        </div>
        <div
          className={`shrink-0 text-right text-[14.5px] font-semibold ${
            isFull ? 'text-sage' : 'text-grey-800'
          }`}
        >
          {rightLabel}
        </div>
      </div>

      <TimelineBar
        sessions={room.schedules[timeline.day] ?? []}
        timeline={timeline}
        soonStartMin={null}
      />
    </button>
  );
}

export function GapRecommendationPanel({
  gap,
  windowStartMin,
  canToggleNowStart,
  useNowStart,
  onToggleUseNowStart,
  fullRooms,
  partialRooms,
  timeline,
  excludeSpecial,
  onToggleExcludeSpecial,
  excludeRestricted,
  onToggleExcludeRestricted,
  selectedBuildingMeta,
  onClearBuilding,
  onExit,
  onOpenMyTimetable,
  onSelectRoom,
}: GapRecommendationPanelProps) {
  const effectiveDuration = Math.max(0, gap.endMin - windowStartMin);

  return (
    <div className="pb-6">
      {/* Context Header */}
      <div className="border-b border-grey-100 bg-grey-50/70 px-5 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1 text-[13px] font-medium text-grey-600 hover:text-grey-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            일반 목록으로
          </button>
          <button
            type="button"
            onClick={onOpenMyTimetable}
            className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[12px] font-medium text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100"
          >
            <CalendarClock className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
            시간표 편집
          </button>
        </div>

        <h2 className="mt-2 text-[18px] font-bold tracking-tight text-grey-900">
          {DAY_LABELS[gap.day]}요일 {formatMinutes(windowStartMin)}~{formatMinutes(gap.endMin)} 빈
          강의실
          <span className="ml-1.5 text-[14px] font-semibold text-brand">
            ({formatDurationKo(effectiveDuration)})
          </span>
        </h2>

        <div className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-grey-600">
          <Navigation className="h-3.5 w-3.5 shrink-0 text-brand" strokeWidth={1.75} />
          <span className="truncate">{formatRouteSummary(gap)}</span>
        </div>

        {canToggleNowStart && (
          <div className="mt-2.5 inline-flex rounded-[10px] bg-grey-200/70 p-0.5 text-[12px]">
            <button
              type="button"
              onClick={() => onToggleUseNowStart(true)}
              className={`rounded-[8px] px-2.5 py-1 font-medium transition-colors ${
                useNowStart ? 'bg-white text-grey-900 shadow-xs' : 'text-grey-600'
              }`}
            >
              지금 시각부터
            </button>
            <button
              type="button"
              onClick={() => onToggleUseNowStart(false)}
              className={`rounded-[8px] px-2.5 py-1 font-medium transition-colors ${
                !useNowStart ? 'bg-white text-grey-900 shadow-xs' : 'text-grey-600'
              }`}
            >
              공강 시작({formatMinutes(gap.startMin)})부터
            </button>
          </div>
        )}

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11.5px] text-grey-500">
            <SlidersHorizontal className="h-3 w-3" strokeWidth={1.75} />
          </span>
          <button
            type="button"
            onClick={() => onToggleExcludeSpecial(!excludeSpecial)}
            className={`h-7 rounded-full px-2.5 text-[12px] font-medium ${
              excludeSpecial
                ? 'bg-grey-900 text-white'
                : 'bg-white text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100'
            }`}
          >
            실습실 제외
          </button>
          <button
            type="button"
            onClick={() => onToggleExcludeRestricted(!excludeRestricted)}
            className={`h-7 rounded-full px-2.5 text-[12px] font-medium ${
              excludeRestricted
                ? 'bg-grey-900 text-white'
                : 'bg-white text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100'
            }`}
          >
            제한 공간 제외
          </button>
          {selectedBuildingMeta && (
            <button
              type="button"
              onClick={onClearBuilding}
              className="inline-flex h-7 items-center gap-1 rounded-full bg-brand-soft px-2.5 text-[12px] font-semibold text-brand"
            >
              {selectedBuildingMeta.name}만 보기
              <X className="h-3 w-3" strokeWidth={2} />
            </button>
          )}
        </div>
      </div>

      {/* Results */}
      {fullRooms.length === 0 && partialRooms.length === 0 ? (
        <div className="px-5 py-16 text-center">
          <p className="text-[15.5px] font-semibold text-grey-900">
            이 시간대에 바로 쓸 수 있는 강의실이 없어요
          </p>
          <p className="mt-1 text-[13.5px] text-grey-500">
            실습실/제한 공간 필터를 끄거나 다른 건물을 선택해 보세요.
          </p>
        </div>
      ) : (
        <>
          {fullRooms.length > 0 && (
            <section className="pt-3">
              <div className="flex items-baseline justify-between px-5 pb-1.5">
                <h3 className="text-[14px] font-bold text-grey-900">공강 내내 비어 있는 강의실</h3>
                <span className="text-[12.5px] font-semibold text-sage">{fullRooms.length}곳</span>
              </div>
              <TimelineAxis timeline={timeline} />
              <div>
                {fullRooms.map((item) => (
                  <GapRoomCard
                    key={item.room.id}
                    item={item}
                    windowStartMin={windowStartMin}
                    timeline={timeline}
                    onSelect={onSelectRoom}
                  />
                ))}
              </div>
            </section>
          )}

          {partialRooms.length > 0 && (
            <section
              className={fullRooms.length > 0 ? 'mt-3 border-t-8 border-grey-100 pt-3' : 'pt-3'}
            >
              <div className="px-5 pb-1.5">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-[14px] font-bold text-grey-900">
                    1시간 이상 머물 수 있는 강의실
                  </h3>
                  <span className="text-[12.5px] font-semibold text-ochre">
                    {partialRooms.length}곳
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-grey-500">
                  공강 후반에 다음 수업이 있지만 1시간 이상 연속으로 비어 있어요
                </p>
              </div>
              <TimelineAxis timeline={timeline} />
              <div>
                {partialRooms.map((item) => (
                  <GapRoomCard
                    key={item.room.id}
                    item={item}
                    windowStartMin={windowStartMin}
                    timeline={timeline}
                    onSelect={onSelectRoom}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
