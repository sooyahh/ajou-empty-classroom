import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AlertCircle, ArrowLeft, Camera, Check, Loader2, Search, X } from 'lucide-react';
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
  /** 그 시간대에 비어 있는 강의실 수 (공강 칸에 표시) */
  getGapRoomStats?: (
    day: DayKey,
    startMin: number,
    endMin: number,
  ) => { free: number; total: number } | null;
  onClose: () => void;
}

const WEEKDAYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
const PIXELS_PER_HOUR = 60;
const SNAP_MIN = 30;

// 수업 블록: CTA 파랑 계열 5단계 (index.css 의 --color-course-* 토큰, 다크 모드 대응)
const COURSE_TONES = [
  'bg-course-1-bg text-course-1-ink',
  'bg-course-2-bg text-course-2-ink',
  'bg-course-3-bg text-course-3-ink',
  'bg-course-4-bg text-course-4-ink',
  'bg-course-5-bg text-course-5-ink',
] as const;
const COURSE_ACCENTS = [
  'var(--color-course-1-bar)',
  'var(--color-course-2-bar)',
  'var(--color-course-3-bar)',
  'var(--color-course-4-bar)',
  'var(--color-course-5-bar)',
] as const;
const COURSE_DOTS = [
  'bg-course-1-bar',
  'bg-course-2-bar',
  'bg-course-3-bar',
  'bg-course-4-bar',
  'bg-course-5-bar',
] as const;
const CUSTOM_TONE = 'bg-grey-100 text-grey-700';
const CUSTOM_ACCENT = 'var(--color-grey-400)';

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

/** 좁은 공강 칸용 짧은 시간 표기 (예: 4h 45m) */
function formatDurationCompact(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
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
  getGapRoomStats,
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
  const searchInputRef = useRef<HTMLInputElement | null>(null);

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
      // 등록된 모든 수업·개인일정 종료 시각을 반드시 포함 (정각이면 그대로, 아니면 다음 정각)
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

  // pt-2(8px) 보정: 절대 좌표를 본문 상단 여백만큼 내려 첫 시간 라벨이 잘리지 않게 함
  const minToTopPx = (min: number) => ((min - gridStartMin) / 60) * PIXELS_PER_HOUR + 8;
  const minToHeightPx = (start: number, end: number) =>
    Math.max(16, ((end - start) / 60) * PIXELS_PER_HOUR);

  const totalItemCount = timetable.courses.length + timetable.customBlocks.length;
  const totalCredits = timetable.courses.reduce((sum, c) => sum + (c.credits ?? 0), 0);
  const nowInfo = useNowInfo();
  const openImport = () => {
    setPastedImportFile(null);
    setViewMode('import');
  };
  const courseColorIndex = useMemo(() => {
    const map = new Map<string, number>();
    timetable.courses.forEach((c, i) => map.set(c.id, i % COURSE_TONES.length));
    return map;
  }, [timetable.courses]);

  const formatSlots = (slots: readonly { day: DayKey; startMin: number }[]) =>
    slots.map((s) => `${DAY_LABELS[s.day]} ${formatMinutes(s.startMin)}`).join(', ');

  return (
    <div
      className="animate-overlay fixed inset-0 z-50 flex items-end justify-center bg-scrim/35 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="내 시간표"
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet flex h-[94dvh] w-full max-w-[1180px] flex-col overflow-hidden rounded-t-[20px] bg-white shadow-2xl sm:h-[min(88vh,860px)] sm:rounded-[20px]"
      >
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-grey-100 px-5 py-4 sm:px-6">
          {viewMode === 'import' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setPastedImportFile(null);
                  setViewMode('editor');
                }}
                className="inline-flex items-center gap-1 text-[14px] font-semibold text-grey-600 hover:text-grey-900"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={2} />
                시간표
              </button>
              <h2 className="text-[19px] font-extrabold tracking-tight text-grey-900">
                캡처로 불러오기
              </h2>
            </>
          ) : (
            <div className="flex min-w-0 items-baseline gap-2.5">
              <h2 className="shrink-0 text-[19px] font-extrabold tracking-tight text-grey-900 sm:text-[21px]">
                내 시간표
              </h2>
              <p className="truncate text-[13.5px] text-grey-500">
                {catalog ? `${catalog.semesterLabel} · ` : ''}
                <b className="font-semibold text-grey-700">
                  {timetable.courses.length}과목
                  {totalCredits > 0 ? ` ${totalCredits}학점` : ''}
                </b>
              </p>
            </div>
          )}
          <span className="flex-1" />
          {viewMode === 'editor' && (
            <button
              type="button"
              onClick={openImport}
              className="hidden h-9 items-center gap-1.5 rounded-[10px] bg-brand-soft px-3.5 text-[14px] font-bold text-brand transition-colors hover:bg-brand-border sm:inline-flex"
            >
              <Camera className="h-4 w-4" strokeWidth={2} />
              에타 캡처로 불러오기
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-9 w-9 items-center justify-center rounded-[10px] text-grey-500 hover:bg-grey-100 hover:text-grey-900"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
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
          />
        ) : (
          <>
            {/* Mobile Tabs */}
            <div className="px-5 pt-3 lg:hidden">
              <div className="flex rounded-[12px] bg-grey-100 p-1">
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
                    className={`h-9 flex-1 rounded-[9px] text-[14px] font-semibold transition-colors ${
                      mobileTab === tab
                        ? 'bg-white text-grey-900 shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                        : 'text-grey-500'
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
                className={`min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4 sm:px-5 lg:flex ${
                  mobileTab === 'grid' ? 'flex' : 'hidden'
                }`}
              >
                {/* Day Header — sticky(스크롤 상단 밀착). 상단 여백은 헤더 안에 두어 틈으로 본문이 비치지 않게 함 */}
                <div className="timetable-day-header-sticky -mx-3 mb-2 px-3 pt-3 pb-2 sm:-mx-5 sm:px-5">
                  <div
                    className="timetable-week-grid"
                    style={{ '--timetable-day-count': visibleDays.length } as CSSProperties}
                  >
                    <div aria-hidden="true" />
                    {visibleDays.map((day) => (
                      <div
                        key={day}
                        className={`min-w-0 max-w-full overflow-hidden text-center text-[13px] font-semibold ${
                          day === nowInfo.day ? 'text-brand' : 'text-grey-500'
                        }`}
                      >
                        {DAY_LABELS[day]}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Time Grid — 좌표 +8px·높이 +8px로 첫 시간 라벨이 상단에 온전히 보이게 */}
                <div
                  ref={gridRef}
                  className="timetable-week-grid relative shrink-0 overflow-hidden select-none"
                  style={
                    {
                      height: `${gridHeightPx + 8}px`,
                      '--timetable-day-count': visibleDays.length,
                    } as CSSProperties
                  }
                >
                  {/* Hour Labels — 첫 '9'가 sticky/overflow에 잘리지 않도록 상단 보정 */}
                  <div className="relative min-w-0">
                    {hourTicks.slice(0, -1).map((m) => (
                      <div
                        key={m}
                        className="absolute left-0 text-[11px] font-medium text-grey-400"
                        style={{
                          top: `${Math.max(2, minToTopPx(m) - 6)}px`,
                        }}
                      >
                        {Math.floor(m / 60)}
                      </div>
                    ))}
                  </div>

                  {/* Day Columns — CSS grid 자식으로 헤더와 동일 폭 */}
                  {visibleDays.map((day) => {
                    const dayBlocks = blocksByDay[day];
                    const dayGaps = gapsByDay[day];
                    const daySel = selection?.day === day ? selection : null;
                    const isToday = day === nowInfo.day;
                    const showNow =
                      isToday && nowInfo.min > gridStartMin && nowInfo.min < gridEndMin;

                    return (
                      <div
                        key={day}
                        onPointerDown={(e) => handleColumnPointerDown(day, e)}
                        onPointerMove={(e) => handleColumnPointerMove(day, e)}
                        className={`relative min-w-0 max-w-full cursor-crosshair overflow-hidden border-l border-grey-100 ${
                          isToday ? 'bg-brand-soft/35' : ''
                        }`}
                      >
                        {hourTicks.slice(0, -1).map((m) => (
                          <div
                            key={m}
                            className="pointer-events-none absolute inset-x-0 border-t border-grey-100"
                            style={{ top: `${minToTopPx(m)}px` }}
                          />
                        ))}

                        {/* Free Gaps */}
                        {dayGaps.map((gap) => {
                          const isBetween = gap.kind === 'BETWEEN_CLASSES';
                          const heightPx = minToHeightPx(gap.startMin, gap.endMin) - 6;
                          const stats =
                            isBetween && getGapRoomStats
                              ? getGapRoomStats(gap.day, gap.startMin, gap.endMin)
                              : null;

                          // 수업 전/후: 클릭 없음 · 점선 없음 · 연한 텍스트만
                          if (!isBetween) {
                            return (
                              <div
                                key={gap.id}
                                aria-hidden="true"
                                style={{
                                  top: `${minToTopPx(gap.startMin) + 3}px`,
                                  height: `${Math.max(16, heightPx)}px`,
                                }}
                                className="pointer-events-none absolute inset-x-1 z-0 flex items-start overflow-hidden px-1 pt-0.5"
                              >
                                <span className="text-[10px] leading-tight font-medium text-grey-300">
                                  {gap.kind === 'BEFORE_FIRST' ? '수업 전' : '수업 후'}
                                </span>
                              </div>
                            );
                          }

                          return (
                            <button
                              key={gap.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectGap(gap);
                                onClose();
                              }}
                              title={`${DAY_LABELS[gap.day]} ${formatMinutes(gap.startMin)}~${formatMinutes(gap.endMin)} 빈 강의실 보기`}
                              style={{
                                top: `${minToTopPx(gap.startMin) + 3}px`,
                                height: `${Math.max(20, heightPx)}px`,
                              }}
                              className="absolute inset-x-1 z-10 flex min-w-0 max-w-full flex-col justify-center gap-0.5 overflow-hidden rounded-[8px] border-[1.5px] border-dashed border-sage-border bg-white px-1.5 py-1 text-left transition-colors hover:border-sage hover:bg-sage-soft/60"
                            >
                              <span className="text-[11px] leading-tight font-semibold text-grey-600">
                                공강
                              </span>
                              <span className="tabular-nums text-[10.5px] leading-tight text-grey-500">
                                {formatDurationCompact(gap.durationMin)}
                              </span>
                              {stats && heightPx >= 44 && (
                                <span className="tabular-nums text-[10.5px] leading-tight font-extrabold text-sage">
                                  {stats.free}곳
                                </span>
                              )}
                            </button>
                          );
                        })}

                        {/* Draft Selection — 두 줄 시간 + 불투명 배경으로 수업 후 라벨 가림 */}
                        {daySel && (
                          <div
                            style={{
                              top: `${minToTopPx(daySel.startMin) + 1}px`,
                              height: `${Math.max(18, minToHeightPx(daySel.startMin, daySel.endMin) - 2)}px`,
                              left: 4,
                              right: 4,
                            }}
                            className="timetable-selection-box"
                          >
                            <span>
                              <span className="tabular-nums">{formatMinutes(daySel.startMin)}</span>
                              <span className="tabular-nums">~{formatMinutes(daySel.endMin)}</span>
                            </span>
                          </div>
                        )}

                        {/* Course & Custom Blocks */}
                        {dayBlocks.map((block) => {
                          const colorIdx = courseColorIndex.get(block.sourceId) ?? 0;
                          const tone =
                            block.kind === 'COURSE' ? COURSE_TONES[colorIdx] : CUSTOM_TONE;
                          const accent =
                            block.kind === 'COURSE' ? COURSE_ACCENTS[colorIdx] : CUSTOM_ACCENT;
                          const heightPx = minToHeightPx(block.startMin, block.endMin);
                          const titleClamp = heightPx < 48 ? 'line-clamp-2' : 'line-clamp-3';
                          return (
                            <div
                              key={block.key}
                              style={
                                {
                                  top: `${minToTopPx(block.startMin) + 1}px`,
                                  height: `${Math.max(18, heightPx - 2)}px`,
                                  '--course-accent': accent,
                                } as CSSProperties
                              }
                              className={`timetable-course-card group absolute inset-x-0.5 z-10 py-1 pr-[3px] pl-2 text-left ${tone}`}
                            >
                              <span className="timetable-course-bar" aria-hidden="true" />
                              <button
                                type="button"
                                aria-label={`${block.title} 빼기`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (block.kind === 'COURSE') onRemoveCourse(block.sourceId);
                                  else onRemoveCustomBlock(block.sourceId);
                                }}
                                className="absolute top-1 right-0.5 z-10 hidden rounded-full bg-white/85 p-0.5 text-grey-600 hover:text-vermilion group-hover:block"
                              >
                                <X className="h-3 w-3" strokeWidth={2} />
                              </button>
                              <div className={`timetable-course-title ${titleClamp} pr-0.5`}>
                                {block.title}
                              </div>
                              {heightPx >= 52 && (
                                <div className="mt-0.5 hidden truncate text-[10.5px] opacity-75 sm:block">
                                  {block.roomShortCode ?? block.subtitle}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {showNow && (
                          <div
                            className="pointer-events-none absolute inset-x-0 z-30 h-0.5 bg-grey-900"
                            style={{ top: `${minToTopPx(nowInfo.min)}px` }}
                          >
                            <span className="absolute -top-[3px] -left-1 h-2 w-2 rounded-full bg-grey-900" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Selection Action Bar / Legend */}
                {selection ? (
                  <div className="mt-3 rounded-[14px] bg-grey-50 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[14px] font-bold text-grey-900">
                        {DAY_LABELS[selection.day]}요일 {formatMinutes(selection.startMin)}~
                        {formatMinutes(selection.endMin)}
                        <span className="ml-1.5 font-medium text-grey-500">
                          {formatDurationKo(selection.endMin - selection.startMin)}
                        </span>
                      </p>
                      <div className="flex items-center gap-1 text-[12px] text-grey-600">
                        <span className="mr-0.5">시작</span>
                        <StepButton onClick={() => adjustSelectionStart(-30)}>−30분</StepButton>
                        <StepButton onClick={() => adjustSelectionStart(30)}>+30분</StepButton>
                        <span className="mr-0.5 ml-2">끝</span>
                        <StepButton onClick={() => adjustSelectionEnd(-30)}>−30분</StepButton>
                        <StepButton onClick={() => adjustSelectionEnd(30)}>+30분</StepButton>
                        <button
                          type="button"
                          aria-label="선택 취소"
                          onClick={() => {
                            setSelection(null);
                            setShowCustomForm(false);
                          }}
                          className="ml-1 rounded-full p-1 text-grey-400 hover:bg-grey-200 hover:text-grey-800"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {!showCustomForm ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleFindRoomsForSelection}
                          className="h-9 rounded-[10px] bg-brand px-3.5 text-[13.5px] font-bold text-on-color hover:bg-brand-hover"
                        >
                          이 시간 빈 강의실 보기
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowCustomForm(true)}
                          className="h-9 rounded-[10px] bg-white px-3.5 text-[13.5px] font-semibold text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100"
                        >
                          개인 일정으로 채우기
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleSaveCustomBlock} className="mt-3 flex gap-2">
                        <input
                          type="text"
                          value={customTitle}
                          onChange={(e) => setCustomTitle(e.target.value)}
                          placeholder="알바, 동아리, 온라인 수업"
                          autoFocus
                          className="h-9 flex-1 rounded-[10px] border border-grey-200 bg-white px-3 text-[13.5px] text-grey-900 focus:border-brand focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="h-9 rounded-[10px] bg-brand px-4 text-[13.5px] font-bold text-on-color hover:bg-brand-hover"
                        >
                          추가
                        </button>
                      </form>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-grey-500">
                    <span className="inline-flex items-center gap-1.5">
                      <i
                        className="timetable-course-card relative inline-block h-3 w-3 bg-course-1-bg"
                        style={{ '--course-accent': 'var(--color-course-1-bar)' } as CSSProperties}
                      >
                        <span className="timetable-course-bar" aria-hidden="true" />
                      </i>
                      수업
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <i className="h-3 w-3 rounded-[3px] border-[1.5px] border-dashed border-sage-border bg-white" />
                      공강 · 누르면 그 시간 빈 강의실
                    </span>
                    <span>빈 칸을 끌어서(모바일은 탭) 개인 일정 추가</span>
                  </div>
                )}
              </div>

              {/* Right: My Courses + Add Course */}
              <div
                className={`min-h-0 flex-col overflow-y-auto lg:flex lg:w-[380px] lg:shrink-0 lg:border-l lg:border-grey-100 ${
                  mobileTab === 'search' ? 'flex flex-1' : 'hidden'
                }`}
              >
                <section className="px-5 pt-4 pb-2">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-[15px] font-extrabold text-grey-900">
                      담은 과목 <span className="ml-0.5 text-grey-400">{totalItemCount}</span>
                    </h3>
                    {totalItemCount > 0 && (
                      <button
                        type="button"
                        onClick={onClearAll}
                        className="text-[12.5px] font-medium text-grey-400 hover:text-vermilion"
                      >
                        모두 비우기
                      </button>
                    )}
                  </div>

                  {totalItemCount === 0 ? (
                    <div className="py-6">
                      <p className="text-[14px] font-semibold text-grey-800">
                        아직 담은 과목이 없어요
                      </p>
                      <p className="mt-1 text-[13px] leading-relaxed text-grey-500">
                        아래에서 과목을 검색하거나, 에브리타임 시간표 캡처를 올리면 한 번에 담을 수
                        있어요.
                      </p>
                      <button
                        type="button"
                        onClick={openImport}
                        className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-soft px-3.5 text-[13.5px] font-bold text-brand hover:bg-brand-border"
                      >
                        <Camera className="h-4 w-4" strokeWidth={2} />
                        에타 캡처로 불러오기
                      </button>
                    </div>
                  ) : (
                    <ul className="mt-1">
                      {timetable.courses.map((course) => {
                        const room = course.slots.find((s) => s.roomShortCode)?.roomShortCode;
                        return (
                          <li
                            key={course.id}
                            className="flex items-center gap-2.5 border-t border-grey-100 py-2.5 first:border-t-0"
                          >
                            <i
                              className={`h-2 w-2 shrink-0 rounded-full ${COURSE_DOTS[courseColorIndex.get(course.id) ?? 0]}`}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[14.5px] font-bold text-grey-900">
                                {course.title}
                              </p>
                              <p className="truncate text-[12.5px] text-grey-500">
                                {[formatSlots(course.slots), room, course.professor]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveCourse(course.id)}
                              aria-label={`${course.title} 빼기`}
                              className="shrink-0 rounded-full p-1.5 text-grey-300 hover:bg-grey-100 hover:text-grey-700"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </li>
                        );
                      })}
                      {timetable.customBlocks.map((block) => (
                        <li
                          key={block.id}
                          className="flex items-center gap-2.5 border-t border-grey-100 py-2.5 first:border-t-0"
                        >
                          <i className="h-2 w-2 shrink-0 rounded-full bg-grey-300" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14.5px] font-bold text-grey-900">
                              {block.title}
                            </p>
                            <p className="text-[12.5px] text-grey-500">
                              개인 일정 · {DAY_LABELS[block.day]} {formatMinutes(block.startMin)}~
                              {formatMinutes(block.endMin)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveCustomBlock(block.id)}
                            aria-label={`${block.title} 빼기`}
                            className="shrink-0 rounded-full p-1.5 text-grey-300 hover:bg-grey-100 hover:text-grey-700"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <div className="h-2 shrink-0 bg-grey-50" />

                <section className="px-5 pt-4 pb-6">
                  <h3 className="text-[15px] font-extrabold text-grey-900">과목 추가</h3>
                  <div className="relative mt-3">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-grey-400"
                      strokeWidth={2}
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="과목명, 교수명, 수강번호(I009)"
                      className="h-11 w-full rounded-[12px] bg-grey-100 pr-9 pl-10 text-[14.5px] text-grey-900 placeholder:text-grey-400 focus:bg-white focus:ring-2 focus:ring-brand-border focus:outline-none"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        aria-label="검색어 지우기"
                        className="absolute top-1/2 right-3 -translate-y-1/2 text-grey-400 hover:text-grey-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="mt-1">
                    {catalogLoading ? (
                      <p className="flex items-center gap-2 py-6 text-[13px] text-grey-500">
                        <Loader2 className="h-4 w-4 animate-spin text-brand" />
                        개설 강좌 목록을 불러오는 중이에요
                      </p>
                    ) : catalogError ? (
                      <p className="mt-3 flex items-start gap-2 rounded-[12px] bg-vermilion-soft p-3 text-[13px] text-vermilion">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        {catalogError}
                      </p>
                    ) : !query.trim() ? null : searchResults.length === 0 ? (
                      <p className="py-6 text-[13.5px] text-grey-500">
                        &lsquo;{query}&rsquo;에 맞는 강좌가 없어요.
                      </p>
                    ) : (
                      <ul>
                        {searchResults.map((course) => {
                          const isAdded = addedCourseIds.has(course.id);
                          const conflicts = isAdded
                            ? []
                            : findConflictingBlocks(timetable, course.slots);
                          const conflict = conflicts[0];
                          const room = course.slots.find((s) => s.roomShortCode)?.roomShortCode;
                          return (
                            <li
                              key={course.id}
                              className="flex items-start gap-3 border-t border-grey-100 py-3 first:border-t-0"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-[14.5px] font-bold text-grey-900">
                                  {course.title}
                                  <span className="ml-1.5 text-[12.5px] font-medium text-grey-400">
                                    {course.tlsnNo}
                                    {course.classNo ? ` · ${course.classNo}분반` : ''}
                                  </span>
                                </p>
                                <p className="mt-0.5 text-[12.5px] text-grey-500">
                                  {[
                                    course.slots.length
                                      ? course.slots
                                          .map(
                                            (s) =>
                                              `${DAY_LABELS[s.day]} ${formatMinutes(s.startMin)}–${formatMinutes(s.endMin)}`,
                                          )
                                          .join(', ')
                                      : course.rawSchedule,
                                    room,
                                    course.professor,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                                {conflict && (
                                  <p className="mt-1 text-[12.5px] font-semibold text-ochre">
                                    {DAY_LABELS[conflict.day]} {formatMinutes(conflict.startMin)}{' '}
                                    {withAndParticle(conflict.title)} 시간이 겹쳐요
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={!!conflict}
                                onClick={() =>
                                  isAdded ? onRemoveCourse(course.id) : onAddCourse(course)
                                }
                                className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-[8px] px-3 text-[13px] font-bold transition-colors ${
                                  isAdded
                                    ? 'bg-brand-soft text-brand hover:bg-brand-border'
                                    : conflict
                                      ? 'cursor-not-allowed bg-grey-100 text-grey-400'
                                      : 'bg-brand text-on-color hover:bg-brand-hover'
                                }`}
                              >
                                {isAdded ? (
                                  <>
                                    <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                                    담김
                                  </>
                                ) : (
                                  '추가'
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </section>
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

function StepButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-7 rounded-[7px] bg-white px-2 font-semibold text-grey-700 ring-1 ring-grey-200 hover:bg-grey-100"
    >
      {children}
    </button>
  );
}

/** '자료구조와' / '계산복잡도이론과' — 마지막 글자 받침에 맞춰 와·과를 붙인다. */
function withAndParticle(word: string): string {
  const code = word.charCodeAt(word.length - 1);
  const isHangul = code >= 0xac00 && code <= 0xd7a3;
  const hasFinal = isHangul && (code - 0xac00) % 28 !== 0;
  return `${word}${hasFinal ? '과' : '와'}`;
}

const DAY_BY_INDEX: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** 오늘 요일과 현재 시각(분). 1분마다 갱신해 격자의 '지금' 선을 움직인다. */
function useNowInfo(): { day: DayKey; min: number } {
  const read = () => {
    const d = new Date();
    return { day: DAY_BY_INDEX[d.getDay()], min: d.getHours() * 60 + d.getMinutes() };
  };
  const [now, setNow] = useState(read);
  useEffect(() => {
    const t = window.setInterval(() => setNow(read()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}
