export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export const DAY_KEYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const DAY_LABELS: Record<DayKey, string> = {
  mon: '월',
  tue: '화',
  wed: '수',
  thu: '목',
  fri: '금',
  sat: '토',
  sun: '일',
};

export type SessionSource =
  'REGULAR' | 'NOTICE' | 'CLOSURE' | 'CLUB' | 'MAKEUP' | 'SEMINAR' | 'LIVE_REPORT';

export interface LectureSession {
  startMin: number;
  endMin: number;
  title: string;
  professor: string;
  department: string;
  courseCode: string;
  level: 'undergrad' | 'grad';
  rawTime: string;
  source?: SessionSource;
  sourceUrl?: string;
  noticeTitle?: string;
  organization?: string;
  scheduleId?: string;
  reportId?: string;
}

export interface BuildingInfo {
  code: string;
  name: string;
  shortName: string;
  roomCount: number;
}

export interface RoomMeta {
  id: string;
  buildingCode: string;
  buildingName: string;
  shortName: string;
  roomNumber: string;
  shortCode: string;
  displayName: string;
  floor: number;
  floorLabel: string;
}

export interface Classroom extends RoomMeta {
  isSpecialRoom: boolean;
  roomNote: string;
  schedules: Record<DayKey, LectureSession[]>;
}

export interface TimetableDataset {
  semesterLabel: string;
  year: string;
  semesterCode: string;
  updatedAt: string;
  totalCourses: number;
  coursesWithTime: number;
  unparsedCourses: number;
  unparsedSamples?: string[];
  buildings: BuildingInfo[];
  rooms: Classroom[];
}

export interface NoticeEvent {
  id: string;
  sourceType: 'NOTICE';
  eventKind?: 'EXAM' | 'EVENT';
  articleNo: string;
  title: string;
  noticeTitle?: string;
  category: string;
  department: string;
  date: string; // YYYY-MM-DD
  startMin: number;
  endMin: number;
  room: RoomMeta;
  sourceUrl: string;
  postDate?: string;
}

export interface ExamPeriod {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  sourceUrl: string;
}

/** 공지에서 뽑은 건물 단위 출입 통제 (날짜 하나당 한 항목, 예: 논술고사 고사건물 출입 금지) */
export interface BuildingClosure {
  id: string;
  articleNo: string;
  title: string;
  noticeTitle: string;
  date: string; // YYYY-MM-DD
  startMin: number;
  endMin: number;
  buildings: { code: string; name: string }[];
  sourceUrl: string;
  postDate?: string;
}

export interface NoticeEventsDataset {
  updatedAt: string;
  scannedNotices: number;
  examPeriods?: ExamPeriod[];
  events: NoticeEvent[];
  buildingClosures?: BuildingClosure[];
}

export type LiveReportType = 'IN_USE' | 'LOCKED';

export interface LiveReport {
  id: string;
  roomId: string;
  reportType: LiveReportType;
  reason: string;
  date: string; // YYYY-MM-DD
  startMin: number;
  endMin: number;
  createdAt: string;
  expiresAt: string;
  upvotes: number;
  reporterToken: string;
}

export type CommunityScheduleCategory = 'CLUB' | 'MAKEUP' | 'SEMINAR';
export type CommunityScheduleScope = 'ONCE' | 'WEEKLY';

export type CommunityScheduleVerificationMethod = 'AI_PROOF' | 'PEER_CONFIRM';

export interface CommunitySchedule {
  id: string;
  roomId: string;
  roomSnapshot: RoomMeta;
  category: CommunityScheduleCategory;
  organization: string;
  title: string;
  scope: CommunityScheduleScope;
  date?: string; // YYYY-MM-DD when scope === 'ONCE'
  day?: DayKey; // DayKey when scope === 'WEEKLY'
  startMin: number;
  endMin: number;
  createdAt: string;
  creatorToken: string;
  confirmations?: number;
  status?: 'PENDING' | 'APPROVED' | 'HIDDEN';
  verificationMethod?: CommunityScheduleVerificationMethod;
  proofSummary?: string;
  /** AI 검수 통과 서명 토큰(등록 요청에만 사용, 저장·표시하지 않음) */
  proofToken?: string;
  reportCount?: number;
  expiresAt?: string;
}

export type AvailabilityStatus = 'EMPTY' | 'SOON_OCCUPIED' | 'OCCUPIED' | 'LOCKED';

export interface RoomAvailability {
  status: AvailabilityStatus;
  currentSession: LectureSession | null;
  prevSession: LectureSession | null;
  nextSession: LectureSession | null;
  /** Minutes until current class ends (when OCCUPIED) */
  currentEndsInMinutes: number | null;
  /** When the room truly becomes free after any back-to-back classes (<=10m gap) */
  nextEmptyAtMin: number | null;
  /** Minute when next class starts, or null if free for the rest of the day */
  emptyUntilMin: number | null;
  /** Usable free minutes from queryMin (when EMPTY or SOON_OCCUPIED) */
  freeMinutes: number;
  /** True when currently empty and no more classes are scheduled today */
  isFreeRestOfDay: boolean;
  /** Active LOCKED live report if room is reported locked at queryMin */
  activeLockReport?: LiveReport | null;
  /** All active live reports for this room on the selected date */
  activeReports?: LiveReport[];
}

export interface TimelineSegment {
  type: 'LECTURE' | 'EMPTY';
  startMin: number;
  endMin: number;
  session?: LectureSession;
}

export type RoomPolicyLevel = 'RESTRICTED' | 'CAUTION' | 'INFO';

export interface RoomPolicyScope {
  buildingCode?: string;
  buildingCodes?: string[];
  floors?: number[];
  roomIds?: string[];
}

export type RoomPolicyCondition =
  | { type: 'ALWAYS' }
  | { type: 'EXAM_PERIOD' }
  | { type: 'TIME_WINDOW'; startMin: number; endMin?: number; days?: DayKey[] }
  | { type: 'DATE_RANGE'; startDate: string; endDate: string };

export interface RoomAccessPolicy {
  id: string;
  level: RoomPolicyLevel;
  scope: RoomPolicyScope;
  condition: RoomPolicyCondition;
  shortBadge?: string;
  title: string;
  description: string;
  targetGroup?: string;
  sourceLabel?: string;
  sourceUrl?: string;
}

export interface RoomPolicySummary {
  activePolicies: RoomAccessPolicy[];
  effectiveLevel: RoomPolicyLevel | 'NONE';
  hasRestricted: boolean;
  hasCaution: boolean;
  primaryBadge: string | null;
  extraBadgeCount: number;
}

export interface CourseSlot {
  day: DayKey;
  startMin: number;
  endMin: number;
  rawTime: string;
  roomId?: string;
  buildingCode?: string;
  buildingName?: string;
  roomShortCode?: string;
  roomDisplayName?: string;
}

export interface CourseSection {
  id: string;
  tlsnNo: string;
  courseCode: string;
  classNo: string;
  title: string;
  professor: string;
  department: string;
  departments?: string[];
  credits?: number;
  level: 'undergrad' | 'grad';
  rawSchedule: string;
  slots: CourseSlot[];
}

export interface CoursesDataset {
  semesterLabel: string;
  year: string;
  semesterCode: string;
  updatedAt: string;
  totalSections: number;
  courses: CourseSection[];
}

export interface CustomTimeBlock {
  id: string;
  title: string;
  day: DayKey;
  startMin: number;
  endMin: number;
  buildingCode?: string;
  locationLabel?: string;
}

export interface MyTimetableState {
  semesterCode: string;
  courses: CourseSection[];
  customBlocks: CustomTimeBlock[];
}

export interface ScheduleBlockItem {
  key: string;
  sourceId: string;
  kind: 'COURSE' | 'CUSTOM';
  day: DayKey;
  startMin: number;
  endMin: number;
  title: string;
  subtitle: string;
  buildingCode?: string;
  buildingName?: string;
  roomShortCode?: string;
  colorIndex: number;
}

export type FreeGapKind = 'BETWEEN_CLASSES' | 'BEFORE_FIRST' | 'AFTER_LAST' | 'CUSTOM';

export interface GapAnchorClass {
  title: string;
  timeMin: number;
  buildingCode?: string;
  buildingName?: string;
  roomShortCode?: string;
}

export interface MyFreeGap {
  id: string;
  kind: FreeGapKind;
  day: DayKey;
  startMin: number;
  endMin: number;
  durationMin: number;
  prevClass: GapAnchorClass | null;
  nextClass: GapAnchorClass | null;
}

export type ReservationChannelType = 'ONLINE_PORTAL' | 'OFFICE_APPLICATION' | 'RESTRICTED';

export interface ReservationLink {
  label: string;
  url: string;
}

export interface RoomReservationGuide {
  id: string;
  channelType: ReservationChannelType;
  badge: string;
  officeName: string;
  officeLocation?: string;
  officePhone?: string;
  leadTime?: string;
  summary: string;
  primaryLink?: ReservationLink;
  showStudyAlternatives?: boolean;
}
