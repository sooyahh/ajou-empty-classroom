import { useCallback, useEffect, useState } from 'react';
import type {
  CourseSection,
  CoursesDataset,
  CustomTimeBlock,
  MyFreeGap,
  MyTimetableState,
} from '../types/timetable';
import {
  createEmptyMyTimetable,
  loadMyTimetable,
  saveMyTimetable,
  syncMyTimetableWithCatalog,
} from '../lib/myTimetable';

/**
 * 내 시간표(담은 과목·직접 넣은 일정)와 그 추가/삭제/가져오기 동작.
 * 시간표를 비우거나 통째로 바꾸면 선택했던 공강도 함께 해제합니다.
 */
export function useMyTimetable(
  semesterCode: string | undefined,
  setActiveGap: (gap: MyFreeGap | null) => void,
) {
  const [myTimetable, setMyTimetable] = useState<MyTimetableState>(() => loadMyTimetable());

  // Persist my timetable
  useEffect(() => {
    saveMyTimetable(myTimetable);
  }, [myTimetable]);

  const handleAddCourse = useCallback(
    (course: CourseSection) => {
      setMyTimetable((prev) => {
        if (prev.courses.some((c) => c.id === course.id)) return prev;
        return {
          ...prev,
          semesterCode: semesterCode ?? prev.semesterCode,
          courses: [...prev.courses, course],
        };
      });
    },
    [semesterCode],
  );

  const handleRemoveCourse = useCallback((courseId: string) => {
    setMyTimetable((prev) => ({
      ...prev,
      courses: prev.courses.filter((c) => c.id !== courseId),
    }));
  }, []);

  const handleAddCustomBlock = useCallback(
    (block: CustomTimeBlock) => {
      setMyTimetable((prev) => ({
        ...prev,
        semesterCode: semesterCode ?? prev.semesterCode,
        customBlocks: [...prev.customBlocks, block],
      }));
    },
    [semesterCode],
  );

  const handleRemoveCustomBlock = useCallback((blockId: string) => {
    setMyTimetable((prev) => ({
      ...prev,
      customBlocks: prev.customBlocks.filter((b) => b.id !== blockId),
    }));
  }, []);

  const handleClearMyTimetable = useCallback(() => {
    setMyTimetable(createEmptyMyTimetable(semesterCode ?? ''));
    setActiveGap(null);
  }, [semesterCode, setActiveGap]);

  const handleApplyImportedTimetable = useCallback(
    (courses: CourseSection[], customBlocks: CustomTimeBlock[], mode: 'replace' | 'merge') => {
      setMyTimetable((prev) => {
        const nextSemesterCode = semesterCode ?? prev.semesterCode;
        if (mode === 'replace') {
          return { semesterCode: nextSemesterCode, courses, customBlocks };
        }
        const existingCourseIds = new Set(prev.courses.map((c) => c.id));
        const nextCourses = [
          ...prev.courses,
          ...courses.filter((c) => !existingCourseIds.has(c.id)),
        ];
        const existingCustomKeys = new Set(
          prev.customBlocks.map((b) => `${b.day}-${b.startMin}-${b.endMin}-${b.title}`),
        );
        const nextCustom = [
          ...prev.customBlocks,
          ...customBlocks.filter(
            (b) => !existingCustomKeys.has(`${b.day}-${b.startMin}-${b.endMin}-${b.title}`),
          ),
        ];
        return { semesterCode: nextSemesterCode, courses: nextCourses, customBlocks: nextCustom };
      });
      if (mode === 'replace') {
        setActiveGap(null);
      }
    },
    [semesterCode, setActiveGap],
  );

  const handleSyncCatalog = useCallback((catalog: CoursesDataset) => {
    setMyTimetable((prev) => syncMyTimetableWithCatalog(prev, catalog));
  }, []);

  return {
    myTimetable,
    handleAddCourse,
    handleRemoveCourse,
    handleAddCustomBlock,
    handleRemoveCustomBlock,
    handleClearMyTimetable,
    handleApplyImportedTimetable,
    handleSyncCatalog,
  };
}
