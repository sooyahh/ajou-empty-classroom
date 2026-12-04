import type { LectureSession, SessionSource } from '../types/timetable';

/** 공지·동아리·보강처럼 정규 수업이 아닌 일정인지 */
export function isIrregularSource(source?: SessionSource): boolean {
  return (
    source === 'NOTICE' ||
    source === 'CLOSURE' ||
    source === 'CLUB' ||
    source === 'MAKEUP' ||
    source === 'SEMINAR'
  );
}

/** 일정 종류 꼬리표 (정규 학부 수업은 null) */
export function getSessionStamp(s: LectureSession): string | null {
  if (s.source === 'NOTICE') return '공지 행사';
  if (s.source === 'CLOSURE') return '출입 통제';
  if (s.source === 'CLUB') return '동아리';
  if (s.source === 'MAKEUP') return '보강·시험';
  if (s.source === 'SEMINAR') return '세미나';
  if (s.source === 'LIVE_REPORT') return '현장 제보';
  if (!s.source && s.level === 'grad') return '대학원';
  return null;
}
