import { useEffect, useState } from 'react';
import type { CoursesDataset } from '../types/timetable';

// 창을 닫았다 다시 열어도 강좌 목록을 다시 내려받지 않도록 한 번만 불러 둡니다.
let cachedCoursesCatalog: CoursesDataset | null = null;

/** 개설 강좌 목록(ajou-courses.json). 불러오면 onSyncCatalog로 내 시간표의 과목 정보도 맞춥니다. */
export function useCoursesCatalog(onSyncCatalog: (catalog: CoursesDataset) => void) {
  const [catalog, setCatalog] = useState<CoursesDataset | null>(cachedCoursesCatalog);
  const [catalogLoading, setCatalogLoading] = useState(!cachedCoursesCatalog);
  const [catalogError, setCatalogError] = useState<string | null>(null);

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

  return { catalog, catalogLoading, catalogError };
}
