import { useMemo } from 'react';
import type { DayKey, LiveReport, MyFreeGap, MyTimetableState } from '../types/timetable';
import { computeDayFreeGaps, rankRoomsForGap } from '../lib/myTimetable';
import { computeTimelineRange, formatDateYmd, getMinutesFromDate } from '../lib/availability';
import type { EvaluatedRoom } from '../lib/roomFilters';

interface GapRecommendationParams {
  myTimetable: MyTimetableState;
  activeGap: MyFreeGap | null;
  gapUseNowStart: boolean;
  activeDateYmd: string;
  activeDay: DayKey;
  activeMin: number;
  nowDate: Date;
  evaluatedRooms: EvaluatedRoom[];
  reportsByRoomOnDate: Record<string, LiveReport[]> | null;
  excludeSpecial: boolean;
  excludeRestricted: boolean;
  selectedBuilding: string;
}

/** 내 시간표의 공강과, 고른 공강 동안 쓸 수 있는 강의실 추천 순위 */
export function useGapRecommendation({
  myTimetable,
  activeGap,
  gapUseNowStart,
  activeDateYmd,
  activeDay,
  activeMin,
  nowDate,
  evaluatedRooms,
  reportsByRoomOnDate,
  excludeSpecial,
  excludeRestricted,
  selectedBuilding,
}: GapRecommendationParams) {
  const activeDayGaps = useMemo(
    () => computeDayFreeGaps(myTimetable, activeDay),
    [myTimetable, activeDay],
  );

  const canToggleGapNowStart = useMemo(() => {
    if (!activeGap) return false;
    const todayYmd = formatDateYmd(nowDate);
    const nowMin = getMinutesFromDate(nowDate);
    return (
      activeDateYmd === todayYmd && activeGap.startMin < nowMin && nowMin < activeGap.endMin - 15
    );
  }, [activeGap, activeDateYmd, nowDate]);

  const gapWindowStartMin = useMemo(() => {
    if (!activeGap) return activeMin;
    if (canToggleGapNowStart && gapUseNowStart) {
      return getMinutesFromDate(nowDate);
    }
    return activeGap.startMin;
  }, [activeGap, activeMin, canToggleGapNowStart, gapUseNowStart, nowDate]);

  const gapRanked = useMemo(() => {
    if (!activeGap || !reportsByRoomOnDate) return null;
    return rankRoomsForGap({
      rooms: evaluatedRooms.map(({ room, policySummary }) => ({ room, policySummary })),
      gap: activeGap,
      windowStartMin: gapWindowStartMin,
      reportsByRoomOnDate,
      excludeSpecial,
      excludeRestricted,
      selectedBuilding,
    });
  }, [
    activeGap,
    reportsByRoomOnDate,
    evaluatedRooms,
    gapWindowStartMin,
    excludeSpecial,
    excludeRestricted,
    selectedBuilding,
  ]);

  const gapTimeline = useMemo(() => {
    if (!activeGap || !gapRanked) return null;
    const rooms = [...gapRanked.full, ...gapRanked.partial].map((i) => i.room);
    return {
      range: computeTimelineRange(rooms, activeGap.day, gapWindowStartMin),
      day: activeGap.day,
      queryMin: gapWindowStartMin,
    };
  }, [activeGap, gapRanked, gapWindowStartMin]);

  return { activeDayGaps, canToggleGapNowStart, gapWindowStartMin, gapRanked, gapTimeline };
}
