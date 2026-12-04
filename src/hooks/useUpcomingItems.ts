import { useMemo } from 'react';
import type {
  BuildingClosure,
  CommunitySchedule,
  ExamPeriod,
  LiveReport,
  NoticeEvent,
} from '../types/timetable';
import {
  isActiveLiveReport,
  isUpcomingBuildingClosure,
  isUpcomingCommunitySchedule,
  isUpcomingExamPeriod,
  isUpcomingNoticeEvent,
} from '../lib/availability';

interface UpcomingItemsParams {
  noticeEvents: NoticeEvent[];
  buildingClosures: BuildingClosure[];
  examPeriods: ExamPeriod[];
  communitySchedules: CommunitySchedule[];
  liveReports: LiveReport[];
  nowDate: Date;
}

/** '공지·제보' 창에 보여 줄, 아직 끝나지 않은 공지·출입 통제·시험기간·일정·제보 */
export function useUpcomingItems({
  noticeEvents,
  buildingClosures,
  examPeriods,
  communitySchedules,
  liveReports,
  nowDate,
}: UpcomingItemsParams) {
  const upcomingNoticeEvents = useMemo(
    () => noticeEvents.filter((ev) => isUpcomingNoticeEvent(ev, nowDate)),
    [noticeEvents, nowDate],
  );
  const upcomingBuildingClosures = useMemo(
    () => buildingClosures.filter((cl) => isUpcomingBuildingClosure(cl, nowDate)),
    [buildingClosures, nowDate],
  );
  const upcomingExamPeriods = useMemo(
    () => examPeriods.filter((ep) => isUpcomingExamPeriod(ep, nowDate)),
    [examPeriods, nowDate],
  );
  const upcomingCommunitySchedules = useMemo(
    () => communitySchedules.filter((sch) => isUpcomingCommunitySchedule(sch, nowDate)),
    [communitySchedules, nowDate],
  );
  const activeLiveReports = useMemo(
    () => liveReports.filter((rep) => isActiveLiveReport(rep, nowDate)),
    [liveReports, nowDate],
  );

  return {
    upcomingNoticeEvents,
    upcomingBuildingClosures,
    upcomingExamPeriods,
    upcomingCommunitySchedules,
    activeLiveReports,
  };
}
