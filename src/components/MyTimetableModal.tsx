import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useEscapeToClose } from '../hooks/useEscapeToClose';
import { useCoursesCatalog } from '../hooks/useCoursesCatalog';
import { useDraftSelection } from '../hooks/useDraftSelection';
import { ArrowLeft, Camera, X } from 'lucide-react';
import type {
  CourseSection,
  CoursesDataset,
  CustomTimeBlock,
  DayKey,
  MyFreeGap,
  MyTimetableState,
  ScheduleBlockItem,
} from '../types/timetable';
import { buildDayScheduleBlocks, computeDayFreeGaps } from '../lib/myTimetable';
import { COURSE_DOTS, getGridRange, getVisibleDays, mapVisibleDays } from '../lib/timetableGrid';
import { MyTimetableGrid } from './MyTimetableGrid';
import { CourseSearch, MyCourseList } from './MyTimetableSidePanel';

const TimetableImageImportView = lazy(() =>
  import('./TimetableImageImportView').then((m) => ({ default: m.TimetableImageImportView })),
);

interface MyTimetableModalProps {
  timetable: MyTimetableState;
  onAddCourse: (course: CourseSection) => void;
  onRemoveCourse: (courseId: string) => void;
  onAddCustomBlock: (block: CustomTimeBlock) => void;
  onRemoveCustomBlock: (blockId: string) => void;
  onClearAll: () => void;
  onApplyImported: (
    courses: CourseSection[],
    customBlocks: CustomTimeBlock[],
    mode: 'replace' | 'merge',
  ) => void;
  onSyncCatalog: (catalog: CoursesDataset) => void;
  onSelectGap: (gap: MyFreeGap) => void;
  /** 그 시간대에 비어 있는 강의실 수 (공강 칸에 표시) */
  getGapRoomStats?: (
    day: DayKey,
    startMin: number,
    endMin: number,
  ) => { free: number; total: number } | null;
  onClose: () => void;
}

export function MyTimetableModal({
  timetable,
  onAddCourse,
  onRemoveCourse,
  onAddCustomBlock,
  onRemoveCustomBlock,
  onClearAll,
  onApplyImported,
  onSyncCatalog,
  onSelectGap,
  getGapRoomStats,
  onClose,
}: MyTimetableModalProps) {
  const [viewMode, setViewMode] = useState<'editor' | 'import'>('editor');
  const [pastedImportFile, setPastedImportFile] = useState<File | null>(null);
  const [mobileTab, setMobileTab] = useState<'grid' | 'search'>('grid');
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const { catalog, catalogLoading, catalogError } = useCoursesCatalog(onSyncCatalog);

  useEscapeToClose(onClose);

  useEffect(() => {
    if (viewMode !== 'editor') return;
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith('image/'),
      );
      if (file) {
        e.preventDefault();
        setPastedImportFile(file);
        setViewMode('import');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [viewMode]);

  const visibleDays = useMemo(() => getVisibleDays(timetable), [timetable]);
  const { gridStartMin, gridEndMin } = useMemo(() => getGridRange(timetable), [timetable]);

  const blocksByDay = useMemo(
    () => mapVisibleDays(visibleDays, (d) => buildDayScheduleBlocks(timetable, d)),
    [timetable, visibleDays],
  );

  const gapsByDay = useMemo(
    () =>
      mapVisibleDays(visibleDays, (d) =>
        computeDayFreeGaps(timetable, d, { dayStartMin: gridStartMin, dayEndMin: gridEndMin }),
      ),
    [timetable, visibleDays, gridStartMin, gridEndMin],
  );

  /** 고른 공강·시간으로 빈 강의실을 찾고 창을 닫는다 */
  const pickGap = (gap: MyFreeGap) => {
    onSelectGap(gap);
    onClose();
  };

  const removeBlock = (block: ScheduleBlockItem) => {
    if (block.kind === 'COURSE') onRemoveCourse(block.sourceId);
    else onRemoveCustomBlock(block.sourceId);
  };

  // 선택 상태는 캡처 불러오기 화면을 오가도 유지되도록 이 창에서 들고 있는다
  const draft = useDraftSelection({
    timetable,
    blocksByDay,
    gridStartMin,
    gridEndMin,
    onPickGap: pickGap,
    onAddCustomBlock,
  });

  const totalItemCount = timetable.courses.length + timetable.customBlocks.length;
  const totalCredits = timetable.courses.reduce((sum, c) => sum + (c.credits ?? 0), 0);
  const openImport = () => {
    setPastedImportFile(null);
    setViewMode('import');
  };
  const courseColorIndex = useMemo(() => {
    const map = new Map<string, number>();
    timetable.courses.forEach((c, i) => map.set(c.id, i % COURSE_DOTS.length));
    return map;
  }, [timetable.courses]);

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-scrim/20 backdrop-blur-[3px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="내 시간표"
        onClick={(e) => e.stopPropagation()}
        className="glass-sheet animate-sheet flex h-[94dvh] w-full max-w-[1180px] flex-col overflow-hidden rounded-t-[26px] sm:h-[min(88vh,860px)] sm:rounded-[24px]"
      >
        {/* Header (모바일 375px에서도 줄바꿈 깨짐 방지) */}
        <div className="flex items-center justify-between gap-2 border-b border-white/60 px-4 py-3.5 sm:px-6">
          {viewMode === 'import' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setPastedImportFile(null);
                  setViewMode('editor');
                }}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[14px] font-semibold text-grey-600 hover:text-grey-900"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={2} />
                시간표
              </button>
              <h2 className="shrink-0 whitespace-nowrap text-[18px] font-extrabold tracking-tight text-grey-900 sm:text-[19px]">
                캡처로 불러오기
              </h2>
            </>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="shrink-0 whitespace-nowrap text-[18px] font-extrabold tracking-tight text-grey-900 sm:text-[21px]">
                내 시간표
              </h2>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-brand-soft px-2.5 py-0.5 text-[12px] font-bold text-brand tabular-nums">
                {timetable.courses.length}과목{totalCredits > 0 ? ` · ${totalCredits}학점` : ''}
              </span>
            </div>
          )}
          <span className="flex-1" />
          {viewMode === 'editor' && (
            <button
              type="button"
              onClick={openImport}
              className="tactile-press inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/80 px-3 text-[12.5px] font-bold text-brand ring-1 ring-white/90 transition-colors hover:bg-white sm:h-9 sm:px-3.5 sm:text-[13.5px]"
            >
              <Camera className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2} />
              <span className="sm:hidden">캡처 등록</span>
              <span className="hidden sm:inline">에타 캡처로 불러오기</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/65 text-grey-600 hover:bg-white hover:text-grey-900 sm:h-9 sm:w-9"
          >
            <X className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={1.75} />
          </button>
        </div>

        {viewMode === 'import' ? (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center text-[13.5px] text-grey-500">
                캡처 인식 화면을 준비하는 중...
              </div>
            }
          >
            <TimetableImageImportView
              catalog={catalog}
              catalogLoading={catalogLoading}
              hasExistingTimetable={totalItemCount > 0}
              initialFile={pastedImportFile}
              onApply={(courses, customBlocks, mode) => {
                onApplyImported(courses, customBlocks, mode);
                setPastedImportFile(null);
                setViewMode('editor');
                setMobileTab('grid');
              }}
            />
          </Suspense>
        ) : (
          <>
            {/* Mobile Tabs */}
            <div className="px-4 pt-3 lg:hidden">
              <div className="flex rounded-[12px] glass-well p-1">
                {(
                  [
                    ['grid', '시간표'],
                    ['search', `과목 ${totalItemCount}`],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMobileTab(tab)}
                    className={`h-9 flex-1 rounded-[9px] text-[13.5px] font-bold transition-colors ${
                      mobileTab === tab
                        ? 'bg-white text-grey-900 shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                        : 'text-grey-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              {/* Left: Weekly Grid */}
              <div
                className={`min-h-0 flex-1 flex-col overflow-y-auto px-3.5 py-3 sm:px-5 lg:flex ${
                  mobileTab === 'grid' ? 'flex' : 'hidden'
                }`}
              >
                <MyTimetableGrid
                  visibleDays={visibleDays}
                  gridStartMin={gridStartMin}
                  gridEndMin={gridEndMin}
                  blocksByDay={blocksByDay}
                  gapsByDay={gapsByDay}
                  courseColorIndex={courseColorIndex}
                  getGapRoomStats={getGapRoomStats}
                  draft={draft}
                  onPickGap={pickGap}
                  onRemoveBlock={removeBlock}
                />
              </div>

              {/* Right: My Courses + Add Course */}
              <div
                className={`min-h-0 flex-col space-y-3 overflow-y-auto p-3.5 sm:p-4 lg:flex lg:w-[380px] lg:shrink-0 lg:border-l lg:border-white/60 ${
                  mobileTab === 'search' ? 'flex flex-1' : 'hidden'
                }`}
              >
                <MyCourseList
                  timetable={timetable}
                  courseColorIndex={courseColorIndex}
                  onRemoveCourse={onRemoveCourse}
                  onRemoveCustomBlock={onRemoveCustomBlock}
                  onClearAll={onClearAll}
                />
                <CourseSearch
                  timetable={timetable}
                  catalog={catalog}
                  catalogLoading={catalogLoading}
                  catalogError={catalogError}
                  query={query}
                  onQueryChange={setQuery}
                  searchInputRef={searchInputRef}
                  onAddCourse={onAddCourse}
                  onRemoveCourse={onRemoveCourse}
                />
              </div>
            </div>

            {/* Mobile Bottom Actions */}
            <div className="flex gap-2 border-t border-grey-100 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] lg:hidden">
              <button
                type="button"
                onClick={openImport}
                className="h-12 min-w-0 flex-1 rounded-[12px] bg-brand-soft text-[15px] font-bold text-brand"
              >
                에타 캡처로 불러오기
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileTab('search');
                  setTimeout(() => searchInputRef.current?.focus(), 0);
                }}
                className="h-12 min-w-0 flex-1 rounded-[12px] bg-brand text-[15px] font-bold text-on-color"
              >
                과목 검색
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
