import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  ImagePlus,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DAY_LABELS,
  type CourseSection,
  type CoursesDataset,
  type CustomTimeBlock,
  type DayKey,
  type MyFreeGap,
  type MyTimetableState,
  type ScheduleBlockItem,
} from '../types/timetable';
import { formatDurationKo, formatMinutes } from '../lib/availability';
import { generateId } from '../lib/communityStore';
import {
  buildDayScheduleBlocks,
  computeDayFreeGaps,
  DEFAULT_TIMETABLE_END_MIN,
  DEFAULT_TIMETABLE_START_MIN,
  findConflictingBlocks,
  searchCourses,
} from '../lib/myTimetable';
import { TimetableImageImportView } from './TimetableImageImportView';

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
  onClose: () => void;
}

const WEEKDAYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
const PIXELS_PER_HOUR = 46;
const SNAP_MIN = 30;

const BLOCK_COLORS = [
  'bg-brand-soft text-brand border-brand/25',
  'bg-sage-soft text-sage border-sage-border',
  'bg-ochre-soft text-ochre border-ochre-border',
  'bg-grey-100 text-grey-800 border-grey-300',
  'bg-brand-soft/80 text-brand border-brand/20',
  'bg-sage-soft/80 text-sage border-sage-border',
  'bg-ochre-soft/80 text-ochre border-ochre-border',
  'bg-grey-100 text-grey-700 border-grey-200',
];

let cachedCoursesCatalog: CoursesDataset | null = null;

interface DraftSelection {
  day: DayKey;
  anchorMin: number;
  startMin: number;
  endMin: number;
}

function snapMinutes(min: number): number {
  return Math.round(min / SNAP_MIN) * SNAP_MIN;
}

function clampSelectionToFreeSpace(
  dayBlocks: readonly ScheduleBlockItem[],
  anchorMin: number,
  targetMin: number,
  gridStartMin: number,
  gridEndMin: number,
): { startMin: number; endMin: number } | null {
  // anchorMin이 기존 블록 내부라면 선택 불가
  const insideBlock = dayBlocks.some((b) => b.startMin <= anchorMin && anchorMin < b.endMin);
  if (insideBlock) return null;

  let freeMinStart = gridStartMin;
  let freeMaxEnd = gridEndMin;
  for (const b of dayBlocks) {
    if (b.endMin <= anchorMin && b.endMin > freeMinStart) {
      freeMinStart = b.endMin;
    }
    if (b.startMin > anchorMin && b.startMin < freeMaxEnd) {
      freeMaxEnd = b.startMin;
    }
  }

  const rawStart = Math.min(anchorMin, targetMin);
  const rawEnd = Math.max(anchorMin, targetMin) + SNAP_MIN;
  const startMin = Math.max(freeMinStart, rawStart);
  const endMin = Math.min(freeMaxEnd, Math.max(startMin + SNAP_MIN, rawEnd));

  if (endMin - startMin < SNAP_MIN) return null;
  return { startMin, endMin };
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
  onClose,
}: MyTimetableModalProps) {
  const [viewMode, setViewMode] = useState<'editor' | 'import'>('editor');
  const [pastedImportFile, setPastedImportFile] = useState<File | null>(null);
  const [mobileTab, setMobileTab] = useState<'grid' | 'search'>('grid');
  const [catalog, setCatalog] = useState<CoursesDataset | null>(cachedCoursesCatalog);
  const [catalogLoading, setCatalogLoading] = useState(!cachedCoursesCatalog);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const [selection, setSelection] = useState<DraftSelection | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customTitle, setCustomTitle] = useState('');

  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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

  useEffect(() => {
    if (cachedCoursesCatalog) {
      onSyncCatalog(cachedCoursesCatalog);
      return;
    }
    let active = true;
    const base = import.meta.env.BASE_URL;
    fetch(`${base}data/ajou-courses.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`강좌 목록을 불러오지 못했습니다 (HTTP ${res.status})`);
        return res.json() as Promise<CoursesDataset>;
      })
      .then((data) => {
        if (!active) return;
        cachedCoursesCatalog = data;
        setCatalog(data);
        setCatalogLoading(false);
        onSyncCatalog(data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setCatalogError(err instanceof Error ? err.message : '강좌 목록을 불러올 수 없습니다.');
        setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onSyncCatalog]);

  const addedCourseIds = useMemo(
    () => new Set(timetable.courses.map((c) => c.id)),
    [timetable.courses],
  );

  const searchResults = useMemo(() => {
    if (!catalog) return [];
    return searchCourses(catalog.courses, query, 35);
  }, [catalog, query]);

  const visibleDays = useMemo<DayKey[]>(() => {
    const days = [...WEEKDAYS];
    const hasSat =
      timetable.courses.some((c) => c.slots.some((s) => s.day === 'sat')) ||
      timetable.customBlocks.some((b) => b.day === 'sat');
    const hasSun =
      timetable.courses.some((c) => c.slots.some((s) => s.day === 'sun')) ||
      timetable.customBlocks.some((b) => b.day === 'sun');
    if (hasSat) days.push('sat');
    if (hasSun) days.push('sun');
    return days;
  }, [timetable]);

  const { gridStartMin, gridEndMin } = useMemo(() => {
    let minStart = DEFAULT_TIMETABLE_START_MIN;
    let maxEnd = DEFAULT_TIMETABLE_END_MIN;
    for (const c of timetable.courses) {
      for (const s of c.slots) {
        if (s.startMin < minStart) minStart = s.startMin;
        if (s.endMin > maxEnd) maxEnd = s.endMin;
      }
    }
    for (const b of timetable.customBlocks) {
      if (b.startMin < minStart) minStart = b.startMin;
      if (b.endMin > maxEnd) maxEnd = b.endMin;
    }
    return {
      gridStartMin: Math.max(0, Math.floor(minStart / 60) * 60),
      gridEndMin: Math.min(24 * 60, Math.ceil(maxEnd / 60) * 60),
    };
  }, [timetable]);

  const blocksByDay = useMemo(() => {
    const map: Record<DayKey, ScheduleBlockItem[]> = {
      mon: [],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    };
    for (const d of visibleDays) {
      map[d] = buildDayScheduleBlocks(timetable, d);
    }
    return map;
  }, [timetable, visibleDays]);

  const gapsByDay = useMemo(() => {
    const map: Record<DayKey, MyFreeGap[]> = {
      mon: [],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      sat: [],
      sun: [],
    };
    for (const d of visibleDays) {
      map[d] = computeDayFreeGaps(timetable, d, {
        dayStartMin: gridStartMin,
        dayEndMin: gridEndMin,
      });
    }
    return map;
  }, [timetable, visibleDays, gridStartMin, gridEndMin]);

  const totalHours = (gridEndMin - gridStartMin) / 60;
  const gridHeightPx = totalHours * PIXELS_PER_HOUR;

  const hourTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let m = gridStartMin; m <= gridEndMin; m += 60) {
      ticks.push(m);
    }
    return ticks;
  }, [gridStartMin, gridEndMin]);

  const yToMinutes = (clientY: number, rect: DOMRect): number => {
    const relY = Math.max(0, Math.min(rect.height, clientY - rect.top));
    const rawMin = gridStartMin + (relY / PIXELS_PER_HOUR) * 60;
    return Math.max(
      gridStartMin,
      Math.min(gridEndMin - SNAP_MIN, Math.floor(rawMin / SNAP_MIN) * SNAP_MIN),
    );
  };

  useEffect(() => {
    if (!isDragging) return;
    const onPointerUp = () => setIsDragging(false);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [isDragging]);

  const handleColumnPointerDown = (day: DayKey, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const anchorMin = yToMinutes(e.clientY, rect);
    const dayBlocks = blocksByDay[day];

    if (e.pointerType === 'mouse') {
      const clamped = clampSelectionToFreeSpace(
        dayBlocks,
        anchorMin,
        anchorMin,
        gridStartMin,
        gridEndMin,
      );
      if (!clamped) return;
      setSelection({ day, anchorMin, ...clamped });
      setShowCustomForm(false);
      setIsDragging(true);
    } else {
      // 터치/펜: 탭 시 기본 1시간(가능한 범위 내) 선택
      const clamped = clampSelectionToFreeSpace(
        dayBlocks,
        anchorMin,
        anchorMin + SNAP_MIN,
        gridStartMin,
        gridEndMin,
      );
      if (!clamped) return;
      setSelection({ day, anchorMin, ...clamped });
      setShowCustomForm(false);
    }
  };

  const handleColumnPointerMove = (day: DayKey, e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !selection || selection.day !== day) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const targetMin = yToMinutes(e.clientY, rect);
    const clamped = clampSelectionToFreeSpace(
      blocksByDay[day],
      selection.anchorMin,
      targetMin,
      gridStartMin,
      gridEndMin,
    );
    if (clamped) {
      setSelection((prev) => (prev ? { ...prev, ...clamped } : null));
    }
  };

  const adjustSelectionEnd = (deltaMin: number) => {
    if (!selection) return;
    const nextEnd = snapMinutes(selection.endMin + deltaMin);
    if (nextEnd <= selection.startMin || nextEnd > gridEndMin) return;
    // 기존 블록과 겹치지 않는지 확인
    const conflicts = findConflictingBlocks(timetable, [
      { day: selection.day, startMin: selection.startMin, endMin: nextEnd },
    ]);
    if (conflicts.length > 0) return;
    setSelection({ ...selection, endMin: nextEnd });
  };

  const adjustSelectionStart = (deltaMin: number) => {
    if (!selection) return;
    const nextStart = snapMinutes(selection.startMin + deltaMin);
    if (nextStart >= selection.endMin || nextStart < gridStartMin) return;
    const conflicts = findConflictingBlocks(timetable, [
      { day: selection.day, startMin: nextStart, endMin: selection.endMin },
    ]);
    if (conflicts.length > 0) return;
    setSelection({ ...selection, startMin: nextStart });
  };

  const handleFindRoomsForSelection = () => {
    if (!selection) return;
    onSelectGap({
      id: `custom-gap-${selection.day}-${selection.startMin}-${selection.endMin}`,
      kind: 'CUSTOM',
      day: selection.day,
      startMin: selection.startMin,
      endMin: selection.endMin,
      durationMin: selection.endMin - selection.startMin,
      prevClass: null,
      nextClass: null,
    });
    onClose();
  };

  const handleSaveCustomBlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selection) return;
    const title = customTitle.trim() || '개인 일정';
    onAddCustomBlock({
      id: generateId('myblk'),
      title,
      day: selection.day,
      startMin: selection.startMin,
      endMin: selection.endMin,
    });
    setCustomTitle('');
    setShowCustomForm(false);
    setSelection(null);
  };

  const minToTopPx = (min: number) => ((min - gridStartMin) / 60) * PIXELS_PER_HOUR;
  const minToHeightPx = (start: number, end: number) =>
    Math.max(16, ((end - start) / 60) * PIXELS_PER_HOUR);

  const totalItemCount = timetable.courses.length + timetable.customBlocks.length;

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-scrim/35 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="내 시간표 관리"
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[20px] bg-white shadow-2xl sm:rounded-[18px]"
      >
        {/* Mobile Handle */}
        <div
          className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-grey-200 sm:hidden"
          aria-hidden="true"
        />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-grey-100 px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-brand" strokeWidth={1.75} />
              <h2 className="text-[17px] font-bold text-grey-900">내 시간표 · 공강 찾기</h2>
              {catalog && (
                <span className="rounded-full bg-grey-100 px-2 py-0.5 text-[11.5px] font-medium text-grey-600">
                  {catalog.semesterLabel}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[12.5px] text-grey-500">
              수강 과목을 추가하거나 격자에서 빈 시간대를 드래그·선택해 바로 빈 강의실을 찾아보세요
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {viewMode === 'editor' && (
              <button
                type="button"
                onClick={() => {
                  setPastedImportFile(null);
                  setViewMode('import');
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1.5 text-[12.5px] font-semibold text-brand transition-colors hover:bg-brand hover:text-on-color"
              >
                <ImagePlus className="h-3.5 w-3.5" strokeWidth={2} />
                <span className="hidden sm:inline">캡처로 자동 등록</span>
                <span className="sm:hidden">캡처 등록</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="rounded-full p-1.5 text-grey-500 hover:bg-grey-100 hover:text-grey-800"
            >
              <X className="h-5 w-5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {viewMode === 'import' ? (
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
            onCancel={() => {
              setPastedImportFile(null);
              setViewMode('editor');
            }}
          />
        ) : (
          <>
            {/* Mobile Tab Switcher */}
            <div className="flex border-b border-grey-100 px-5 pt-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileTab('grid')}
                className={`flex-1 border-b-2 pb-2 text-[13.5px] font-semibold transition-colors ${
                  mobileTab === 'grid'
                    ? 'border-brand text-brand'
                    : 'border-transparent text-grey-500'
                }`}
              >
                시간표 격자
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('search')}
                className={`flex-1 border-b-2 pb-2 text-[13.5px] font-semibold transition-colors ${
                  mobileTab === 'search'
                    ? 'border-brand text-brand'
                    : 'border-transparent text-grey-500'
                }`}
              >
                과목 추가 · 목록 ({totalItemCount})
              </button>
            </div>

            {/* Body: 2-Column on Desktop */}
            <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
              {/* Left: Weekly Timetable Grid */}
              <div
                className={`min-h-0 flex-1 flex-col overflow-y-auto p-4 lg:flex lg:border-r lg:border-grey-100 ${
                  mobileTab === 'grid' ? 'flex' : 'hidden'
                }`}
              >
                {/* Day Header */}
                <div className="mb-1.5 flex pl-10">
                  {visibleDays.map((day) => (
                    <div
                      key={day}
                      className="flex-1 text-center text-[12.5px] font-semibold text-grey-700"
                    >
                      {DAY_LABELS[day]}
                    </div>
                  ))}
                </div>

                {/* Time Grid */}
                <div
                  ref={gridRef}
                  className="relative flex select-none rounded-[12px] border border-grey-200/80 bg-grey-50/40"
                  style={{ height: `${gridHeightPx}px` }}
                >
                  {/* Hour Labels */}
                  <div className="relative w-10 shrink-0 border-r border-grey-200/70 bg-white/60">
                    {hourTicks.slice(0, -1).map((m) => (
                      <div
                        key={m}
                        className="absolute right-1.5 text-[10.5px] font-medium text-grey-400"
                        style={{ top: `${minToTopPx(m) + 2}px` }}
                      >
                        {Math.floor(m / 60)}
                      </div>
                    ))}
                  </div>

                  {/* Day Columns */}
                  <div className="relative flex flex-1">
                    {/* Horizontal Hour Lines */}
                    {hourTicks.slice(1, -1).map((m) => (
                      <div
                        key={m}
                        className="pointer-events-none absolute inset-x-0 border-t border-grey-200/60"
                        style={{ top: `${minToTopPx(m)}px` }}
                      />
                    ))}

                    {visibleDays.map((day) => {
                      const dayBlocks = blocksByDay[day];
                      const dayGaps = gapsByDay[day];
                      const daySel = selection?.day === day ? selection : null;

                      return (
                        <div
                          key={day}
                          onPointerDown={(e) => handleColumnPointerDown(day, e)}
                          onPointerMove={(e) => handleColumnPointerMove(day, e)}
                          className="relative flex-1 cursor-crosshair border-l border-grey-200/60 first:border-l-0"
                        >
                          {/* Auto-detected Free Gaps */}
                          {dayGaps.map((gap) => {
                            const isBetween = gap.kind === 'BETWEEN_CLASSES';
                            return (
                              <button
                                key={gap.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectGap(gap);
                                  onClose();
                                }}
                                title={`${formatMinutes(gap.startMin)}~${formatMinutes(gap.endMin)} 빈 강의실 찾기`}
                                style={{
                                  top: `${minToTopPx(gap.startMin) + 2}px`,
                                  height: `${Math.max(20, minToHeightPx(gap.startMin, gap.endMin) - 4)}px`,
                                }}
                                className={`absolute inset-x-1 z-10 flex flex-col items-center justify-center overflow-hidden rounded-[8px] border border-dashed px-1 text-center transition-colors ${
                                  isBetween
                                    ? 'border-sage-border bg-sage-soft/75 text-sage hover:bg-sage-soft'
                                    : 'border-grey-300/80 bg-white/60 text-grey-500 hover:border-brand/50 hover:bg-brand-soft/40 hover:text-brand'
                                }`}
                              >
                                <span className="truncate text-[10.5px] font-semibold leading-tight">
                                  {isBetween
                                    ? `공강 ${formatDurationKo(gap.durationMin)}`
                                    : gap.kind === 'BEFORE_FIRST'
                                      ? '수업 전'
                                      : '수업 후'}
                                </span>
                                {gap.durationMin >= 60 && (
                                  <span className="mt-0.5 truncate text-[9.5px] opacity-85">
                                    빈 강의실 찾기
                                  </span>
                                )}
                              </button>
                            );
                          })}

                          {/* Drag / Tap Draft Selection */}
                          {daySel && (
                            <div
                              style={{
                                top: `${minToTopPx(daySel.startMin) + 1}px`,
                                height: `${Math.max(18, minToHeightPx(daySel.startMin, daySel.endMin) - 2)}px`,
                              }}
                              className="pointer-events-none absolute inset-x-1 z-20 flex items-center justify-center rounded-[8px] border-2 border-brand bg-brand-soft/85 px-1 text-center text-[10.5px] font-bold text-brand"
                            >
                              {formatMinutes(daySel.startMin)}~{formatMinutes(daySel.endMin)}
                            </div>
                          )}

                          {/* Registered Course & Custom Blocks */}
                          {dayBlocks.map((block) => {
                            const colorClass = BLOCK_COLORS[block.colorIndex % BLOCK_COLORS.length];
                            const heightPx = minToHeightPx(block.startMin, block.endMin);
                            return (
                              <div
                                key={block.key}
                                style={{
                                  top: `${minToTopPx(block.startMin) + 1}px`,
                                  height: `${Math.max(18, heightPx - 2)}px`,
                                }}
                                className={`group absolute inset-x-0.5 z-10 overflow-hidden rounded-[7px] border px-1.5 py-1 text-left ${colorClass}`}
                              >
                                <button
                                  type="button"
                                  aria-label={`${block.title} 삭제`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (block.kind === 'COURSE') onRemoveCourse(block.sourceId);
                                    else onRemoveCustomBlock(block.sourceId);
                                  }}
                                  className="absolute top-0.5 right-0.5 hidden rounded-full bg-white/80 p-0.5 text-grey-600 hover:text-vermilion group-hover:block"
                                >
                                  <X className="h-3 w-3" strokeWidth={2} />
                                </button>
                                <div className="truncate pr-3 text-[11px] font-bold leading-tight">
                                  {block.title}
                                </div>
                                {heightPx >= 32 && (
                                  <div className="mt-0.5 truncate text-[10px] opacity-85">
                                    {block.subtitle}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Draft Selection Action Bar */}
                {selection ? (
                  <div className="mt-3 rounded-[12px] border border-brand/30 bg-brand-soft/50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[13px] font-semibold text-grey-900">
                        선택 시간: {DAY_LABELS[selection.day]}요일{' '}
                        {formatMinutes(selection.startMin)}~{formatMinutes(selection.endMin)}{' '}
                        <span className="text-brand">
                          ({formatDurationKo(selection.endMin - selection.startMin)})
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-[11.5px]">
                        <button
                          type="button"
                          onClick={() => adjustSelectionStart(-30)}
                          className="rounded-md bg-white px-2 py-1 font-medium text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100"
                        >
                          시작 -30분
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustSelectionStart(30)}
                          className="rounded-md bg-white px-2 py-1 font-medium text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100"
                        >
                          +30분
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustSelectionEnd(-30)}
                          className="rounded-md bg-white px-2 py-1 font-medium text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100"
                        >
                          종료 -30분
                        </button>
                        <button
                          type="button"
                          onClick={() => adjustSelectionEnd(30)}
                          className="rounded-md bg-white px-2 py-1 font-medium text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100"
                        >
                          +30분
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelection(null);
                            setShowCustomForm(false);
                          }}
                          className="ml-1 p-1 text-grey-500 hover:text-grey-800"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {!showCustomForm ? (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleFindRoomsForSelection}
                          className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3.5 py-1.5 text-[12.5px] font-semibold text-on-color hover:bg-brand-hover"
                        >
                          <Sparkles className="h-3.5 w-3.5" strokeWidth={2} />이 시간 빈 강의실 찾기
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowCustomForm(true)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-grey-800 ring-1 ring-grey-200 hover:bg-grey-100"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                          개인 일정으로 채우기
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleSaveCustomBlock} className="mt-2.5 flex gap-2">
                        <input
                          type="text"
                          value={customTitle}
                          onChange={(e) => setCustomTitle(e.target.value)}
                          placeholder="일정 이름 (예: 알바, 동아리, 줌 수업)"
                          autoFocus
                          className="h-9 flex-1 rounded-[10px] border border-grey-200 bg-white px-3 text-[13px] text-grey-900 focus:border-brand focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="h-9 rounded-[10px] bg-grey-900 px-3.5 text-[12.5px] font-semibold text-white hover:opacity-90"
                        >
                          추가
                        </button>
                      </form>
                    )}
                  </div>
                ) : (
                  <p className="mt-2.5 text-[12px] text-grey-500">
                    빈 칸을 드래그(모바일은 탭)하면 원하는 시간대 빈 강의실 찾기나 개인 일정 추가가
                    가능해요.
                  </p>
                )}
              </div>

              {/* Right: Course Search & Selected List */}
              <div
                className={`min-h-0 flex-col lg:flex lg:w-[370px] lg:shrink-0 ${
                  mobileTab === 'search' ? 'flex flex-1' : 'hidden'
                }`}
              >
                {/* Search Input */}
                <div className="border-b border-grey-100 p-4">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-grey-400"
                      strokeWidth={1.75}
                    />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="과목명, 교수명, 학수번호, 수강번호(예: I009)"
                      className="h-10 w-full rounded-[10px] border border-grey-200 bg-grey-50 pr-8 pl-9 text-[13.5px] text-grey-900 placeholder:text-grey-400 focus:border-brand focus:bg-white focus:outline-none"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        aria-label="검색어 지우기"
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-grey-400 hover:text-grey-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Search Results or Selected Courses */}
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  {catalogLoading ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-grey-500">
                      <Loader2 className="h-4 w-4 animate-spin text-brand" />
                      개설 강좌 목록을 불러오는 중...
                    </div>
                  ) : catalogError ? (
                    <div className="flex items-start gap-2 rounded-[12px] bg-vermilion-soft p-3 text-[12.5px] text-vermilion">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{catalogError}</span>
                    </div>
                  ) : query.trim() ? (
                    searchResults.length === 0 ? (
                      <p className="py-8 text-center text-[13px] text-grey-500">
                        &ldquo;{query}&rdquo;에 해당하는 강좌가 없어요.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {searchResults.map((course) => {
                          const isAdded = addedCourseIds.has(course.id);
                          const conflicts = isAdded
                            ? []
                            : findConflictingBlocks(timetable, course.slots);
                          const hasConflict = conflicts.length > 0;

                          return (
                            <div
                              key={course.id}
                              className="rounded-[12px] border border-grey-200/80 bg-white p-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[13.5px] font-bold text-grey-900">
                                      {course.title}
                                    </span>
                                    {course.classNo && (
                                      <span className="text-[11.5px] text-grey-500">
                                        {course.classNo}분반
                                      </span>
                                    )}
                                    {course.tlsnNo && (
                                      <span className="rounded bg-grey-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-grey-700">
                                        {course.tlsnNo}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-0.5 text-[12px] text-grey-600">
                                    {[course.professor, course.department, course.courseCode]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                  <div className="mt-1 text-[11.5px] text-grey-500">
                                    {course.rawSchedule}
                                  </div>
                                  {hasConflict && (
                                    <div className="mt-1 text-[11px] font-medium text-ochre">
                                      &lsquo;{conflicts[0].title}&rsquo;과 시간 겹침
                                    </div>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  disabled={hasConflict}
                                  onClick={() =>
                                    isAdded ? onRemoveCourse(course.id) : onAddCourse(course)
                                  }
                                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                                    isAdded
                                      ? 'bg-sage-soft text-sage hover:brightness-95'
                                      : hasConflict
                                        ? 'cursor-not-allowed bg-grey-100 text-grey-400'
                                        : 'bg-brand-soft text-brand hover:bg-brand hover:text-on-color'
                                  }`}
                                >
                                  {isAdded ? (
                                    <>
                                      <Check className="h-3.5 w-3.5" strokeWidth={2} />
                                      담김
                                    </>
                                  ) : hasConflict ? (
                                    '시간 겹침'
                                  ) : (
                                    <>
                                      <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                                      담기
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : (
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-[13px] font-bold text-grey-800">
                          내 시간표 ({totalItemCount})
                        </h3>
                        {totalItemCount > 0 && (
                          <button
                            type="button"
                            onClick={onClearAll}
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-grey-500 hover:text-vermilion"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            전체 초기화
                          </button>
                        )}
                      </div>

                      {totalItemCount === 0 ? (
                        <div className="mt-6 rounded-[12px] border border-dashed border-grey-200 px-4 py-8 text-center">
                          <p className="text-[13px] font-medium text-grey-700">
                            아직 담긴 수업이 없어요
                          </p>
                          <p className="mt-1 text-[12px] text-grey-500">
                            위 검색창에서 과목명이나 수강번호(예: I009)를 검색해 추가해 보세요.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setPastedImportFile(null);
                              setViewMode('import');
                            }}
                            className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3.5 py-1.5 text-[12.5px] font-semibold text-brand hover:bg-brand hover:text-on-color"
                          >
                            <ImagePlus className="h-3.5 w-3.5" strokeWidth={2} />
                            에브리타임 캡처로 한 번에 불러오기
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2.5 space-y-2">
                          {timetable.courses.map((course) => (
                            <div
                              key={course.id}
                              className="flex items-start justify-between gap-2 rounded-[11px] border border-grey-200/80 bg-grey-50/70 px-3 py-2.5"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-[13px] font-semibold text-grey-900">
                                    {course.title}
                                  </span>
                                  {course.tlsnNo && (
                                    <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-grey-600 ring-1 ring-grey-200">
                                      {course.tlsnNo}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 truncate text-[11.5px] text-grey-500">
                                  {course.professor ? `${course.professor} · ` : ''}
                                  {course.rawSchedule}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => onRemoveCourse(course.id)}
                                aria-label={`${course.title} 제거`}
                                className="shrink-0 rounded-full p-1 text-grey-400 hover:bg-grey-200/70 hover:text-vermilion"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ))}

                          {timetable.customBlocks.map((block) => (
                            <div
                              key={block.id}
                              className="flex items-start justify-between gap-2 rounded-[11px] border border-grey-200/80 bg-grey-50/70 px-3 py-2.5"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-[13px] font-semibold text-grey-900">
                                    {block.title}
                                  </span>
                                  <span className="shrink-0 rounded bg-grey-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-grey-700">
                                    개인
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11.5px] text-grey-500">
                                  {DAY_LABELS[block.day]}요일 {formatMinutes(block.startMin)}~
                                  {formatMinutes(block.endMin)}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => onRemoveCustomBlock(block.id)}
                                aria-label={`${block.title} 제거`}
                                className="shrink-0 rounded-full p-1 text-grey-400 hover:bg-grey-200/70 hover:text-vermilion"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
