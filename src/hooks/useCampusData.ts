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
import {
  fetchCommunityState,
  getInitialStorageMode,
  readCachedCommunityState,
  type CommunityStorageMode,
} from '../lib/communityStore';
import { getValidAjouSession, type AjouAuthSession } from '../lib/ajouAuth';

/** 정규 시간표·공지 일정·로그인 세션·커뮤니티 제보를 처음 한 번 불러오고 새로 고칩니다. */
export function useCampusData() {
  const [initialCache] = useState(() => readCachedCommunityState());
  const [dataset, setDataset] = useState<TimetableDataset | null>(null);
  const [noticeEvents, setNoticeEvents] = useState<NoticeEvent[]>([]);
  const [examPeriods, setExamPeriods] = useState<ExamPeriod[]>([]);
  const [buildingClosures, setBuildingClosures] = useState<BuildingClosure[]>([]);
  const [liveReports, setLiveReports] = useState<LiveReport[]>(initialCache.reports);
  const [communitySchedules, setCommunitySchedules] = useState<CommunitySchedule[]>(
    initialCache.schedules,
  );
  const [storageMode, setStorageMode] = useState<CommunityStorageMode>(() =>
    getInitialStorageMode(),
  );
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

  // Load static timetable JSON & notice events JSON immediately; sync auth & community in background
  useEffect(() => {
    let active = true;
    const base = import.meta.env.BASE_URL;
    const prefetch = base === '/' ? window.__AJOU_PREFETCH__ : undefined;

    const timetablePromise = (
      prefetch?.timetable
        ? (prefetch.timetable as Promise<TimetableDataset>)
        : fetch(`${base}data/ajou-timetable.json`).then((res) => {
            if (!res.ok)
              throw new Error(`시간표 데이터를 불러오지 못했습니다 (HTTP ${res.status})`);
            return res.json() as Promise<TimetableDataset>;
          })
    ).catch((err: unknown) => {
      if (err instanceof Error) throw err;
      throw new Error('시간표 데이터를 불러오지 못했습니다.');
    });

    const eventsPromise = (
      prefetch?.events
        ? (prefetch.events as Promise<NoticeEventsDataset | null>)
        : fetch(`${base}data/ajou-events.json`).then((res) =>
            res.ok ? (res.json() as Promise<NoticeEventsDataset>) : null,
          )
    ).catch(() => null);

    // 흐름 A: 정규 시간표·공지 도착 즉시 지도와 빈 강의실 목록 표시
    Promise.all([timetablePromise, eventsPromise])
      .then(([ttData, evData]) => {
        if (!active) return;
        setDataset(ttData);
        setNoticeEvents(evData?.events ?? []);
        setExamPeriods(evData?.examPeriods ?? []);
        setBuildingClosures(evData?.buildingClosures ?? []);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.');
          setLoading(false);
        }
      });

    // 흐름 B: 로그인 세션 확인 및 외부 제보·동아리 일정 백그라운드 동기화
    getValidAjouSession()
      .then((session) => {
        if (!active) return null;
        setAjouSession(session);
        return fetchCommunityState(session?.userId ?? null);
      })
      .then((commState) => {
        if (!active || !commState) return;
        setLiveReports(commState.reports);
        setCommunitySchedules(commState.schedules);
        setStorageMode(commState.mode);
      })
      .catch(() => {
        // 외부 서버 일시 오류로 지도 진입을 막지 않음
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
