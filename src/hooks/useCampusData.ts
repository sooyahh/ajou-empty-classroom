import { useCallback, useEffect, useState } from 'react';
import type {
  BuildingClosure,
  CommunitySchedule,
  ExamPeriod,
  LiveReport,
  NoticeEvent,
  NoticeEventsDataset,
  TimetableDataset,
} from '../types/timetable';
import { fetchCommunityState, type CommunityStorageMode } from '../lib/communityStore';
import { getValidAjouSession, type AjouAuthSession } from '../lib/ajouAuth';

/** 정규 시간표·공지 일정·로그인 세션·커뮤니티 제보를 처음 한 번 불러오고 새로 고칩니다. */
export function useCampusData() {
  const [dataset, setDataset] = useState<TimetableDataset | null>(null);
  const [noticeEvents, setNoticeEvents] = useState<NoticeEvent[]>([]);
  const [examPeriods, setExamPeriods] = useState<ExamPeriod[]>([]);
  const [buildingClosures, setBuildingClosures] = useState<BuildingClosure[]>([]);
  const [liveReports, setLiveReports] = useState<LiveReport[]>([]);
  const [communitySchedules, setCommunitySchedules] = useState<CommunitySchedule[]>([]);
  const [storageMode, setStorageMode] = useState<CommunityStorageMode>('local-api');
  const [ajouSession, setAjouSession] = useState<AjouAuthSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshCommunity = useCallback(
    async (userIdOverride?: string | null) => {
      const targetUserId =
        userIdOverride !== undefined ? userIdOverride : (ajouSession?.userId ?? null);
      const state = await fetchCommunityState(targetUserId);
      setLiveReports(state.reports);
      setCommunitySchedules(state.schedules);
      setStorageMode(state.mode);
    },
    [ajouSession?.userId],
  );

  // Load static timetable JSON, notice events JSON, auth session, and community state
  useEffect(() => {
    let active = true;
    const base = import.meta.env.BASE_URL;

    getValidAjouSession()
      .then((session) => {
        if (!active) return null;
        setAjouSession(session);
        return session;
      })
      .then((session) =>
        Promise.all([
          fetch(`${base}data/ajou-timetable.json`).then((res) => {
            if (!res.ok)
              throw new Error(`시간표 데이터를 불러오지 못했습니다 (HTTP ${res.status})`);
            return res.json() as Promise<TimetableDataset>;
          }),
          fetch(`${base}data/ajou-events.json`)
            .then((res) => (res.ok ? (res.json() as Promise<NoticeEventsDataset>) : null))
            .catch(() => null),
          fetchCommunityState(session?.userId ?? null),
        ]),
      )
      .then((results) => {
        if (!active || !results) return;
        const [ttData, evData, commState] = results;
        setDataset(ttData);
        setNoticeEvents(evData?.events ?? []);
        setExamPeriods(evData?.examPeriods ?? []);
        setBuildingClosures(evData?.buildingClosures ?? []);
        setLiveReports(commState.reports);
        setCommunitySchedules(commState.schedules);
        setStorageMode(commState.mode);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return {
    dataset,
    noticeEvents,
    examPeriods,
    buildingClosures,
    liveReports,
    communitySchedules,
    storageMode,
    ajouSession,
    setAjouSession,
    loading,
    error,
    refreshCommunity,
  };
}
