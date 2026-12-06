import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import type { Classroom, MyFreeGap } from './types/timetable';
import {
  formatDateYmd,
  getDateForDayInSameWeek,
  getMinutesFromDate,
  getPendingCommunitySchedulesForRoom,
} from './lib/availability';
import { getBuildingBadgePolicy, getBuildingScopePolicies } from './lib/roomPolicy';
import { roomsInBuilding } from './lib/roomFilters';
import { useCampusData } from './hooks/useCampusData';
import { useQueryTime } from './hooks/useQueryTime';
import { useFavorites } from './hooks/useFavorites';
import { useMyTimetable } from './hooks/useMyTimetable';
import { useMobileSheet } from './hooks/useMobileSheet';
import { useCommunityActions } from './hooks/useCommunityActions';
import { useCampusView } from './hooks/useCampusView';
import { useGapRecommendation } from './hooks/useGapRecommendation';
import { useRoomListView } from './hooks/useRoomListView';
import { useUpcomingItems } from './hooks/useUpcomingItems';

import { HeaderTimeBar, TimeSelector } from './components/HeaderTimeBar';
import { FloorChips, collectFloors } from './components/FloorChips';
import { SearchBar } from './components/SearchBar';
import { FavoritesSection } from './components/FavoritesSection';
import { FilterPanel, type MinFreeFilter } from './components/FilterPanel';
import { CampusMapStage } from './components/CampusMapStage';
import { MapLegend } from './components/MapLegend';
import { DockFilterChips } from './components/DockFilterChips';
import { SelectedBuildingHeader } from './components/BuildingHeader';
import { BuildingPolicyNotices, CampusInfoNotices } from './components/PolicyNotices';
import {
  BuildingGroupCard,
  EmptyRoomResult,
  SelectedBuildingRoomsCard,
} from './components/RoomListSections';
import { ExamPeriodBanner } from './components/ExamPeriodBanner';
import { MyTimetableStrip } from './components/MyTimetableStrip';

const loadRoomDetailModal = () => import('./components/RoomDetailModal');
const loadIrregularEventsDrawer = () => import('./components/IrregularEventsDrawer');
const loadScheduleRegisterModal = () => import('./components/ScheduleRegisterModal');
const loadMyTimetableModal = () => import('./components/MyTimetableModal');
const loadGapRecommendationPanel = () => import('./components/GapRecommendationPanel');

const RoomDetailModal = lazy(() =>
  loadRoomDetailModal().then((m) => ({ default: m.RoomDetailModal })),
);
const IrregularEventsDrawer = lazy(() =>
  loadIrregularEventsDrawer().then((m) => ({ default: m.IrregularEventsDrawer })),
);
const ScheduleRegisterModal = lazy(() =>
  loadScheduleRegisterModal().then((m) => ({ default: m.ScheduleRegisterModal })),
);
const MyTimetableModal = lazy(() =>
  loadMyTimetableModal().then((m) => ({ default: m.MyTimetableModal })),
);
const GapRecommendationPanel = lazy(() =>
  loadGapRecommendationPanel().then((m) => ({ default: m.GapRecommendationPanel })),
);

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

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

  // 지도 화면이 뜬 뒤 브라우저가 한가할 때 모달·서랍 청크를 미리 받아둡니다.
  useEffect(() => {
    if (loading || !dataset) return;
    const idleWin = window as IdleWindow;
    const preloadAll = () => {
      void loadRoomDetailModal();
      void loadIrregularEventsDrawer();
      void loadScheduleRegisterModal();
      void loadMyTimetableModal();
      void loadGapRecommendationPanel();
    };
    if (typeof idleWin.requestIdleCallback === 'function') {
      const id = idleWin.requestIdleCallback(preloadAll, { timeout: 2500 });
      return () => idleWin.cancelIdleCallback?.(id);
    }
    const timerId = window.setTimeout(preloadAll, 600);
    return () => window.clearTimeout(timerId);
  }, [loading, dataset]);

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

  const {
    activeExamPeriod,
    mergedCampus,
    roomNameMap,
    policyEvalCtx,
    getGapRoomStats,
    evaluatedRooms,
    campusInfoPolicies,
  } = useCampusView({
    dataset,
    noticeEvents,
    examPeriods,
    buildingClosures,
    communitySchedules,
    liveReports,
    activeDateYmd,
    activeDay,
    activeMin,
  });

  const selectedBuildingPolicies =
    selectedBuilding === 'all'
      ? []
      : getBuildingScopePolicies(selectedBuilding, selectedFloor, policyEvalCtx);

  const selectedRoomItem = selectedRoomId
    ? (evaluatedRooms.find((item) => item.room.id === selectedRoomId) ?? null)
    : null;
  const selectedRoom = selectedRoomItem?.room ?? null;
  const handleSelectRoom = (room: Classroom) => setSelectedRoomId(room.id);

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

  const { activeDayGaps, canToggleGapNowStart, gapWindowStartMin, gapRanked, gapTimeline } =
    useGapRecommendation({
      myTimetable,
      activeGap,
      gapUseNowStart,
      activeDateYmd,
      activeDay,
      activeMin,
      nowDate,
      evaluatedRooms,
      reportsByRoomOnDate: mergedCampus?.reportsByRoomOnDate ?? null,
      excludeSpecial,
      excludeRestricted,
      selectedBuilding,
    });

  const {
    buildingStats,
    availableFloors,
    favoriteItems,
    favoritesTimeline,
    filteredRooms,
    hasSearchQuery,
    filteredRoomsTimeline,
    roomGroups,
  } = useRoomListView({
    evaluatedRooms,
    buildings: mergedCampus?.buildings ?? null,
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
    gapFullRooms: activeGap && gapRanked ? gapRanked.full : null,
  });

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
      const floors = collectFloors(
        roomsInBuilding(evaluatedRooms, code, excludeSpecial, excludeRestricted),
      );
      const remembered = groupFloors[code];
      if (
        remembered === 'all' ||
        (typeof remembered === 'number' && floors.some((f) => f.floor === remembered))
      ) {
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

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedBuilding('all');
    setSelectedFloor('all');
    setMinFree('all');
    setExcludeSpecial(false);
    setExcludeRestricted(false);
  };

  const {
    upcomingNoticeEvents,
    upcomingBuildingClosures,
    upcomingExamPeriods,
    upcomingCommunitySchedules,
    activeLiveReports,
  } = useUpcomingItems({
    noticeEvents,
    buildingClosures,
    examPeriods,
    communitySchedules,
    liveReports,
    nowDate,
  });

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
          <MapLegend
            isSheetDragging={isDraggingSheetHandle}
            hideOnMobile={mobileSheetMode === 'expanded'}
          />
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

          <DockFilterChips
            minFree={minFree}
            onChangeMinFree={setMinFree}
            excludeSpecial={excludeSpecial}
            onToggleExcludeSpecial={() => setExcludeSpecial((v) => !v)}
            excludeRestricted={excludeRestricted}
            onToggleExcludeRestricted={() => setExcludeRestricted((v) => !v)}
          />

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
              <SelectedBuildingHeader
                variant="dock"
                building={activeBuildingMeta}
                stats={activeBuildingStats}
                badge={activeBuildingBadge}
                onBack={() => handleSelectBuilding('all')}
              />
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
            <Suspense
              fallback={
                <div className="px-5 py-10 text-center text-[13.5px] text-grey-500">
                  공강 추천 목록을 불러오는 중...
                </div>
              }
            >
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
                onSelectRoom={handleSelectRoom}
              />
            </Suspense>
          ) : (
            <>
              {activeExamPeriod && !activeBuildingMeta && (
                <div className="px-3.5 pt-2.5">
                  <ExamPeriodBanner examPeriod={activeExamPeriod} />
                </div>
              )}
              {!activeBuildingMeta && <CampusInfoNotices policies={campusInfoPolicies} />}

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
                    onSelectRoom={handleSelectRoom}
                    timeline={favoritesTimeline}
                  />
                </>
              )}

              {roomGroups.length === 0 ? (
                <EmptyRoomResult onResetFilters={handleResetFilters} />
              ) : activeBuildingMeta && activeBuildingStats && !hasSearchQuery ? (
                /* Single Selected Building Room List */
                <div className="space-y-3 px-3.5 pt-3">
                  {/* Mobile Selected Building Subheader (with ← 전체 캠퍼스 back button) */}
                  <div className="rounded-[20px] glass-card p-4 lg:hidden">
                    <SelectedBuildingHeader
                      variant="card"
                      building={activeBuildingMeta}
                      stats={activeBuildingStats}
                      badge={activeBuildingBadge}
                      onBack={() => handleSelectBuilding('all')}
                    />
                  </div>
                  <BuildingPolicyNotices policies={selectedBuildingPolicies} />
                  <SelectedBuildingRoomsCard
                    rooms={filteredRooms}
                    timeline={filteredRoomsTimeline}
                    onSelectRoom={handleSelectRoom}
                  />
                </div>
              ) : (
                /* Grouped All-Campus or Search Results List (Proposal A Cards) */
                <div className="space-y-3 px-3.5 pt-3">
                  {roomGroups.map((g) => (
                    <BuildingGroupCard
                      key={g.building.code}
                      group={g}
                      onSelectBuilding={handleSelectBuilding}
                      onSelectFloor={(code, f) =>
                        setGroupFloors((prev) => ({ ...prev, [code]: f }))
                      }
                      onSelectRoom={handleSelectRoom}
                    />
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

      <Suspense fallback={null}>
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
      </Suspense>
    </div>
  );
}
