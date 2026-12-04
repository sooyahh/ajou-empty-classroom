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
  if (source === 'CLOSURE') return '출입 통제';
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

  let statusDot = 'bg-grey-300';
  let detailText = '';
  let rightText = '';
  let rightColor = 'text-grey-600';

  if (status === 'LOCKED') {
    statusDot = 'bg-grey-300';
    detailText = `문 잠김 제보 ${activeLockReport?.upvotes ?? 1}명`;
  } else if (status === 'OCCUPIED' && currentSession) {
    statusDot = 'bg-grey-300';
    const label = sourceLabel(currentSession.source);
    detailText = label
      ? `${label} · ${formatMinutes(currentSession.endMin)} 종료`
      : `${currentSession.title} 수업 중`;
    if (availability.currentEndsInMinutes !== null) {
      rightText = `${availability.currentEndsInMinutes}분 뒤 종료`;
      rightColor = 'text-grey-500 font-semibold';
    }
  } else if (status === 'SOON_OCCUPIED' && emptyUntilMin !== null) {
    statusDot = 'bg-ochre-dot';
    detailText = `${formatMinutes(emptyUntilMin)} 수업 시작`;
    rightText = `${freeMinutes}분`;
    rightColor = 'text-ochre font-extrabold';
  } else if (status === 'EMPTY' && isFreeRestOfDay) {
    statusDot = 'bg-sage';
    detailText = '오늘 남은 수업 없음';
    rightText = '오늘 계속';
    rightColor = 'text-sage font-extrabold';
  } else if (status === 'EMPTY' && emptyUntilMin !== null) {
    statusDot = 'bg-sage';
    detailText = `${formatMinutes(emptyUntilMin)}까지 사용 가능`;
    rightText = formatDurationKo(freeMinutes);
    rightColor = 'text-sage font-extrabold';
  }

  const isDimmed = status === 'OCCUPIED' || status === 'LOCKED';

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
      className={`tactile-press block w-full rounded-[12px] px-1.5 py-3 text-left transition-colors hover:bg-white/50 active:bg-white/75 ${
        isDimmed ? 'opacity-60' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${statusDot}`} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="tabular-nums truncate text-[15px] font-bold text-grey-900">
              {roomLabel}
              {room.isSpecialRoom && (
                <span className="ml-1.5 text-[12.5px] font-normal text-grey-500">실습실</span>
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
            <div className="mt-0.5 truncate text-[12.5px] text-grey-600">{detailText}</div>
          </div>
        </div>

        {rightText && (
          <div className={`tabular-nums shrink-0 text-right text-[14.5px] ${rightColor}`}>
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
