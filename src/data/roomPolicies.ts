import type { RoomAccessPolicy } from '../types/timetable';

/**
 * 아주대학교 공간별 이용 제한(RESTRICTED) 및 야간 안내(INFO) 정책 목록.
 * CAUTION(배려·양보 권고) 정책은 추후 정확한 현장 정보 확인 후 추가 예정.
 */
export const ROOM_ACCESS_POLICIES: RoomAccessPolicy[] = [
  // --- 이용 제한 (RESTRICTED) ---
  {
    id: 'restricted-songjae',
    level: 'RESTRICTED',
    scope: { buildingCode: 'songjae' },
    condition: { type: 'ALWAYS' },
    shortBadge: '의대 전용',
    title: '의과대학 전용 공간',
    description: '송재관 강의실·학습실은 의과대학 소속 및 사전 예약 인원 중심으로 운영돼요.',
    targetGroup: '의과대학 소속',
  },
  {
    id: 'restricted-hongjae',
    level: 'RESTRICTED',
    scope: { buildingCode: 'hongjae' },
    condition: { type: 'ALWAYS' },
    shortBadge: '출입 제한',
    title: '보건·의학 연구 구역',
    description:
      '홍재관(첨단의학R&D센터·간호대학)은 보안·연구 구역이 많아 승인된 인원 외 출입이 제한돼요.',
    targetGroup: '간호대학·의학계열 승인 인원',
  },
  {
    id: 'restricted-pharmacy',
    level: 'RESTRICTED',
    scope: { buildingCode: 'pharmacy' },
    condition: { type: 'ALWAYS' },
    shortBadge: '약대 전용',
    title: '약학대학 전용 공간',
    description: '약학관 강의실·실습실은 약학대학 소속 학생 및 연구원 중심으로 운영돼요.',
    targetGroup: '약학대학 소속',
  },
  {
    id: 'restricted-seongho-135',
    level: 'RESTRICTED',
    scope: { roomIds: ['seongho-135'] },
    condition: { type: 'ALWAYS' },
    shortBadge: '예약 필수',
    title: 'COSS 대단위 강의실 (사전 예약 필수)',
    description:
      '혁신융합원 공용공간으로 평일 09:00~21:00 온라인 사전 예약 후 이용할 수 있어요.',
    targetGroup: '온라인 사전 예약자',
  },
  {
    id: 'restricted-special-buildings',
    level: 'RESTRICTED',
    scope: { buildingCodes: ['rotc', 'tosil', 'hwasil', 'gym'] },
    condition: { type: 'ALWAYS' },
    shortBadge: '이용 제한',
    title: '특수 목적 건물',
    description:
      '학군단·실험동·체육관 등 특수 목적 건물로 일반 자습 목적의 출입이 제한돼요.',
  },

  // --- 야간 참고 안내 (INFO: 방을 잠금 처리하거나 필터에서 제외하지 않음) ---
  {
    id: 'info-night-entry-19',
    level: 'INFO',
    scope: {},
    condition: { type: 'TIME_WINDOW', startMin: 19 * 60, endMin: 7 * 60 },
    title: '19시 이후 건물 주출입구 안내',
    description:
      '19시 이후에는 건물 주출입구가 잠겨 학생증(모바일 학생증) 태그가 필요할 수 있어요.',
    sourceLabel: '총무팀 공지',
    sourceUrl: 'https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=196721',
  },
  {
    id: 'info-night-patrol-22',
    level: 'INFO',
    scope: {},
    condition: { type: 'TIME_WINDOW', startMin: 21 * 60 + 30, endMin: 7 * 60 },
    title: '야간 강의실 순차 시건 안내',
    description:
      '경비 순찰에 따라 22시 전후부터 건물·강의실 문이 순차적으로 닫힐 수 있어요. 방문 전 현장 상황을 함께 확인해 주세요.',
  },
];
