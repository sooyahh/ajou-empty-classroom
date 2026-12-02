export interface CampusMapNode {
  code: string;
  shortLabel: string;
  mobileLabel: string;
  x: number; // % across 1800px width
  y: number; // % across 1005px height
  tier: 'major' | 'minor';
  mobileCompact?: boolean;
}

export interface CampusLandmark {
  id: string;
  label: string;
  x: number;
  y: number;
}

export const CAMPUS_MAP_NODES: CampusMapNode[] = [
  // Northern apex (#16 산학협력원, #15 학군단)
  { code: 'sanhak', shortLabel: '산학협력원', mobileLabel: '산학', x: 49.0, y: 6.8, tier: 'major' },
  { code: 'rotc', shortLabel: '학군단', mobileLabel: '학군', x: 38.0, y: 19.5, tier: 'minor' },

  // West engineering & science cluster (#14 팔달, #13 토목, #9 서관, #10 동관, #8 화공, #5 원천, #4 에너지)
  { code: 'paldal', shortLabel: '팔달관', mobileLabel: '팔달', x: 31.8, y: 26.5, tier: 'major' },
  { code: 'tosil', shortLabel: '토목실험동', mobileLabel: '토실', x: 19.5, y: 29.8, tier: 'minor' },
  { code: 'east', shortLabel: '동관', mobileLabel: '동관', x: 24.8, y: 34.8, tier: 'minor' },
  {
    code: 'west',
    shortLabel: '서관',
    mobileLabel: '서관',
    x: 13.6,
    y: 36.2,
    tier: 'major',
    mobileCompact: true,
  },
  { code: 'hwasil', shortLabel: '화공실험동', mobileLabel: '화실', x: 12.8, y: 41.0, tier: 'minor' },
  { code: 'woncheon', shortLabel: '원천관', mobileLabel: '원천', x: 22.0, y: 44.5, tier: 'major' },
  {
    code: 'energy',
    shortLabel: '에너지센터',
    mobileLabel: '전산',
    x: 10.9,
    y: 50.8,
    tier: 'major',
    mobileCompact: true,
  },

  // Central academic core (#24 신학생회관, #25 성호관, #29 율곡관)
  { code: 'shinhak', shortLabel: '신학생회관', mobileLabel: '신학', x: 50.8, y: 39.8, tier: 'minor' },
  { code: 'seongho', shortLabel: '성호관', mobileLabel: '성호', x: 41.5, y: 44.8, tier: 'major' },
  // 율곡은 연암과 Y가 비슷해 좌측으로 소폭 밀어 핀 겹침을 줄인다.
  { code: 'yulgok', shortLabel: '율곡관', mobileLabel: '율곡', x: 53.4, y: 51.2, tier: 'major' },

  // East academic ridge (#53 혜강관, #30 다산관, #31 약학관, #33 연암관)
  { code: 'hyegang', shortLabel: '혜강관', mobileLabel: '혜강', x: 77.8, y: 33.2, tier: 'major' },
  // 다산은 혜강·연암 사이에서 좌상단으로 소폭 오프셋 (공식 좌표 오차 80px 이내)
  { code: 'dasan', shortLabel: '다산관', mobileLabel: '다산', x: 66.6, y: 39.0, tier: 'major' },
  {
    code: 'pharmacy',
    shortLabel: '약학관',
    mobileLabel: '약학',
    x: 78.8,
    y: 42.5,
    tier: 'major',
    mobileCompact: true,
  },
  { code: 'yeonam', shortLabel: '연암관', mobileLabel: '연암', x: 69.8, y: 50.8, tier: 'major' },

  // South sports & medical belt (#40 송재관, #50 홍재관, #37 체육관)
  { code: 'songjae', shortLabel: '송재관', mobileLabel: '송재', x: 68.7, y: 64.2, tier: 'major' },
  { code: 'hongjae', shortLabel: '홍재관', mobileLabel: '홍재', x: 80.0, y: 69.2, tier: 'minor' },
  { code: 'gym', shortLabel: '체육관', mobileLabel: '체육', x: 44.0, y: 75.2, tier: 'minor' },
];

export const CAMPUS_LANDMARKS: CampusLandmark[] = [
  { id: 'dorms', label: '기숙사 단지', x: 55.2, y: 21.5 },
  { id: 'library', label: '중앙도서관', x: 29.2, y: 56.8 },
  { id: 'amphitheater', label: '노천극장', x: 44.8, y: 57.0 },
  { id: 'stadium', label: '대운동장', x: 30.6, y: 72.5 },
  { id: 'hospital', label: '아주대병원', x: 71.0, y: 80.5 },
  { id: 'gate', label: '정문', x: 20.8, y: 79.8 },
];
