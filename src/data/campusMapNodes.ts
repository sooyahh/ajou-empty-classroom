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
  // Upper engineering & research hillside
  { code: 'paldal', shortLabel: '팔달관', mobileLabel: '팔달', x: 45.0, y: 16.5, tier: 'major' },
  { code: 'hyegang', shortLabel: '혜강관', mobileLabel: '혜강', x: 59.0, y: 19.5, tier: 'major' },
  { code: 'sanhak', shortLabel: '산학협력원', mobileLabel: '산학', x: 74.2, y: 18.5, tier: 'major' },
  { code: 'tosil', shortLabel: '토목실험동', mobileLabel: '토실', x: 21.0, y: 20.5, tier: 'minor' },
  {
    code: 'energy',
    shortLabel: '에너지센터',
    mobileLabel: '전산',
    x: 36.0,
    y: 26.8,
    tier: 'major',
    mobileCompact: true,
  },
  { code: 'hwasil', shortLabel: '화공실험동', mobileLabel: '화실', x: 24.2, y: 29.5, tier: 'minor' },

  // Science & central-upper belt
  { code: 'east', shortLabel: '동관', mobileLabel: '동관', x: 53.5, y: 33.5, tier: 'minor' },
  { code: 'woncheon', shortLabel: '원천관', mobileLabel: '원천', x: 44.0, y: 35.5, tier: 'major' },
  { code: 'yulgok', shortLabel: '율곡관', mobileLabel: '율곡', x: 64.8, y: 36.5, tier: 'major' },
  {
    code: 'west',
    shortLabel: '서관',
    mobileLabel: '서관',
    x: 31.3,
    y: 38.0,
    tier: 'major',
    mobileCompact: true,
  },

  // Central & east academic ridge + west sports/union
  { code: 'dasan', shortLabel: '다산관', mobileLabel: '다산', x: 76.2, y: 42.8, tier: 'major' },
  { code: 'rotc', shortLabel: '학군단', mobileLabel: '학군', x: 10.6, y: 43.0, tier: 'minor' },
  { code: 'shinhak', shortLabel: '신학생회관', mobileLabel: '신학', x: 33.2, y: 51.0, tier: 'minor' },
  { code: 'seongho', shortLabel: '성호관', mobileLabel: '성호', x: 58.0, y: 51.5, tier: 'major' },
  { code: 'gym', shortLabel: '체육관', mobileLabel: '체육', x: 15.3, y: 53.0, tier: 'minor' },
  { code: 'yeonam', shortLabel: '연암관', mobileLabel: '연암', x: 84.8, y: 54.0, tier: 'major' },

  // South-east pharmacy & medical campus
  { code: 'pharmacy', shortLabel: '약학관', mobileLabel: '약학', x: 72.2, y: 66.0, tier: 'major' },
  { code: 'songjae', shortLabel: '송재관', mobileLabel: '송재', x: 63.8, y: 76.5, tier: 'major' },
  { code: 'hongjae', shortLabel: '홍재관', mobileLabel: '홍재', x: 80.2, y: 76.2, tier: 'minor' },
];

export const CAMPUS_LANDMARKS: CampusLandmark[] = [
  { id: 'library', label: '중앙도서관', x: 45.2, y: 54.8 },
  { id: 'stadium', label: '대운동장', x: 17.0, y: 73.0 },
  { id: 'gate', label: '정문', x: 28.6, y: 90.0 },
];
