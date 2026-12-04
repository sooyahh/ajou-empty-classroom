import type { Classroom, RoomAvailability, RoomPolicySummary } from '../types/timetable';
import type { MinFreeFilter } from '../components/FilterPanel';

/** 조회 시각 기준으로 빈 정도·출입 정책까지 계산된 강의실 한 칸 */
export interface EvaluatedRoom {
  room: Classroom;
  availability: RoomAvailability;
  policySummary: RoomPolicySummary;
}

/** '지금 빈 곳', '1시간 이상' 같은 빈 시간 필터에 맞는지 */
export function matchesMinFreeFilter(
  availability: RoomAvailability,
  minFree: MinFreeFilter,
): boolean {
  if (minFree === 'all') return true;
  if (minFree === 'now') {
    return availability.status !== 'OCCUPIED' && availability.status !== 'LOCKED';
  }
  if (availability.status !== 'EMPTY') return false;
  if (minFree === 'rest') return availability.isFreeRestOfDay;
  return availability.freeMinutes >= Number(minFree);
}

/** '실습실 제외', '제한 공간 제외' 필터로 빠지는 강의실인지 */
export function isExcludedRoom(
  item: Pick<EvaluatedRoom, 'room' | 'policySummary'>,
  excludeSpecial: boolean,
  excludeRestricted: boolean,
): boolean {
  if (excludeSpecial && item.room.isSpecialRoom) return true;
  if (excludeRestricted && item.policySummary.hasRestricted) return true;
  return false;
}

/** 한 건물에서 제외 필터를 통과한 강의실들 */
export function roomsInBuilding(
  items: readonly EvaluatedRoom[],
  buildingCode: string,
  excludeSpecial: boolean,
  excludeRestricted: boolean,
): Classroom[] {
  return items
    .filter(
      (item) =>
        item.room.buildingCode === buildingCode &&
        !isExcludedRoom(item, excludeSpecial, excludeRestricted),
    )
    .map((item) => item.room);
}
