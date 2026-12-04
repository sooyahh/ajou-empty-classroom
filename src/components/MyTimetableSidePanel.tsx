import { useMemo, type RefObject } from 'react';
import { AlertCircle, Check, Loader2, Search, X } from 'lucide-react';
import {
  DAY_LABELS,
  type CourseSection,
  type CoursesDataset,
  type DayKey,
  type MyTimetableState,
} from '../types/timetable';
import { formatMinutes } from '../lib/availability';
import { findConflictingBlocks, searchCourses } from '../lib/myTimetable';
import { COURSE_DOTS, withAndParticle } from '../lib/timetableGrid';

const formatSlots = (slots: readonly { day: DayKey; startMin: number }[]) =>
  slots.map((s) => `${DAY_LABELS[s.day]} ${formatMinutes(s.startMin)}`).join(', ');

interface MyCourseListProps {
  timetable: MyTimetableState;
  courseColorIndex: Map<string, number>;
  onRemoveCourse: (courseId: string) => void;
  onRemoveCustomBlock: (blockId: string) => void;
  onClearAll: () => void;
}

/** 담은 과목 목록 (과목 + 개인 일정) */
export function MyCourseList({
  timetable,
  courseColorIndex,
  onRemoveCourse,
  onRemoveCustomBlock,
  onClearAll,
}: MyCourseListProps) {
  const totalItemCount = timetable.courses.length + timetable.customBlocks.length;

  return (
    <section className="rounded-[20px] glass-card p-4">
      <div className="flex items-baseline justify-between">
        <h3 className="text-[15px] font-extrabold text-grey-900">
          담은 과목 <span className="ml-0.5 text-grey-400">{totalItemCount}</span>
        </h3>
        {totalItemCount > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-[12.5px] font-medium text-grey-500 hover:text-vermilion"
          >
            모두 비우기
          </button>
        )}
      </div>

      {totalItemCount === 0 ? (
        <div className="py-5">
          <p className="text-[14px] font-semibold text-grey-800">아직 담은 과목이 없어요</p>
          <p className="mt-1 text-[13px] leading-relaxed text-grey-600">
            아래에서 과목을 검색하거나, 에브리타임 시간표 캡처를 올리면 한 번에 담을 수 있어요.
          </p>
        </div>
      ) : (
        <ul className="mt-1">
          {timetable.courses.map((course) => {
            const room = course.slots.find((s) => s.roomShortCode)?.roomShortCode;
            return (
              <li
                key={course.id}
                className="flex items-center gap-2.5 border-t border-grey-200/50 py-2.5 first:border-t-0"
              >
                <i
                  className={`h-2 w-2 shrink-0 rounded-full ${COURSE_DOTS[courseColorIndex.get(course.id) ?? 0]}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-bold text-grey-900">{course.title}</p>
                  <p className="truncate text-[12px] text-grey-500">
                    {[formatSlots(course.slots), room, course.professor]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveCourse(course.id)}
                  aria-label={`${course.title} 빼기`}
                  className="shrink-0 rounded-full p-1.5 text-grey-400 hover:bg-white hover:text-vermilion"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            );
          })}
          {timetable.customBlocks.map((block) => (
            <li
              key={block.id}
              className="flex items-center gap-2.5 border-t border-grey-200/50 py-2.5 first:border-t-0"
            >
              <i className="h-2 w-2 shrink-0 rounded-full bg-grey-400" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-bold text-grey-900">{block.title}</p>
                <p className="text-[12px] text-grey-500">
                  개인 일정 · {DAY_LABELS[block.day]} {formatMinutes(block.startMin)}~
                  {formatMinutes(block.endMin)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRemoveCustomBlock(block.id)}
                aria-label={`${block.title} 빼기`}
                className="shrink-0 rounded-full p-1.5 text-grey-400 hover:bg-white hover:text-vermilion"
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface CourseSearchProps {
  timetable: MyTimetableState;
  catalog: CoursesDataset | null;
  catalogLoading: boolean;
  catalogError: string | null;
  query: string;
  onQueryChange: (query: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onAddCourse: (course: CourseSection) => void;
  onRemoveCourse: (courseId: string) => void;
}

/** 과목 빠르게 추가: 개설 강좌 검색 + 담기/빼기 (시간 겹침 안내 포함) */
export function CourseSearch({
  timetable,
  catalog,
  catalogLoading,
  catalogError,
  query,
  onQueryChange,
  searchInputRef,
  onAddCourse,
  onRemoveCourse,
}: CourseSearchProps) {
  const addedCourseIds = useMemo(
    () => new Set(timetable.courses.map((c) => c.id)),
    [timetable.courses],
  );

  const searchResults = useMemo(() => {
    if (!catalog) return [];
    return searchCourses(catalog.courses, query, 35);
  }, [catalog, query]);

  return (
    <section className="rounded-[20px] glass-card p-4">
      <h3 className="text-[15px] font-extrabold text-grey-900">과목 빠르게 추가</h3>
      <div className="relative mt-2.5">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-grey-500"
          strokeWidth={2}
        />
        <input
          ref={searchInputRef}
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="과목명, 교수명, 수강번호(I009)"
          className="glass-well h-11 w-full rounded-[12px] pr-9 pl-10 text-[14px] text-grey-900 placeholder:text-grey-500 focus:bg-white/95 focus:ring-2 focus:ring-brand-border focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            aria-label="검색어 지우기"
            className="absolute top-1/2 right-3 -translate-y-1/2 text-grey-400 hover:text-grey-700"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-2">
        {catalogLoading ? (
          <p className="flex items-center gap-2 py-5 text-[13px] text-grey-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand" />
            개설 강좌 목록을 불러오는 중이에요
          </p>
        ) : catalogError ? (
          <p className="mt-3 flex items-start gap-2 rounded-[12px] bg-vermilion-soft p-3 text-[13px] text-vermilion">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {catalogError}
          </p>
        ) : !query.trim() ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {['자료구조', '미적분학', '영어', '프로그래밍'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => onQueryChange(sample)}
                className="rounded-full bg-white/75 px-3 py-1 text-[12px] font-semibold text-grey-600 ring-1 ring-white/90 hover:bg-white hover:text-grey-900"
              >
                예: {sample}
              </button>
            ))}
          </div>
        ) : searchResults.length === 0 ? (
          <p className="py-6 text-[13.5px] text-grey-500">
            &lsquo;{query}&rsquo;에 맞는 강좌가 없어요.
          </p>
        ) : (
          <ul>
            {searchResults.map((course) => {
              const isAdded = addedCourseIds.has(course.id);
              const conflicts = isAdded ? [] : findConflictingBlocks(timetable, course.slots);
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
                    onClick={() => (isAdded ? onRemoveCourse(course.id) : onAddCourse(course))}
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
  );
}
