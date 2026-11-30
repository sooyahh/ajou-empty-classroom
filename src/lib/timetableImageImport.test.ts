import { describe, expect, it } from 'vitest';
import type { CoursesDataset } from '../types/timetable';
import {
  matchExtractedBlocksToCatalog,
  normalizeEverytimeMinutes,
  type RawExtractedBlock,
} from './timetableImageImport';

const MOCK_CATALOG: CoursesDataset = {
  semesterLabel: '2026학년도 2학기',
  year: '2026',
  semesterCode: 'U0002003',
  updatedAt: '2026-12-01T00:00:00Z',
  totalSections: 5,
  courses: [
    {
      id: 'F031',
      tlsnNo: 'F031',
      courseCode: 'SCE101',
      classNo: '1',
      title: '컴퓨터프로그래밍및실습',
      professor: '홍길동',
      department: '소프트웨어학과',
      level: 'undergrad',
      rawSchedule: '월10:30~12:00(팔1025) 화5.5(팔318) 화6.5(팔318) 목10:30~12:00(팔1025)',
      slots: [
        {
          day: 'mon',
          startMin: 630,
          endMin: 720,
          rawTime: '월10:30~12:00',
          roomId: 'paldal-1025',
          buildingCode: 'paldal',
          buildingName: '팔달관',
          roomShortCode: '팔1025',
          roomDisplayName: '팔달관 1025호',
        },
        {
          day: 'tue',
          startMin: 810,
          endMin: 920,
          rawTime: '화5.5 화6.5',
          roomId: 'paldal-318',
          buildingCode: 'paldal',
          buildingName: '팔달관',
          roomShortCode: '팔318',
          roomDisplayName: '팔달관 318호',
        },
        {
          day: 'thu',
          startMin: 630,
          endMin: 720,
          rawTime: '목10:30~12:00',
          roomId: 'paldal-1025',
          buildingCode: 'paldal',
          buildingName: '팔달관',
          roomShortCode: '팔1025',
          roomDisplayName: '팔달관 1025호',
        },
      ],
    },
    {
      id: 'I009',
      tlsnNo: 'I009',
      courseCode: 'CCMP113',
      classNo: '1',
      title: 'AI리터러시-인공지능의이해',
      professor: '배상현',
      department: '경영학과',
      level: 'undergrad',
      rawSchedule: '월C(연암104) 수C(연암104)',
      slots: [
        {
          day: 'mon',
          startMin: 720,
          endMin: 795,
          rawTime: '월C',
          roomId: 'yeonam-104',
          buildingCode: 'yeonam',
          buildingName: '연암관',
          roomShortCode: '연암104',
          roomDisplayName: '연암관 104호',
        },
        {
          day: 'wed',
          startMin: 720,
          endMin: 795,
          rawTime: '수C',
          roomId: 'yeonam-104',
          buildingCode: 'yeonam',
          buildingName: '연암관',
          roomShortCode: '연암104',
          roomDisplayName: '연암관 104호',
        },
      ],
    },
    {
      id: 'I010',
      tlsnNo: 'I010',
      courseCode: 'CCMP113',
      classNo: '2',
      title: 'AI리터러시-인공지능의이해',
      professor: '배상현',
      department: '경영학과',
      level: 'undergrad',
      rawSchedule: '월E(연암104) 수E(연암104)',
      slots: [
        {
          day: 'mon',
          startMin: 900,
          endMin: 975,
          rawTime: '월E',
          roomId: 'yeonam-104',
          buildingCode: 'yeonam',
          buildingName: '연암관',
          roomShortCode: '연암104',
          roomDisplayName: '연암관 104호',
        },
        {
          day: 'wed',
          startMin: 900,
          endMin: 975,
          rawTime: '수E',
          roomId: 'yeonam-104',
          buildingCode: 'yeonam',
          buildingName: '연암관',
          roomShortCode: '연암104',
          roomDisplayName: '연암관 104호',
        },
      ],
    },
    {
      id: 'E101',
      tlsnNo: 'E101',
      courseCode: 'ENG101',
      classNo: '1',
      title: '대학영어',
      professor: '김영희',
      department: '다산학부대학',
      level: 'undergrad',
      rawSchedule: '화B(성201) 목B(성201)',
      slots: [
        {
          day: 'tue',
          startMin: 630,
          endMin: 705,
          rawTime: '화B',
          roomId: 'seongho-201',
          buildingCode: 'seongho',
          buildingName: '성호관',
          roomShortCode: '성201',
          roomDisplayName: '성호관 201호',
        },
        {
          day: 'thu',
          startMin: 630,
          endMin: 705,
          rawTime: '목B',
          roomId: 'seongho-201',
          buildingCode: 'seongho',
          buildingName: '성호관',
          roomShortCode: '성201',
          roomDisplayName: '성호관 201호',
        },
      ],
    },
    {
      id: 'E102',
      tlsnNo: 'E102',
      courseCode: 'ENG101',
      classNo: '2',
      title: '대학영어',
      professor: '이철수',
      department: '다산학부대학',
      level: 'undergrad',
      rawSchedule: '화B(성202) 목B(성202)',
      slots: [
        {
          day: 'tue',
          startMin: 630,
          endMin: 705,
          rawTime: '화B',
          roomId: 'seongho-202',
          buildingCode: 'seongho',
          buildingName: '성호관',
          roomShortCode: '성202',
          roomDisplayName: '성호관 202호',
        },
        {
          day: 'thu',
          startMin: 630,
          endMin: 705,
          rawTime: '목B',
          roomId: 'seongho-202',
          buildingCode: 'seongho',
          buildingName: '성호관',
          roomShortCode: '성202',
          roomDisplayName: '성호관 202호',
        },
      ],
    },
  ],
};

describe('normalizeEverytimeMinutes', () => {
  it('converts 12-hour afternoon labels into 24-hour minutes', () => {
    expect(normalizeEverytimeMinutes('01:30', '02:45')).toEqual({
      startMin: 13 * 60 + 30,
      endMin: 14 * 60 + 45,
    });
    expect(normalizeEverytimeMinutes('12:00', '01:15')).toEqual({
      startMin: 12 * 60,
      endMin: 13 * 60 + 15,
    });
    expect(normalizeEverytimeMinutes('09:00', '10:15')).toEqual({
      startMin: 9 * 60,
      endMin: 10 * 60 + 15,
    });
  });

  it('rejects invalid or too-short intervals', () => {
    expect(normalizeEverytimeMinutes('10:00', '10:10')).toBeNull();
    expect(normalizeEverytimeMinutes('bad', '11:00')).toBeNull();
  });
});

describe('matchExtractedBlocksToCatalog', () => {
  it('snaps truncated course titles with partial room info to full CourseSection', () => {
    const blocks: RawExtractedBlock[] = [
      {
        day: 'mon',
        startTime: '10:30',
        endTime: '12:00',
        titleText: '컴퓨터프로그래...',
        roomText: '팔1025',
        professorText: '',
      },
      {
        day: 'tue',
        startTime: '01:30',
        endTime: '03:20',
        titleText: '컴퓨터프로그래...',
        roomText: '팔318',
        professorText: '',
      },
    ];

    const items = matchExtractedBlocksToCatalog(blocks, MOCK_CATALOG);
    expect(items).toHaveLength(1);
    expect(items[0].status).toBe('MATCHED');
    expect(items[0].selectedCourseId).toBe('F031');
  });

  it('distinguishes sections of the same course & professor by time slot', () => {
    const blocks: RawExtractedBlock[] = [
      {
        day: 'mon',
        startTime: '03:00',
        endTime: '04:15',
        titleText: 'AI리터러시-인공...',
        roomText: '연암104',
        professorText: '배상현',
      },
      {
        day: 'wed',
        startTime: '15:00',
        endTime: '16:15',
        titleText: 'AI리터러시-인공...',
        roomText: '연암104',
        professorText: '배상현',
      },
    ];

    const items = matchExtractedBlocksToCatalog(blocks, MOCK_CATALOG);
    expect(items).toHaveLength(1);
    expect(items[0].status).toBe('MATCHED');
    expect(items[0].selectedCourseId).toBe('I010');
  });

  it('marks tied same-time sections without room/prof hints as AMBIGUOUS', () => {
    const blocks: RawExtractedBlock[] = [
      {
        day: 'tue',
        startTime: '10:30',
        endTime: '11:45',
        titleText: '대학영어',
        roomText: '',
        professorText: '',
      },
    ];

    const items = matchExtractedBlocksToCatalog(blocks, MOCK_CATALOG);
    expect(items).toHaveLength(1);
    expect(items[0].status).toBe('AMBIGUOUS');
    expect(items[0].candidates.map((c) => c.course.id)).toEqual(['E101', 'E102']);
  });

  it('classifies non-catalog personal schedules as CUSTOM', () => {
    const blocks: RawExtractedBlock[] = [
      {
        day: 'fri',
        startTime: '04:00',
        endTime: '06:00',
        titleText: '카페 알바',
        roomText: '아주대 정문',
        professorText: '',
      },
    ];

    const items = matchExtractedBlocksToCatalog(blocks, MOCK_CATALOG);
    expect(items).toHaveLength(1);
    expect(items[0].status).toBe('CUSTOM');
    expect(items[0].customSlots[0].startMin).toBe(16 * 60);
    expect(items[0].customSlots[0].endMin).toBe(18 * 60);
  });
});
