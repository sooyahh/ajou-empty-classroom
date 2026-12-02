import type {
  Classroom,
  RoomAvailability,
  RoomPolicySummary,
  SessionSource,
} from '../types/timetable';
import { formatDurationKo, formatMinutes } from '../lib/availability';
import { TimelineBar, type ListTimeline } from './RoomTimeline';

interface RoomRowProps {
  room: Classroom;
  availability: RoomAvailability;
  policySummary?: RoomPolicySummary;
  showBuildingName?: boolean;
  /** 건물 헤더에 이미 건물 단위 배지를 표시한 경우 호실 옆 중복 배지를 숨깁니다. */
  hideBuildingBadges?: boolean;
  /** 목록 공통 축. 주어지면 줄 아래에 오늘 시간표 막대를 그립니다. */
  timeline?: ListTimeline;
  onSelect: (room: Classroom) => void;
}

function sourceLabel(source?: SessionSource): string | null {
  if (source === 'NOTICE') return '공지 행사';
  if (source === 'CLUB') return '동아리';
  if (source === 'MAKEUP') return '보강';
  if (source === 'SEMINAR') return '세미나';
  if (source === 'LIVE_REPORT') return '사용 중 제보';
  return null;
}

export function RoomRow({
  room,
  availability,
  policySummary,
  showBuildingName = false,
  hideBuildingBadges = false,
  timeline,
  onSelect,
}: RoomRowProps) {
  const { status, currentSession, activeLockReport, emptyUntilMin, freeMinutes, isFreeRestOfDay } =
    availability;

  let statusText = '';
  let statusColor = 'text-grey-700';
  let detailText = '';
  let rightText = '';
  let rightColor = 'text-grey-900';

  if (status === 'LOCKED') {
    statusText = '문 잠김';
    statusColor = 'text-grey-700';
    detailText = `제보 ${activeLockReport?.upvotes ?? 1}명`;
  } else if (status === 'OCCUPIED' && currentSession) {
    statusText = sourceLabel(currentSession.source) ?? '수업 중';
    statusColor = 'text-grey-700';
    detailText = `${formatMinutes(currentSession.endMin)} 종료`;
    if (availability.currentEndsInMinutes !== null) {
      rightText = `${availability.currentEndsInMinutes}분 뒤`;
      rightColor = 'text-grey-500 font-medium';
    }
  } else if (status === 'SOON_OCCUPIED' && emptyUntilMin !== null) {
    statusText = '곧 수업';
    statusColor = 'text-ochre';
    detailText = `${formatMinutes(emptyUntilMin)} 시작`;
    rightText = `${freeMinutes}분`;
    rightColor = 'text-ochre';
  } else if (status === 'EMPTY' && isFreeRestOfDay) {
    statusText = '비어 있음';
    statusColor = 'text-sage';
    detailText = '오늘 남은 수업 없음';
    rightText = '오늘 계속';
    rightColor = 'text-sage text-[14px]';
  } else if (status === 'EMPTY' && emptyUntilMin !== null) {
    statusText = '비어 있음';
    statusColor = 'text-sage';
    detailText = `${formatMinutes(emptyUntilMin)}까지`;
    rightText = formatDurationKo(freeMinutes);
    rightColor = 'text-grey-900';
  }

  const roomLabel = showBuildingName
    ? room.displayName.replace(/호{2,}$/, '호')
    : /\d/.test(room.roomNumber) && !room.roomNumber.endsWith('호')
      ? `${room.roomNumber}호`
      : room.roomNumber;

  const visibleBadgePolicies = policySummary
    ? policySummary.activePolicies.filter((p) => {
        if (p.level === 'INFO') return false;
        if (!p.shortBadge || p.shortBadge.trim().length === 0) return false;
        if (!hideBuildingBadges) return true;
        // 건물 전체 단위 정책(roomIds, floors 미지정)은 건물 이름 옆에 표시하므로 생략
        const isRoomOrFloorSpecific =
          (p.scope.roomIds && p.scope.roomIds.length > 0) ||
          (p.scope.floors && p.scope.floors.length > 0);
        return Boolean(isRoomOrFloorSpecific);
      })
    : [];
  const badgeText = visibleBadgePolicies[0]?.shortBadge?.trim() ?? null;
  const extraBadgeCount = Math.max(0, visibleBadgePolicies.length - 1);
  const badgeIsRestricted = visibleBadgePolicies[0]?.level === 'RESTRICTED';

  return (
    <button
      type="button"
      onClick={() => onSelect(room)}
      className="tactile-press block w-full px-5 py-3.5 text-left transition-colors hover:bg-grey-50 active:bg-grey-100"
    >
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="tabular-nums truncate text-[16px] font-semibold text-grey-900">
            {roomLabel}
            {room.isSpecialRoom && (
              <span className="ml-1.5 text-[13px] font-normal text-grey-500">실습실</span>
            )}
            {badgeText && (
              <span
                className={`ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 align-middle text-[11px] font-semibold ${
                  badgeIsRestricted
                    ? 'bg-vermilion-soft text-vermilion'
                    : 'bg-ochre-soft text-ochre'
                }`}
              >
                {badgeText}
                {extraBadgeCount > 0 ? ` +${extraBadgeCount}` : ''}
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-[14px] text-grey-600">
            <span className={`font-semibold ${statusColor}`}>{statusText}</span>
            {detailText && <span> · {detailText}</span>}
          </div>
        </div>

        {rightText && (
          <div
            className={`tabular-nums shrink-0 text-right text-[15px] font-semibold ${rightColor}`}
          >
            {rightText}
          </div>
        )}
      </div>

      {timeline && (
        <TimelineBar
          sessions={room.schedules[timeline.day] ?? []}
          timeline={timeline}
          soonStartMin={status === 'SOON_OCCUPIED' ? emptyUntilMin : null}
        />
      )}
    </button>
  );
}
