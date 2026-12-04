import { useCallback, useMemo } from 'react';
import type { BuildingInfo, Classroom, DayKey } from '../types/timetable';
import type { RankedGapRoom } from '../lib/myTimetable';
import { computeTimelineRange, matchesRoomSearch } from '../lib/availability';
import { compareRoomsForList } from '../lib/roomListSort';
import { getBuildingBadgePolicy, type PolicyEvalContext } from '../lib/roomPolicy';
import {
  isExcludedRoom,
  matchesMinFreeFilter,
  roomsInBuilding,
  type EvaluatedRoom,
} from '../lib/roomFilters';
import { collectFloors } from '../components/FloorChips';
import type { MinFreeFilter } from '../components/FilterPanel';
import type { ListTimeline } from '../components/RoomTimeline';

const GROUP_PREVIEW_COUNT = 5;

interface RoomListViewParams {
  evaluatedRooms: EvaluatedRoom[];
  buildings: BuildingInfo[] | null;
  favoriteIdSet: Set<string>;
  searchQuery: string;
  selectedBuilding: string;
  selectedFloor: number | 'all';
  groupFloors: Record<string, number | 'all'>;
  minFree: MinFreeFilter;
  excludeSpecial: boolean;
  excludeRestricted: boolean;
  activeDay: DayKey;
  activeMin: number;
  policyEvalCtx: PolicyEvalContext;
  /** 공강 추천 중이면 '빈 강의실' 기준을 공강 내내 빈 곳으로 바꿉니다. */
  gapFullRooms: readonly RankedGapRoom[] | null;
}

/** 지도 건물별 빈 강의실 수, 필터를 거친 강의실 목록, 건물별 묶음 카드를 계산합니다. */
export function useRoomListView({
  evaluatedRooms,
  buildings,
  favoriteIdSet,
  searchQuery,
  selectedBuilding,
  selectedFloor,
  groupFloors,
  minFree,
  excludeSpecial,
  excludeRestricted,
  activeDay,
  activeMin,
  policyEvalCtx,
  gapFullRooms,
}: RoomListViewParams) {
  // Building stats dynamically reflect active duration & special/restricted-room filters on the 3D map
  const buildingStats = useMemo(() => {
    const stats: Record<string, { empty: number; total: number }> = {};
    const gapFullIds = gapFullRooms ? new Set(gapFullRooms.map((item) => item.room.id)) : null;
    for (const item of evaluatedRooms) {
      const code = item.room.buildingCode;
      if (!stats[code]) stats[code] = { empty: 0, total: 0 };
      if (isExcludedRoom(item, excludeSpecial, excludeRestricted)) continue;
      stats[code].total += 1;
      const isEmpty = gapFullIds
        ? gapFullIds.has(item.room.id)
        : item.availability.status === 'EMPTY' && matchesMinFreeFilter(item.availability, minFree);
      if (isEmpty) {
        stats[code].empty += 1;
      }
    }
    return stats;
  }, [evaluatedRooms, minFree, excludeSpecial, excludeRestricted, gapFullRooms]);

  const availableFloors = useMemo(() => {
    if (selectedBuilding === 'all') return [];
    return collectFloors(
      roomsInBuilding(evaluatedRooms, selectedBuilding, excludeSpecial, excludeRestricted),
    );
  }, [evaluatedRooms, selectedBuilding, excludeSpecial, excludeRestricted]);

  const favoriteItems = useMemo(
    () => evaluatedRooms.filter((item) => favoriteIdSet.has(item.room.id)),
    [evaluatedRooms, favoriteIdSet],
  );

  const makeListTimeline = useCallback(
    (rooms: readonly Classroom[]): ListTimeline => ({
      range: computeTimelineRange(rooms, activeDay, activeMin),
      day: activeDay,
      queryMin: activeMin,
    }),
    [activeDay, activeMin],
  );

  const favoritesTimeline = useMemo(
    () => makeListTimeline(favoriteItems.map((i) => i.room)),
    [favoriteItems, makeListTimeline],
  );

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim();
    const list = evaluatedRooms.filter((item) => {
      const { room, availability } = item;
      if (q && !matchesRoomSearch(room, q)) return false;
      if (selectedBuilding !== 'all' && room.buildingCode !== selectedBuilding) return false;
      if (selectedFloor !== 'all' && room.floor !== selectedFloor) return false;
      if (isExcludedRoom(item, excludeSpecial, excludeRestricted)) return false;
      return matchesMinFreeFilter(availability, minFree);
    });

    return [...list].sort(compareRoomsForList);
  }, [
    evaluatedRooms,
    searchQuery,
    selectedBuilding,
    selectedFloor,
    excludeSpecial,
    excludeRestricted,
    minFree,
  ]);

  const hasSearchQuery = searchQuery.trim() !== '';
  const isFocusedView = selectedBuilding !== 'all' || hasSearchQuery;

  const filteredRoomsTimeline = useMemo(() => {
    if (selectedBuilding === 'all' || hasSearchQuery) return null;
    return makeListTimeline(filteredRooms.map((i) => i.room));
  }, [selectedBuilding, hasSearchQuery, filteredRooms, makeListTimeline]);

  const roomGroups = useMemo(() => {
    if (!buildings) return [];
    const byCode = new Map<string, EvaluatedRoom[]>();
    for (const item of filteredRooms) {
      const list = byCode.get(item.room.buildingCode) ?? [];
      list.push(item);
      byCode.set(item.room.buildingCode, list);
    }
    const groups = buildings
      .filter((b) => byCode.has(b.code))
      .map((b) => {
        const allItems = byCode.get(b.code)!;
        const floors = collectFloors(allItems.map((i) => i.room));
        const floor = groupFloors[b.code] ?? 'all';
        const items = floor === 'all' ? allItems : allItems.filter((i) => i.room.floor === floor);
        const available = items.filter(
          (i) => i.availability.status === 'EMPTY' || i.availability.status === 'SOON_OCCUPIED',
        );
        // 층을 고르면 그 층의 강의실을 모두, 아니면 빈 곳 위주로 미리보기만
        const visible =
          isFocusedView || floor !== 'all' ? items : available.slice(0, GROUP_PREVIEW_COUNT);

        return {
          building: b,
          floors,
          floor,
          visible,
          timeline: makeListTimeline(visible.map((i) => i.room)),
          hiddenCount: isFocusedView || floor !== 'all' ? 0 : items.length - visible.length,
          stats: buildingStats[b.code] ?? { empty: 0, total: b.roomCount },
          buildingBadge: getBuildingBadgePolicy(b.code, policyEvalCtx),
        };
      })
      .filter((g) => g.visible.length > 0 || g.floor !== 'all');
    if (!isFocusedView) groups.sort((a, b) => b.stats.empty - a.stats.empty);
    return groups;
  }, [
    buildings,
    filteredRooms,
    isFocusedView,
    buildingStats,
    makeListTimeline,
    groupFloors,
    policyEvalCtx,
  ]);

  return {
    buildingStats,
    availableFloors,
    favoriteItems,
    favoritesTimeline,
    filteredRooms,
    hasSearchQuery,
    filteredRoomsTimeline,
    roomGroups,
  };
}

export type RoomGroup = ReturnType<typeof useRoomListView>['roomGroups'][number];
