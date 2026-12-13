import type { RoomAccessPolicy } from '../types/timetable';

/**
 * 아주대학교 공간별 이용 제한(RESTRICTED), 주의 안내(CAUTION), 야간 안내(INFO) 정책 목록.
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
    sourceLabel: '혁신융합원 예약 페이지',
    sourceUrl: 'https://datasecurity.ajou.ac.kr',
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
  {
    id: 'restricted-auditoriums',
    level: 'RESTRICTED',
    scope: { roomIds: ['yeonam-101', 'yulgok-150', 'dasan-B121'] },
    condition: { type: 'ALWAYS' },
    shortBadge: '대강당',
    title: '대강당 (행사·대규모 강의 전용)',
    description:
      '교내 행사와 대규모 강의를 위한 대강당으로 일반 자습 목적의 상시 출입이 제한돼요.',
  },
  {
    id: 'restricted-shinhak-b103',
    level: 'RESTRICTED',
    scope: { roomIds: ['shinhak-B103'] },
    condition: { type: 'ALWAYS' },
    shortBadge: '연습실',
    title: '무용·체육 연습 공간',
    description:
      '실기 수업과 동아리 연습에 사용되는 특수 공간으로 일반 자습용 강의실이 아니에요.',
  },
  {
    id: 'restricted-yeonam-law-school',
    level: 'RESTRICTED',
    scope: { buildingCode: 'yeonam', floors: [3, 4, 5] },
    condition: { type: 'ALWAYS' },
    shortBadge: '로스쿨 전용',
    title: '법학전문대학원 전용 강의실',
    description:
      '연암관 3~5층 강의실은 법학전문대학원 전용으로 운영돼요. 일반 자습 목적의 이용은 제한돼요.',
    targetGroup: '법학전문대학원 소속',
  },

  // --- 주의 안내 (CAUTION: 전공·프로젝트 전용 공간) ---
  {
    id: 'caution-arch-studios',
    level: 'CAUTION',
    scope: {
      roomIds: [
        'sanhak-308',
        'sanhak-332',
        'sanhak-333-1',
        'sanhak-333-2',
        'sanhak-335',
        'sanhak-336',
      ],
    },
    condition: { type: 'ALWAYS' },
    shortBadge: '설계실',
    title: '건축학과 설계 스튜디오·전용 공간',
    description:
      '건축학과 설계·모형 작업이 상시 진행되는 공간으로 일반 강의실과 구분해 이용해 주세요.',
    targetGroup: '건축학과 소속',
  },
  {
    id: 'caution-project-rooms',
    level: 'CAUTION',
    scope: { roomIds: ['sanhak-623', 'paldal-317'] },
    condition: { type: 'ALWAYS' },
    shortBadge: '프로젝트실',
    title: '캡스톤·프로젝트 전용 공간',
    description:
      '팀 프로젝트·연구 장비가 배치된 학과 전용 공간일 수 있어 방문 전 이용 가능 여부를 확인해 주세요.',
  },
  {
    id: 'caution-hyegang-labs',
    level: 'CAUTION',
    scope: { buildingCode: 'hyegang', floors: [3, 4, 5, 6, 7] },
    condition: { type: 'ALWAYS' },
    shortBadge: '실험·연구층',
    title: '실험·연구 구역 중심 층',
    description:
      '혜강관 5~7층 등 상층부는 이공계·약학계열 실험실과 연구실이 많아 일반 자습 출입이 제한될 수 있어요.',
  },

  // --- 야간 참고 안내 (INFO: 방을 잠금 처리하거나 필터에서 제외하지 않음) ---
  {
    id: 'info-night-entry-19',
    level: 'INFO',
    scope: {},
    condition: { type: 'TIME_WINDOW', startMin: 19 * 60, endMin: 7 * 60 },
    title: '19시 이후 주출입구',
    description: '학생증(모바일 포함) 태그가 필요해요.',
    sourceLabel: '총무팀 공지',
    sourceUrl: 'https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=196721',
  },
  {
    id: 'info-night-patrol-22',
    level: 'INFO',
    scope: {},
    condition: { type: 'TIME_WINDOW', startMin: 21 * 60 + 30, endMin: 7 * 60 },
    title: '22시 전후 순차 잠금',
    description: '경비 순찰에 따라 건물·강의실 문이 닫힐 수 있어요.',
  },
];
