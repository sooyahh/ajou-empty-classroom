import type { RoomAvailability, RoomPolicySummary } from '../types/timetable';

export interface RoomListSortItem {
  room: { isSpecialRoom: boolean };
  availability: Pick<
    RoomAvailability,
    'status' | 'isFreeRestOfDay' | 'freeMinutes' | 'currentEndsInMinutes'
  >;
  policySummary: Pick<RoomPolicySummary, 'hasRestricted' | 'hasCaution'>;
}

function statusRank(status: RoomAvailability['status']): number {
  if (status === 'EMPTY') return 0;
  if (status === 'SOON_OCCUPIED') return 1;
  if (status === 'OCCUPIED') return 2;
  return 3;
}

function policyRank(policy: Pick<RoomPolicySummary, 'hasRestricted' | 'hasCaution'>): number {
  if (policy.hasRestricted) return 2;
  if (policy.hasCaution) return 1;
  return 0;
}

/** 빈 강의실 목록 정렬: 실습실은 상태보다도 뒤로(평시 잠김). */
export function compareRoomsForList(a: RoomListSortItem, b: RoomListSortItem): number {
  // 실습실·특수공간은 평시 잠긴 경우가 많아 가장 후순위
  if (a.room.isSpecialRoom !== b.room.isSpecialRoom) {
    return a.room.isSpecialRoom ? 1 : -1;
  }

  const ra = statusRank(a.availability.status);
  const rb = statusRank(b.availability.status);
  if (ra !== rb) return ra - rb;

  const pa = policyRank(a.policySummary);
  const pb = policyRank(b.policySummary);
  if (pa !== pb) return pa - pb;

  if (ra === 0) {
    if (a.availability.isFreeRestOfDay !== b.availability.isFreeRestOfDay) {
      return a.availability.isFreeRestOfDay ? -1 : 1;
    }
    return b.availability.freeMinutes - a.availability.freeMinutes;
  }
  if (ra === 2) {
    return (
      (a.availability.currentEndsInMinutes ?? 9999) -
      (b.availability.currentEndsInMinutes ?? 9999)
    );
  }
  return b.availability.freeMinutes - a.availability.freeMinutes;
}
