import type { ReservationLink, RoomReservationGuide } from '../types/timetable';

export const STUDY_ALTERNATIVE_LINK: ReservationLink = {
  label: '중앙도서관 스터디룸 예약',
  url: 'https://library.ajou.ac.kr',
};

export const ROOM_SPECIFIC_RESERVATION_GUIDES: Record<string, RoomReservationGuide> = {
  'seongho-135': {
    id: 'room-seongho-135',
    channelType: 'ONLINE_PORTAL',
    badge: '온라인 예약',
    officeName: '혁신융합원(COSS) 사업단',
    officeLocation: '서관 208호',
    officePhone: '031-219-3012',
    leadTime: '평일 09:00~21:00 온라인 사전 신청',
    summary:
      '혁신융합원 홈페이지의 학생지원 → 공용공간 예약 메뉴에서 날짜와 시간을 선택해 예약해요.',
    primaryLink: {
      label: '혁신융합원 예약 페이지',
      url: 'https://datasecurity.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  'yeonam-101': {
    id: 'room-yeonam-101',
    channelType: 'OFFICE_APPLICATION',
    badge: '총무팀 대관',
    officeName: '총무팀 (시설물대여)',
    leadTime: '행사일 기준 사전 신청서 제출 필요',
    summary: '대강당 대관은 시설물대여 신청서를 작성해 총무팀 승인을 받아야 이용할 수 있어요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  'yulgok-150': {
    id: 'room-yulgok-150',
    channelType: 'OFFICE_APPLICATION',
    badge: '총무팀 대관',
    officeName: '총무팀 (시설물대여)',
    leadTime: '행사일 기준 사전 신청서 제출 필요',
    summary: '대강당 대관은 시설물대여 신청서를 작성해 총무팀 승인을 받아야 이용할 수 있어요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  'dasan-B121': {
    id: 'room-dasan-B121',
    channelType: 'OFFICE_APPLICATION',
    badge: '총무팀 대관',
    officeName: '총무팀 (시설물대여)',
    leadTime: '행사일 기준 사전 신청서 제출 필요',
    summary: '대강당 대관은 시설물대여 신청서를 작성해 총무팀 승인을 받아야 이용할 수 있어요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  'shinhak-B103': {
    id: 'room-shinhak-B103',
    channelType: 'RESTRICTED',
    badge: '전용 공간',
    officeName: '학생지원팀·동아리연합회',
    summary: '무용·체육 실기 및 동아리 연습 전용 공간으로 일반 스터디 대관이 어려워요.',
    showStudyAlternatives: true,
  },
};

export const BUILDING_RESERVATION_GUIDES: Record<string, RoomReservationGuide> = {
  paldal: {
    id: 'building-paldal',
    channelType: 'OFFICE_APPLICATION',
    badge: '교학팀 신청',
    officeName: '소프트웨어융합대학·공과대학 교학팀 (SW·산업·건설·화공·신소재)',
    officeLocation: '팔달관 408-1호 (SW융합대)',
    officePhone: '031-219-2431',
    leadTime: '사용 1~2일 전 신청 권장',
    summary:
      '소프트웨어융합대학 교학팀(팔달관 408-1호) 또는 공과대학 소속 학과(산업·건설·화공·신소재) 사무실에 강의실 사용 신청서를 제출해 승인을 받아야 해요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  woncheon: {
    id: 'building-woncheon',
    channelType: 'OFFICE_APPLICATION',
    badge: '교학팀 신청',
    officeName: '자연과학대학 교학팀(수학·물리·화학·생명) · 전자공학과',
    officeLocation: '원천관 239호 (자연과학대학)',
    officePhone: '031-219-2552',
    leadTime: '사용 1~2일 전 신청 권장',
    summary:
      '자연과학대학 교학팀(원천관 239호) 또는 전자공학과 사무실에 강의실 사용 신청서를 제출해 승인을 받아야 해요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  dasan: {
    id: 'building-dasan',
    channelType: 'OFFICE_APPLICATION',
    badge: '교학팀 신청',
    officeName: '인문대학(국문·영문·불문·사학·문화콘텐츠)·경영대학 교학팀',
    officeLocation: '다산관 217호(인문대) · 317호(경영대)',
    officePhone: '031-219-2804',
    leadTime: '사용 1~2일 전 신청 권장',
    summary:
      '인문대학 교학팀(217호) 또는 경영대학 교학팀(317호, 031-219-3622)에 강의실 사용 신청서를 제출해 승인을 받아야 해요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  seongho: {
    id: 'building-seongho',
    channelType: 'OFFICE_APPLICATION',
    badge: '교학팀 신청',
    officeName: '다산학부대학 교학팀 · 자연과학대학 교학팀',
    officeLocation: '율곡관 B104호(다산학부대) · 원천관 239호(자연대)',
    officePhone: '031-219-3054',
    leadTime: '사용 1~2일 전 신청 권장',
    summary:
      '교양·기초과학 공용 강의동으로 다산학부대학 교학팀 또는 소속 단과대학 교학팀에 강의실 사용 신청서를 제출해 승인을 받아야 해요. (135호 COSS 강의실은 온라인 예약)',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  yulgok: {
    id: 'building-yulgok',
    channelType: 'OFFICE_APPLICATION',
    badge: '교학팀 신청',
    officeName: '사회과학대학 교학팀(심리·경제·행정·정치외교) · 다산학부대학 교학팀',
    officeLocation: '율곡관 307호(사회대 학과) · B104호(다산학부대)',
    officePhone: '031-219-2732',
    leadTime: '사용 1~2일 전 신청 권장',
    summary:
      '사회과학대학 교학팀(심리·경제·행정·정치외교학과) 또는 다산학부대학 교학팀에 강의실 사용 신청서를 제출해 대관 승인을 받아야 해요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  yeonam: {
    id: 'building-yeonam',
    channelType: 'OFFICE_APPLICATION',
    badge: '교학팀 신청',
    officeName: '교육대학원 교학팀 · 법학전문대학원 · 정보통신공학과',
    officeLocation: '연암관 914호 (특수대학원 행정)',
    officePhone: '031-219-2097',
    leadTime: '사용 1~2일 전 신청 권장',
    summary:
      '교육·특수대학원 교학팀(연암관 914호), 법학전문대학원, 또는 정보통신공학과 사무실에 강의실 사용 신청서를 제출해 승인을 받아야 해요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  sanhak: {
    id: 'building-sanhak',
    channelType: 'OFFICE_APPLICATION',
    badge: '학과·사업단 신청',
    officeName: '건축학과·디지털미디어학과·인공지능학과·사이버보안학과 · 혁신융합원',
    officeLocation: '산학협력원 112호(인공지능)·713호(스마트융합건축)',
    leadTime: '사용 전 담당 부서 사전 확인',
    summary:
      '일반 강의실은 건축학과·디지털미디어학과·인공지능학과·사이버보안학과 사무실에 신청서를 제출하고, 2층 오픈 허브 등 공용공간은 혁신융합원 홈페이지에서 온라인 예약할 수 있어요.',
    primaryLink: {
      label: '혁신융합원 공용공간 예약',
      url: 'https://datasecurity.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  west: {
    id: 'building-west',
    channelType: 'OFFICE_APPLICATION',
    badge: '학과·사업단 신청',
    officeName: '화학공학과·기계공학과·첨단신소재공학과 · 혁신융합원(COSS)',
    officeLocation: '서관 206호(화학공학과) · 208호(혁신융합원)',
    officePhone: '031-219-3012',
    leadTime: '사용 전 담당 부서 사전 확인',
    summary:
      '일반 강의실은 화학공학과(206호)·기계공학과·첨단신소재공학과 사무실에 문의하고, 서관 2층 커뮤니티 라운지는 혁신융합원 홈페이지에서 온라인 예약할 수 있어요.',
    primaryLink: {
      label: '혁신융합원 공용공간 예약',
      url: 'https://datasecurity.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  east: {
    id: 'building-east',
    channelType: 'OFFICE_APPLICATION',
    badge: '학과 문의',
    officeName: '기계공학과 사무실 (공과대학 교학팀)',
    officeLocation: '동관 301호',
    leadTime: '사용 전 사전 문의 필요',
    summary:
      '기계공학과 실습·연구 공간 비중이 높아 기계공학과 사무실(동관 301호)에 대관 가능 여부를 먼저 확인하고 신청서를 제출해야 해요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  energy: {
    id: 'building-energy',
    channelType: 'OFFICE_APPLICATION',
    badge: '학과·기관 문의',
    officeName: '에너지시스템학과·융합시스템공학과 · 중앙전산원',
    leadTime: '사용 전 사전 문의 필요',
    summary:
      '에너지시스템학과·융합시스템공학과 및 중앙전산원 시설이 위치한 건물로, 해당 학과 사무실이나 중앙전산원에 대관 가능 여부를 사전 문의해야 해요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  hyegang: {
    id: 'building-hyegang',
    channelType: 'OFFICE_APPLICATION',
    badge: '학과 문의',
    officeName: '공과대학 교학팀 · 응용화학생명공학과·환경안전공학과·지능형반도체공학과·첨단바이오융합대학',
    officeLocation: '혜강관 109호 (응용화학생명공학과 사무실)',
    leadTime: '사용 1~2일 전 사전 문의',
    summary:
      '1~2층 강의실은 응용화학생명공학과·환경안전공학과·지능형반도체공학과·첨단바이오융합대학 사무실 또는 공과대학 교학팀에 사용 신청할 수 있으며, 5~7층 등 상층부 실험·연구 구역은 대관이 제한돼요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  songjae: {
    id: 'building-songjae',
    channelType: 'RESTRICTED',
    badge: '의대 소속 전용',
    officeName: '의과대학 교학팀',
    summary: '의과대학 전용 건물로 의과대학 소속 구성원의 사전 예약·신청 중심으로 운영돼요.',
    showStudyAlternatives: true,
  },
  hongjae: {
    id: 'building-hongjae',
    channelType: 'RESTRICTED',
    badge: '대관 제한',
    officeName: '간호대학 교학팀 · 첨단의학R&D센터',
    summary: '보안·연구 구역이 많아 승인된 소속 인원 외 일반 학생 대관이 제한돼요.',
    showStudyAlternatives: true,
  },
  pharmacy: {
    id: 'building-pharmacy',
    channelType: 'RESTRICTED',
    badge: '약대 소속 전용',
    officeName: '약학대학 교학팀',
    summary: '약학대학 전용 건물로 약학대학 소속 구성원 중심으로 대관·운영돼요.',
    showStudyAlternatives: true,
  },
  rotc: {
    id: 'building-rotc',
    channelType: 'RESTRICTED',
    badge: '대관 불가',
    officeName: '학군단 행정실',
    summary: '학군단 전용 시설로 일반 스터디·회의 목적의 대관이 불가해요.',
    showStudyAlternatives: true,
  },
  tosil: {
    id: 'building-tosil',
    channelType: 'RESTRICTED',
    badge: '대관 불가',
    officeName: '건설시스템공학과 사무실',
    summary: '실험 전용 건물로 일반 스터디·회의 목적의 대관이 불가해요.',
    showStudyAlternatives: true,
  },
  hwasil: {
    id: 'building-hwasil',
    channelType: 'RESTRICTED',
    badge: '대관 불가',
    officeName: '화학공학과 사무실',
    summary: '실험 전용 건물로 일반 스터디·회의 목적의 대관이 불가해요.',
    showStudyAlternatives: true,
  },
  shinhak: {
    id: 'building-shinhak',
    channelType: 'OFFICE_APPLICATION',
    badge: '학생지원팀 문의',
    officeName: '학생지원팀·동아리연합회',
    summary:
      '학생 자치·동아리 활동 공간으로 학생지원팀 또는 동아리연합회 절차에 따라 신청해야 해요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
  gym: {
    id: 'building-gym',
    channelType: 'RESTRICTED',
    badge: '총무팀 대관',
    officeName: '총무팀 (체육시설)',
    summary:
      '일반 스터디 공간이 아니며, 체육 행사 대관은 총무팀 시설물대여 신청 절차를 거쳐야 해요.',
    primaryLink: {
      label: '아주대 포털(AIMS2)',
      url: 'https://portal.ajou.ac.kr',
    },
    showStudyAlternatives: true,
  },
};

export const DEFAULT_RESERVATION_GUIDE: RoomReservationGuide = {
  id: 'default-office',
  channelType: 'OFFICE_APPLICATION',
  badge: '교학팀 문의',
  officeName: '소속 단과대 교학팀·학과 사무실',
  leadTime: '사용 1~2일 전 사전 문의 권장',
  summary:
    '소속 학과 사무실 또는 해당 건물 관리 교학팀에 강의실 사용 신청 가능 여부를 문의해 주세요.',
  primaryLink: {
    label: '아주대 포털(AIMS2)',
    url: 'https://portal.ajou.ac.kr',
  },
  showStudyAlternatives: true,
};
