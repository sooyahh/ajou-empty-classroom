import { useCallback, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowLeft, ChevronRight, ShieldAlert } from 'lucide-react';
import type { Classroom, DayKey, MyFreeGap, RoomAvailability } from './types/timetable';
import { computeDayFreeGaps, rankRoomsForGap } from './lib/myTimetable';
import {
  evaluateRoomAvailability,
  findActiveExamPeriod,
  formatDateYmd,
  getDateForDayInSameWeek,
  getMinutesFromDate,
  getPendingCommunitySchedulesForRoom,
  isActiveLiveReport,
  isUpcomingCommunitySchedule,
  isUpcomingBuildingClosure,
  isUpcomingExamPeriod,
  isUpcomingNoticeEvent,
  matchesRoomSearch,
  computeTimelineRange,
  mergeRoomsWithExternalEvents,
} from './lib/availability';
import { compareRoomsForList } from './lib/roomListSort';
import {
  evaluateRoomPolicies,
  getBuildingBadgePolicy,
  getBuildingScopePolicies,
  getCampusWideInfoPolicies,
  type PolicyEvalContext,
} from './lib/roomPolicy';
import { useCampusData } from './hooks/useCampusData';
import { useQueryTime } from './hooks/useQueryTime';
import { useFavorites } from './hooks/useFavorites';
import { useMyTimetable } from './hooks/useMyTimetable';
import { useMobileSheet } from './hooks/useMobileSheet';
import { useCommunityActions } from './hooks/useCommunityActions';

import { HeaderTimeBar, TimeSelector } from './components/HeaderTimeBar';
import { BuildingRatioSummary, RatioRing } from './components/RatioRing';
import { FloorChips, collectFloors } from './components/FloorChips';
import { SearchBar } from './components/SearchBar';
import { FavoritesSection } from './components/FavoritesSection';
import { FilterPanel, type MinFreeFilter } from './components/FilterPanel';
import { CampusMapStage } from './components/CampusMapStage';
import { RoomRow } from './components/RoomRow';
import type { ListTimeline } from './components/RoomTimeline';
import { RoomDetailModal } from './components/RoomDetailModal';
import { IrregularEventsDrawer } from './components/IrregularEventsDrawer';
import { ScheduleRegisterModal } from './components/ScheduleRegisterModal';
import { ExamPeriodBanner } from './components/ExamPeriodBanner';
import { MyTimetableStrip } from './components/MyTimetableStrip';
import { MyTimetableModal } from './components/MyTimetableModal';
import { GapRecommendationPanel } from './components/GapRecommendationPanel';

const GROUP_PREVIEW_COUNT = 5;

const DESKTOP_DOCK_CHIPS: readonly (readonly [MinFreeFilter, string])[] = [
  ['now', '지금 빈 곳'],
  ['60', '1시간 이상'],
  ['120', '2시간 이상'],
  ['180', '3시간 이상'],
  ['rest', '오늘 계속'],
];

function matchesMinFreeFilter(availability: RoomAvailability, minFree: MinFreeFilter): boolean {
  if (minFree === 'all') return true;
  if (minFree === 'now') {
    return availability.status !== 'OCCUPIED' && availability.status !== 'LOCKED';
  }
  if (availability.status !== 'EMPTY') return false;
  if (minFree === 'rest') return availability.isFreeRestOfDay;
  return availability.freeMinutes >= Number(minFree);
}

export default function App() {
  const {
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
  } = useCampusData();

  // Date & Time state
  const {
    isLive,
    setIsLive,
    nowDate,
    setCustomDateYmd,
    setCustomMin,
    activeDateYmd,
    activeDay,
    activeMin,
    handleSelectDate,
    handleSelectDay,
    handleChangeMinutes,
    handleShiftMinutes,
    handleResetLive,
  } = useQueryTime();

  // Filters & search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBuilding, setSelectedBuilding] = useState<string>('all');
  const [selectedFloor, setSelectedFloor] = useState<number | 'all'>('all');
  // 전체 캠퍼스 목록에서 건물 그룹마다 따로 고르는 층
  const [groupFloors, setGroupFloors] = useState<Record<string, number | 'all'>>({});
  const [minFree, setMinFree] = useState<MinFreeFilter>('all');
  const [excludeSpecial, setExcludeSpecial] = useState(false);
  const [excludeRestricted, setExcludeRestricted] = useState(false);

  // Favorites, My Timetable & Modals
  const { favoriteIdSet, toggleFavorite } = useFavorites();
  const [showMyTimetableModal, setShowMyTimetableModal] = useState(false);
  const [activeGap, setActiveGap] = useState<MyFreeGap | null>(null);
  const [gapUseNowStart, setGapUseNowStart] = useState(true);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [showEventsDrawer, setShowEventsDrawer] = useState(false);
  const [registerModalRoom, setRegisterModalRoom] = useState<Classroom | null | undefined>(
    undefined,
  );
  const {
    myTimetable,
    handleAddCourse,
    handleRemoveCourse,
    handleAddCustomBlock,
    handleRemoveCustomBlock,
    handleClearMyTimetable,
    handleApplyImportedTimetable,
    handleSyncCatalog,
  } = useMyTimetable(dataset?.semesterCode, setActiveGap);

  const {
    mobileSheetMode,
    setMobileSheetMode,
    mobileSheetModeRef,
    isDraggingSheetHandle,
    isMobileViewport,
    stageHeight,
    mobileStageRef,
    sheetRef,
    listScrollRef,
    handleSheetHandlePointerDown,
    handleSheetHeaderPointerDown,
    handleSheetPointerMove,
    handleSheetPointerEnd,
    handleSheetHandleKeyDown,
  } = useMobileSheet(loading);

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

  const evaluatedRooms = useMemo(() => {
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

  const selectedBuildingPolicies = useMemo(() => {
    if (selectedBuilding === 'all') return [];
    return getBuildingScopePolicies(selectedBuilding, selectedFloor, policyEvalCtx);
  }, [selectedBuilding, selectedFloor, policyEvalCtx]);

  const selectedRoomItem = useMemo(() => {
    if (!selectedRoomId) return null;
    return evaluatedRooms.find((item) => item.room.id === selectedRoomId) ?? null;
  }, [selectedRoomId, evaluatedRooms]);
  const selectedRoom = selectedRoomItem?.room ?? null;

  // Community mutation handlers
  const {
    clientToken,
    handleCreateReport,
    handleUpvoteReport,
    handleDeleteReport,
    handleSubmitSchedule,
    handleDeleteSchedule,
    handleConfirmSchedule,
    handleReportSchedule,
  } = useCommunityActions({
    activeDateYmd,
    activeMin,
    storageMode,
    ajouSession,
    refreshCommunity,
  });

  const handleJumpToEvent = (ymd: string, startMin: number, roomId: string) => {
    setShowEventsDrawer(false);
    setIsLive(false);
    setCustomDateYmd(ymd);
    setCustomMin(startMin);
    setSelectedRoomId(roomId);
  };

  const handleSelectGap = useCallback(
    (gap: MyFreeGap) => {
      const todayYmd = formatDateYmd(nowDate);
      const nowMin = getMinutesFromDate(nowDate);
      const targetYmd = getDateForDayInSameWeek(activeDateYmd, gap.day);
      const isOngoingToday =
        targetYmd === todayYmd && gap.startMin < nowMin && nowMin < gap.endMin - 15;

      setActiveGap(gap);
      setGapUseNowStart(isOngoingToday);
      setIsLive(false);
      setCustomDateYmd(targetYmd);
      setCustomMin(isOngoingToday ? nowMin : gap.startMin);
      setSelectedBuilding('all');
      setSelectedFloor('all');
      setSearchQuery('');
      setExcludeSpecial(true);
      setExcludeRestricted(true);
    },
    [activeDateYmd, nowDate, setCustomDateYmd, setCustomMin, setIsLive],
  );

  const handleToggleGapNowStart = useCallback(
    (useNow: boolean) => {
      if (!activeGap) return;
      setGapUseNowStart(useNow);
      const nextStart = useNow ? getMinutesFromDate(nowDate) : activeGap.startMin;
      setIsLive(false);
      setCustomMin(nextStart);
    },
    [activeGap, nowDate, setCustomMin, setIsLive],
  );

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
    if (!activeGap || !mergedCampus) return null;
    return rankRoomsForGap({
      rooms: evaluatedRooms.map(({ room, policySummary }) => ({ room, policySummary })),
      gap: activeGap,
      windowStartMin: gapWindowStartMin,
      reportsByRoomOnDate: mergedCampus.reportsByRoomOnDate,
      excludeSpecial,
      excludeRestricted,
      selectedBuilding,
    });
  }, [
    activeGap,
    mergedCampus,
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

  // Building stats dynamically reflect active duration & special/restricted-room filters on the 3D map
  const buildingStats = useMemo(() => {
    const stats: Record<string, { empty: number; total: number }> = {};
    const gapFullIds =
      activeGap && gapRanked ? new Set(gapRanked.full.map((item) => item.room.id)) : null;
    for (const item of evaluatedRooms) {
      const code = item.room.buildingCode;
      if (!stats[code]) stats[code] = { empty: 0, total: 0 };
      if (excludeSpecial && item.room.isSpecialRoom) continue;
      if (excludeRestricted && item.policySummary.hasRestricted) continue;
      stats[code].total += 1;
      const isEmpty = gapFullIds
        ? gapFullIds.has(item.room.id)
        : item.availability.status === 'EMPTY' && matchesMinFreeFilter(item.availability, minFree);
      if (isEmpty) {
        stats[code].empty += 1;
      }
    }
    return stats;
  }, [evaluatedRooms, minFree, excludeSpecial, excludeRestricted, activeGap, gapRanked]);

  const availableFloors = useMemo(() => {
    if (selectedBuilding === 'all') return [];
    const map = new Map<number, string>();
    for (const { room: r, policySummary } of evaluatedRooms) {
      if (r.buildingCode === selectedBuilding) {
        if (excludeSpecial && r.isSpecialRoom) continue;
        if (excludeRestricted && policySummary.hasRestricted) continue;
        map.set(r.floor, r.floorLabel);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([floor, label]) => ({ floor, label }));
  }, [evaluatedRooms, selectedBuilding, excludeSpecial, excludeRestricted]);

  const handleSelectBuilding = useCallback(
    (code: string) => {
      setSelectedBuilding(code);
      if (code === 'all') {
        setSelectedFloor('all');
        return;
      }
      if (isMobileViewport && mobileSheetModeRef.current === 'collapsed') {
        setMobileSheetMode('default');
      }
      const floorMap = new Map<number, string>();
      for (const { room: r, policySummary } of evaluatedRooms) {
        if (r.buildingCode === code) {
          if (excludeSpecial && r.isSpecialRoom) continue;
          if (excludeRestricted && policySummary.hasRestricted) continue;
          floorMap.set(r.floor, r.floorLabel);
        }
      }
      const remembered = groupFloors[code];
      if (remembered === 'all' || (typeof remembered === 'number' && floorMap.has(remembered))) {
        setSelectedFloor(remembered);
      } else {
        setSelectedFloor('all');
      }
    },
    [
      evaluatedRooms,
      excludeSpecial,
      excludeRestricted,
      groupFloors,
      isMobileViewport,
      mobileSheetModeRef,
      setMobileSheetMode,
    ],
  );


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
    const list = evaluatedRooms.filter(({ room, availability, policySummary }) => {
      if (q && !matchesRoomSearch(room, q)) return false;
      if (selectedBuilding !== 'all' && room.buildingCode !== selectedBuilding) return false;
      if (selectedFloor !== 'all' && room.floor !== selectedFloor) return false;
      if (excludeSpecial && room.isSpecialRoom) return false;
      if (excludeRestricted && policySummary.hasRestricted) return false;

      if (!matchesMinFreeFilter(availability, minFree)) return false;
      return true;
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
    if (!mergedCampus) return [];
    const byCode = new Map<string, typeof filteredRooms>();
    for (const item of filteredRooms) {
      const list = byCode.get(item.room.buildingCode) ?? [];
      list.push(item);
      byCode.set(item.room.buildingCode, list);
    }
    const groups = mergedCampus.buildings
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
    mergedCampus,
    filteredRooms,
    isFocusedView,
    buildingStats,
    makeListTimeline,
    groupFloors,
    policyEvalCtx,
  ]);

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
  const pendingSchedulesForSelectedRoom = useMemo(
    () =>
      selectedRoomId
        ? getPendingCommunitySchedulesForRoom(
            communitySchedules,
            selectedRoomId,
            activeDateYmd,
            activeDay,
            nowDate,
          )
        : [],
    [communitySchedules, selectedRoomId, activeDateYmd, activeDay, nowDate],
  );

  if (loading) {
    return (
      <div
        role="status"
        className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white text-grey-600"
      >
        <img
          src={`${import.meta.env.BASE_URL}illustrations/loading.webp`}
          alt=""
          width={360}
          height={360}
          className="animate-float h-40 w-40 select-none"
          draggable={false}
        />
        <p className="text-[14px] font-medium">아주대학교 시간표와 공지 일정을 불러오는 중...</p>
      </div>
    );
  }

  if (error || !dataset || !mergedCampus) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-4">
        <div className="max-w-md rounded-[10px] border border-vermilion-border bg-white p-6 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-vermilion" strokeWidth={1.75} />
          <h2 className="mt-3 text-sm font-bold text-grey-900">데이터를 불러올 수 없습니다</h2>
          <p className="mt-1 text-xs text-grey-600">{error}</p>
        </div>
      </div>
    );
  }

  const updatedDateStr = new Date(dataset.updatedAt).toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const totalIrregularCount =
    upcomingNoticeEvents.length + upcomingCommunitySchedules.length + activeLiveReports.length;

  const activeBuildingMeta =
    selectedBuilding !== 'all'
      ? (mergedCampus.buildings.find((b) => b.code === selectedBuilding) ?? null)
      : null;
  const activeBuildingStats = activeBuildingMeta
    ? (buildingStats[activeBuildingMeta.code] ?? {
        empty: 0,
        total: activeBuildingMeta.roomCount,
      })
    : null;
  const activeBuildingBadge = activeBuildingMeta
    ? getBuildingBadgePolicy(activeBuildingMeta.code, policyEvalCtx)
    : null;

  const timeSelectorProps = {
    isLive,
    selectedDate: activeDateYmd,
    selectedDay: activeDay,
    queryMin: activeMin,
    onSelectDate: handleSelectDate,
    onSelectDay: handleSelectDay,
    onChangeMinutes: handleChangeMinutes,
    onShiftMinutes: handleShiftMinutes,
    onResetLive: handleResetLive,
  };

  return (
    <div className="relative h-[100dvh] overflow-hidden bg-canvas lg:h-screen">
      {/* Full-bleed Stage: 3D Isometric Campus Miniature Map (extends behind glass sheet/dock) */}
      <div className="relative h-full w-full">
        <div ref={mobileStageRef} className="absolute inset-0 min-h-0 w-full lg:overflow-visible">
          <CampusMapStage
            buildingStats={buildingStats}
            selectedBuilding={selectedBuilding}
            onSelectBuilding={handleSelectBuilding}
            isSheetDragging={isDraggingSheetHandle}
            hideMobileControls={mobileSheetMode === 'expanded'}
          />

          {/* Mobile Map Legend (Bottom-Left above sheet) */}
          <div
            style={{
              bottom: 'calc(var(--mobile-sheet-covered, 20px) + 12px)',
              opacity: 'var(--mobile-controls-opacity, 1)',
            }}
            className={`glass-pill pointer-events-none absolute left-3 z-20 inline-flex items-center gap-2.5 rounded-full px-3 py-1.5 text-[11.5px] font-medium text-grey-700 lg:hidden ${
              isDraggingSheetHandle
                ? 'transition-none'
                : 'transition-[bottom,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
            } ${mobileSheetMode === 'expanded' ? 'opacity-0' : ''}`}
          >
            <span className="inline-flex items-center gap-1">
              <i className="h-2 w-2 rounded-full bg-sage" aria-hidden="true" />
              여유
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="h-2 w-2 rounded-full bg-ochre-dot" aria-hidden="true" />
              일부
            </span>
            <span className="inline-flex items-center gap-1">
              <i className="h-2 w-2 rounded-full bg-vermilion" aria-hidden="true" />
              만실
            </span>
          </div>

          {/* Desktop Map Legend (Bottom-Left) */}
          <div className="glass-pill pointer-events-none absolute bottom-4 left-5 z-30 hidden items-center gap-3.5 rounded-full px-3.5 py-2 text-[12.5px] font-medium text-grey-700 lg:flex">
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full bg-sage" aria-hidden="true" />
              절반 이상 빔
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full bg-ochre-dot" aria-hidden="true" />
              일부만 빔
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2 w-2 rounded-full bg-vermilion" aria-hidden="true" />꽉 참
            </span>
          </div>
        </div>

        <HeaderTimeBar
          irregularCount={totalIrregularCount}
          myTimetableCount={myTimetable.courses.length + myTimetable.customBlocks.length}
          onOpenEventsDrawer={() => setShowEventsDrawer(true)}
          onOpenMyTimetable={() => setShowMyTimetableModal(true)}
        />
      </div>

      {/* Right Floating Glass Dock (Desktop) / Frosted Glass Bottom Sheet (Mobile) */}
      <main
        ref={sheetRef}
        style={
          isMobileViewport
            ? {
                height: `${stageHeight}px`,
                willChange: 'transform',
              }
            : undefined
        }
        className={`glass-sheet absolute inset-x-0 bottom-0 z-20 flex flex-col overflow-hidden rounded-t-[26px] lg:inset-auto lg:top-3 lg:right-3 lg:bottom-3 lg:left-auto lg:h-auto lg:w-[404px] lg:transform-none lg:rounded-[24px] xl:w-[432px] ${
          isDraggingSheetHandle
            ? 'transition-none'
            : 'transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
        }`}
      >
        {/* Mobile Sheet Handle */}
        <button
          type="button"
          onPointerDown={handleSheetHandlePointerDown}
          onPointerMove={handleSheetPointerMove}
          onPointerUp={handleSheetPointerEnd}
          onPointerCancel={handleSheetPointerEnd}
          onKeyDown={handleSheetHandleKeyDown}
          aria-label={
            mobileSheetMode === 'collapsed'
              ? '강의실 목록 시트 올리기'
              : '강의실 목록 시트 내리거나 올리기'
          }
          aria-expanded={mobileSheetMode !== 'collapsed'}
          className="flex h-7 w-full shrink-0 touch-none items-center justify-center select-none lg:hidden"
        >
          <span
            className={`h-1 rounded-full transition-all ${
              isDraggingSheetHandle ? 'w-12 bg-grey-500' : 'w-10 bg-grey-400/70'
            }`}
            aria-hidden="true"
          />
        </button>

        {/* Top Sticky Time Bar, Search & Contextual Header */}
        <div
          onPointerDown={handleSheetHeaderPointerDown}
          onPointerMove={handleSheetPointerMove}
          onPointerUp={handleSheetPointerEnd}
          onPointerCancel={handleSheetPointerEnd}
          className="shrink-0 border-b border-white/50 bg-transparent lg:pt-3.5"
        >
          <div className="px-4 pb-2.5 lg:px-5">
            <TimeSelector variant="sheet" {...timeSelectorProps} />
          </div>
          <div
            onFocus={() => {
              if (isMobileViewport && mobileSheetMode === 'collapsed') {
                setMobileSheetMode('default');
              }
            }}
            className="px-4 pb-3 lg:px-5"
          >
            <SearchBar value={searchQuery} onChange={setSearchQuery} />
          </div>

          {/* Desktop Filter Chips */}
          <div className="scroll-fade-x hidden gap-1.5 overflow-x-auto px-5 pb-3.5 no-scrollbar lg:flex">
            {DESKTOP_DOCK_CHIPS.map(([val, label]) => {
              const active = minFree === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => setMinFree(active ? 'all' : val)}
                  className={`tactile-press h-8 shrink-0 rounded-full px-3 text-[13px] font-semibold ${
                    active
                      ? 'bg-filter text-filter-text'
                      : 'bg-white/65 text-grey-800 ring-1 ring-white/80 hover:bg-white/85'
                  }`}
                >
                  {label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setExcludeSpecial((v) => !v)}
              className={`tactile-press h-8 shrink-0 rounded-full px-3 text-[13px] font-semibold ${
                excludeSpecial
                  ? 'bg-filter text-filter-text'
                  : 'bg-white/65 text-grey-800 ring-1 ring-white/80 hover:bg-white/85'
              }`}
            >
              실습실 제외
            </button>
            <button
              type="button"
              onClick={() => setExcludeRestricted((v) => !v)}
              className={`tactile-press h-8 shrink-0 rounded-full px-3 text-[13px] font-semibold ${
                excludeRestricted
                  ? 'bg-filter text-filter-text'
                  : 'bg-white/65 text-grey-800 ring-1 ring-white/80 hover:bg-white/85'
              }`}
            >
              제한 공간 제외
            </button>
          </div>

          {/* Mobile Horizontal Filter Chips */}
          <div className="lg:hidden">
            <FilterPanel
              buildings={mergedCampus.buildings}
              selectedBuilding={selectedBuilding}
              onSelectBuilding={handleSelectBuilding}
              availableFloors={availableFloors}
              selectedFloor={selectedFloor}
              onSelectFloor={setSelectedFloor}
              minFree={minFree}
              onChangeMinFree={setMinFree}
              excludeSpecial={excludeSpecial}
              onToggleExcludeSpecial={setExcludeSpecial}
              excludeRestricted={excludeRestricted}
              onToggleExcludeRestricted={setExcludeRestricted}
            />
          </div>

          {/* Desktop Selected Building Header + Floor Chips */}
          {activeBuildingMeta && activeBuildingStats && (
            <div className="hidden border-t border-white/50 px-5 pt-3 pb-3 lg:block">
              <button
                type="button"
                onClick={() => handleSelectBuilding('all')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-grey-500 hover:text-grey-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                전체 캠퍼스
              </button>
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <h2 className="truncate text-[22px] font-extrabold tracking-tight text-grey-900">
                      {activeBuildingMeta.name}
                    </h2>
                    {activeBuildingBadge?.shortBadge && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          activeBuildingBadge.level === 'RESTRICTED'
                            ? 'bg-vermilion-soft text-vermilion'
                            : 'bg-ochre-soft text-ochre'
                        }`}
                      >
                        {activeBuildingBadge.shortBadge}
                      </span>
                    )}
                  </div>
                  <BuildingRatioSummary
                    empty={activeBuildingStats.empty}
                    total={activeBuildingStats.total}
                  />
                </div>
                <RatioRing
                  empty={activeBuildingStats.empty}
                  total={activeBuildingStats.total}
                  size={56}
                  thickness={6}
                  showPercent
                />
              </div>

              <FloorChips
                floors={availableFloors}
                selected={selectedFloor}
                onSelect={setSelectedFloor}
                className="mt-3"
              />
            </div>
          )}
        </div>

        {/* Scrollable Room List Body */}
        <div
          ref={listScrollRef}
          className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-y-contain bg-transparent pb-16 lg:pb-2"
        >
          {activeGap && gapRanked && gapTimeline ? (
            <GapRecommendationPanel
              gap={activeGap}
              windowStartMin={gapWindowStartMin}
              canToggleNowStart={canToggleGapNowStart}
              useNowStart={gapUseNowStart}
              onToggleUseNowStart={handleToggleGapNowStart}
              fullRooms={gapRanked.full}
              partialRooms={gapRanked.partial}
              timeline={gapTimeline}
              excludeSpecial={excludeSpecial}
              onToggleExcludeSpecial={setExcludeSpecial}
              excludeRestricted={excludeRestricted}
              onToggleExcludeRestricted={setExcludeRestricted}
              selectedBuildingMeta={activeBuildingMeta}
              onClearBuilding={() => handleSelectBuilding('all')}
              onExit={() => setActiveGap(null)}
              onOpenMyTimetable={() => setShowMyTimetableModal(true)}
              onSelectRoom={(r) => setSelectedRoomId(r.id)}
            />
          ) : (
            <>
              {activeExamPeriod && !activeBuildingMeta && (
                <div className="px-3.5 pt-2.5">
                  <ExamPeriodBanner examPeriod={activeExamPeriod} />
                </div>
              )}

              {campusInfoPolicies.length > 0 && !activeBuildingMeta && (
                <div className="px-3.5 pt-2.5">
                  <div className="space-y-1 rounded-[14px] glass-card px-3.5 py-2.5 text-[12.5px] leading-snug text-grey-700">
                    {campusInfoPolicies.map((pol) => (
                      <p key={pol.id} className="truncate">
                        <b className="font-semibold text-grey-900">{pol.title}</b> ·{' '}
                        {pol.description}
                        {pol.sourceUrl && (
                          <>
                            {' '}
                            <a
                              href={pol.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-brand hover:underline"
                            >
                              {pol.sourceLabel ?? '안내 원문'}
                            </a>
                          </>
                        )}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {!activeBuildingMeta && !hasSearchQuery && (
                <>
                  <MyTimetableStrip
                    timetable={myTimetable}
                    activeDay={activeDay}
                    dayGaps={activeDayGaps}
                    onOpenModal={() => setShowMyTimetableModal(true)}
                    onSelectGap={handleSelectGap}
                  />
                  <FavoritesSection
                    items={favoriteItems}
                    onSelectRoom={(r) => setSelectedRoomId(r.id)}
                    timeline={favoritesTimeline}
                  />
                </>
              )}

              {roomGroups.length === 0 ? (
                <div className="px-5 pt-10 pb-20 text-center">
                  <img
                    src={`${import.meta.env.BASE_URL}illustrations/empty-result.webp`}
                    alt=""
                    width={480}
                    height={480}
                    loading="lazy"
                    className="mx-auto mb-4 h-44 w-44 select-none"
                    draggable={false}
                  />
                  <p className="text-[16px] font-semibold text-grey-900">
                    조건에 맞는 강의실이 없어요
                  </p>
                  <p className="mt-1 text-[14px] text-grey-500">
                    필터를 줄이거나 다른 건물·시간을 골라 보세요.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedBuilding('all');
                      setSelectedFloor('all');
                      setMinFree('all');
                      setExcludeSpecial(false);
                      setExcludeRestricted(false);
                    }}
                    className="mt-5 h-10 rounded-full bg-grey-100 px-4 text-[14px] font-medium text-grey-800 hover:bg-grey-200"
                  >
                    필터 초기화
                  </button>
                </div>
              ) : activeBuildingMeta && !hasSearchQuery ? (
                /* Single Selected Building Room List */
                <div className="space-y-3 px-3.5 pt-3">
                  {/* Mobile Selected Building Subheader (with ← 전체 캠퍼스 back button) */}
                  <div className="rounded-[20px] glass-card p-4 lg:hidden">
                    <button
                      type="button"
                      onClick={() => handleSelectBuilding('all')}
                      className="inline-flex items-center gap-1 text-[13px] font-semibold text-grey-600 hover:text-grey-900"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" strokeWidth={2} />
                      전체 캠퍼스
                    </button>
                    <div className="mt-1.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-center gap-2">
                          <h2 className="truncate text-[19px] font-extrabold text-grey-900">
                            {activeBuildingMeta.name}
                          </h2>
                          {activeBuildingBadge?.shortBadge && (
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                activeBuildingBadge.level === 'RESTRICTED'
                                  ? 'bg-vermilion-soft text-vermilion'
                                  : 'bg-ochre-soft text-ochre'
                              }`}
                            >
                              {activeBuildingBadge.shortBadge}
                            </span>
                          )}
                        </div>
                        {activeBuildingStats && (
                          <BuildingRatioSummary
                            empty={activeBuildingStats.empty}
                            total={activeBuildingStats.total}
                          />
                        )}
                      </div>
                      {activeBuildingStats && (
                        <RatioRing
                          empty={activeBuildingStats.empty}
                          total={activeBuildingStats.total}
                          size={52}
                          thickness={6}
                          showPercent
                        />
                      )}
                    </div>
                  </div>
                  {selectedBuildingPolicies.length > 0 && (
                    <div className="space-y-2">
                      {selectedBuildingPolicies.map((pol) => {
                        const isRestricted = pol.level === 'RESTRICTED';
                        return (
                          <div
                            key={pol.id}
                            className={`flex items-start gap-2 rounded-[14px] px-3.5 py-2.5 text-[13px] ${
                              isRestricted
                                ? 'bg-vermilion-soft text-vermilion'
                                : 'bg-ochre-soft text-ochre'
                            }`}
                          >
                            {isRestricted ? (
                              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                            ) : (
                              <AlertTriangle
                                className="mt-0.5 h-4 w-4 shrink-0"
                                strokeWidth={1.75}
                              />
                            )}
                            <div className="min-w-0 leading-snug">
                              <div className="font-semibold">{pol.title}</div>
                              <p className="mt-0.5 text-[12.5px] opacity-90">
                                {pol.description}
                                {pol.sourceUrl && (
                                  <>
                                    {' '}
                                    <a
                                      href={pol.sourceUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="font-semibold underline underline-offset-2"
                                    >
                                      {pol.sourceLabel ?? '안내 원문'}
                                    </a>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div className="rounded-[20px] glass-card p-3.5">
                    {filteredRoomsTimeline && (
                      <div className="flex items-center justify-between px-1.5 pb-1.5 text-[11.5px] font-medium text-grey-500">
                        <span>강의실 목록</span>
                        <span className="tabular-nums">
                          {Math.floor(filteredRoomsTimeline.range.startMin / 60)}~
                          {Math.floor(filteredRoomsTimeline.range.endMin / 60)}시
                        </span>
                      </div>
                    )}
                    <div className="divide-y divide-grey-200/50">
                      {filteredRooms.map(({ room, availability, policySummary }) => (
                        <RoomRow
                          key={room.id}
                          room={room}
                          availability={availability}
                          policySummary={policySummary}
                          hideBuildingBadges
                          timeline={filteredRoomsTimeline ?? undefined}
                          onSelect={(r) => setSelectedRoomId(r.id)}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                /* Grouped All-Campus or Search Results List (Proposal A Cards) */
                <div className="space-y-3 px-3.5 pt-3">
                  {roomGroups.map((g) => (
                    <section key={g.building.code} className="rounded-[20px] glass-card p-4">
                      <div className="flex items-center justify-between gap-3 pb-2">
                        <div className="min-w-0">
                          <div className="flex min-w-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleSelectBuilding(g.building.code)}
                              className="inline-flex min-w-0 items-center gap-1 text-left text-[17px] font-extrabold text-grey-900 hover:text-brand"
                            >
                              <span className="truncate">{g.building.name}</span>
                              <ChevronRight
                                className="h-4 w-4 shrink-0 text-grey-400"
                                strokeWidth={2}
                              />
                            </button>
                            {g.buildingBadge?.shortBadge && (
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  g.buildingBadge.level === 'RESTRICTED'
                                    ? 'bg-vermilion-soft text-vermilion'
                                    : 'bg-ochre-soft text-ochre'
                                }`}
                              >
                                {g.buildingBadge.shortBadge}
                              </span>
                            )}
                          </div>
                          <BuildingRatioSummary empty={g.stats.empty} total={g.stats.total} />
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span className="tabular-nums text-[11.5px] font-medium text-grey-500">
                            {Math.floor(g.timeline.range.startMin / 60)}~
                            {Math.floor(g.timeline.range.endMin / 60)}시
                          </span>
                          <RatioRing
                            empty={g.stats.empty}
                            total={g.stats.total}
                            size={44}
                            thickness={5}
                            showPercent
                          />
                        </div>
                      </div>
                      <FloorChips
                        floors={g.floors}
                        selected={g.floor}
                        onSelect={(f) =>
                          setGroupFloors((prev) => ({ ...prev, [g.building.code]: f }))
                        }
                        className="pb-1.5"
                      />
                      {g.visible.length === 0 && (
                        <p className="py-4 text-[13.5px] text-grey-500">
                          이 층에는 지금 빈 강의실이 없어요.
                        </p>
                      )}
                      <div className="divide-y divide-grey-200/50">
                        {g.visible.map(({ room, availability, policySummary }) => (
                          <RoomRow
                            key={room.id}
                            room={room}
                            availability={availability}
                            policySummary={policySummary}
                            hideBuildingBadges
                            timeline={g.timeline}
                            onSelect={(r) => setSelectedRoomId(r.id)}
                          />
                        ))}
                      </div>
                      {g.hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={() => handleSelectBuilding(g.building.code)}
                          className="mt-1 flex w-full items-center justify-center gap-0.5 rounded-[12px] py-2.5 text-[13px] font-semibold text-grey-700 hover:bg-white/60"
                        >
                          {g.stats.total}곳 모두 보기
                          <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      )}
                    </section>
                  ))}
                </div>
              )}
              <footer className="mt-5 px-5 pt-3 pb-8 text-[12px] leading-relaxed text-grey-600">
                <p>
                  {dataset.semesterLabel} 개설과목 {dataset.totalCourses.toLocaleString()}건과 학교
                  공지 {noticeEvents.length}건을 바탕으로 보여 드려요.
                </p>
                <p className="mt-0.5">시간표 기준일 {updatedDateStr}</p>
              </footer>
            </>
          )}
        </div>
      </main>

      {selectedRoom && (
        <RoomDetailModal
          room={selectedRoom}
          selectedDate={activeDateYmd}
          initialDay={activeDay}
          queryMin={activeMin}
          activeExamPeriod={activeExamPeriod}
          policySummary={selectedRoomItem?.policySummary}
          activeReports={mergedCampus.reportsByRoomOnDate[selectedRoom.id] ?? []}
          pendingSchedules={pendingSchedulesForSelectedRoom}
          clientToken={clientToken}
          isFavorite={favoriteIdSet.has(selectedRoom.id)}
          onToggleFavorite={toggleFavorite}
          onCreateReport={handleCreateReport}
          onUpvoteReport={handleUpvoteReport}
          onDeleteReport={handleDeleteReport}
          onDeleteSchedule={handleDeleteSchedule}
          onOpenRegisterForRoom={(r) => setRegisterModalRoom(r)}
          onOpenEventsDrawer={() => setShowEventsDrawer(true)}
          onClose={() => setSelectedRoomId(null)}
        />
      )}

      {showEventsDrawer && (
        <IrregularEventsDrawer
          noticeEvents={upcomingNoticeEvents}
          examPeriods={upcomingExamPeriods}
          buildingClosures={upcomingBuildingClosures}
          communitySchedules={upcomingCommunitySchedules}
          liveReports={activeLiveReports}
          roomNameMap={roomNameMap}
          clientToken={clientToken}
          ajouSession={ajouSession}
          onAuthChange={(next) => {
            setAjouSession(next);
            void refreshCommunity(next?.userId ?? null);
          }}
          onJumpToEvent={handleJumpToEvent}
          onJumpToDate={handleSelectDate}
          onConfirmSchedule={handleConfirmSchedule}
          onReportSchedule={handleReportSchedule}
          onDeleteSchedule={handleDeleteSchedule}
          onDeleteReport={handleDeleteReport}
          onOpenRegisterModal={() => setRegisterModalRoom(null)}
          onClose={() => setShowEventsDrawer(false)}
        />
      )}

      {registerModalRoom !== undefined && (
        <ScheduleRegisterModal
          rooms={mergedCampus.rooms}
          initialRoom={registerModalRoom}
          defaultDate={activeDateYmd}
          defaultDay={activeDay}
          clientToken={clientToken}
          ajouSession={ajouSession}
          onAuthChange={(next) => {
            setAjouSession(next);
            void refreshCommunity(next?.userId ?? null);
          }}
          onSubmit={handleSubmitSchedule}
          onClose={() => setRegisterModalRoom(undefined)}
        />
      )}

      {showMyTimetableModal && (
        <MyTimetableModal
          timetable={myTimetable}
          onAddCourse={handleAddCourse}
          onRemoveCourse={handleRemoveCourse}
          onAddCustomBlock={handleAddCustomBlock}
          onRemoveCustomBlock={handleRemoveCustomBlock}
          onClearAll={handleClearMyTimetable}
          onApplyImported={handleApplyImportedTimetable}
          onSyncCatalog={handleSyncCatalog}
          onSelectGap={handleSelectGap}
          getGapRoomStats={getGapRoomStats}
          onClose={() => setShowMyTimetableModal(false)}
        />
      )}
    </div>
  );
}
