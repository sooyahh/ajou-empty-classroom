import { useCallback, useMemo } from 'react';
import type {
  BuildingClosure,
  CommunitySchedule,
  DayKey,
  ExamPeriod,
  LiveReport,
  NoticeEvent,
  TimetableDataset,
} from '../types/timetable';
import {
  evaluateRoomAvailability,
  findActiveExamPeriod,
  mergeRoomsWithExternalEvents,
} from '../lib/availability';
import {
  evaluateRoomPolicies,
  getCampusWideInfoPolicies,
  type PolicyEvalContext,
} from '../lib/roomPolicy';
import type { EvaluatedRoom } from '../lib/roomFilters';

interface CampusViewParams {
  dataset: TimetableDataset | null;
  noticeEvents: NoticeEvent[];
  examPeriods: ExamPeriod[];
  buildingClosures: BuildingClosure[];
  communitySchedules: CommunitySchedule[];
  liveReports: LiveReport[];
  activeDateYmd: string;
  activeDay: DayKey;
  activeMin: number;
}

/**
 * 정규 시간표에 공지·커뮤니티 일정·현장 제보·출입 통제를 합치고,
 * 조회 시각 기준으로 강의실마다 빈 정도와 출입 정책을 계산합니다.
 */
export function useCampusView({
  dataset,
  noticeEvents,
  examPeriods,
  buildingClosures,
  communitySchedules,
  liveReports,
  activeDateYmd,
  activeDay,
  activeMin,
}: CampusViewParams) {
  const activeExamPeriod = useMemo(
    () => findActiveExamPeriod(activeDateYmd, examPeriods),
    [activeDateYmd, examPeriods],
  );

  // Merge regular timetable + notice events + community schedules + live reports
  const mergedCampus = useMemo(() => {
    if (!dataset) return null;
    return mergeRoomsWithExternalEvents(
      dataset.rooms,
      dataset.buildings,
      activeDateYmd,
      activeDay,
      noticeEvents,
      communitySchedules,
      liveReports,
      Date.now(),
      buildingClosures,
    );
  }, [
    dataset,
    activeDateYmd,
    activeDay,
    noticeEvents,
    communitySchedules,
    liveReports,
    buildingClosures,
  ]);

  const roomNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of mergedCampus?.rooms ?? []) {
      map[r.id] = r.displayName;
    }
    return map;
  }, [mergedCampus]);

  const policyEvalCtx = useMemo<PolicyEvalContext>(
    () => ({
      dateYmd: activeDateYmd,
      day: activeDay,
      queryMin: activeMin,
      activeExamPeriod,
    }),
    [activeDateYmd, activeDay, activeMin, activeExamPeriod],
  );

  // 내 시간표 공강 칸에 보여 줄 '그 시간 빈 강의실 수' (정규 수업·공지·일정 반영된 강의실 기준)
  const getGapRoomStats = useCallback(
    (day: DayKey, startMin: number, endMin: number) => {
      if (!mergedCampus) return null;
      let free = 0;
      for (const room of mergedCampus.rooms) {
        const busy = (room.schedules[day] ?? []).some(
          (s) => s.startMin < endMin && startMin < s.endMin,
        );
        if (!busy) free += 1;
      }
      return { free, total: mergedCampus.rooms.length };
    },
    [mergedCampus],
  );

  const evaluatedRooms = useMemo<EvaluatedRoom[]>(() => {
    if (!mergedCampus) return [];
    return mergedCampus.rooms.map((room) => {
      const reps = mergedCampus.reportsByRoomOnDate[room.id] ?? [];
      return {
        room,
        availability: evaluateRoomAvailability(room, activeDay, activeMin, undefined, reps),
        policySummary: evaluateRoomPolicies(room, policyEvalCtx),
      };
    });
  }, [mergedCampus, activeDay, activeMin, policyEvalCtx]);

  const campusInfoPolicies = useMemo(
    () => getCampusWideInfoPolicies(policyEvalCtx),
    [policyEvalCtx],
  );

  return {
    activeExamPeriod,
    mergedCampus,
    roomNameMap,
    policyEvalCtx,
    getGapRoomStats,
    evaluatedRooms,
    campusInfoPolicies,
  };
}
