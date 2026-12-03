import { describe, expect, it } from 'vitest';
import { CAMPUS_LANDMARKS, CAMPUS_MAP_NODES, type CampusMapNode } from './campusMapNodes';

/**
 * 캠퍼스 지도 좌표 회귀 테스트
 *
 * 기준: 아주대학교 공식 캠퍼스맵(https://www.ajou.ac.kr/kr/intro/way01.do)의 건물별 위도·경도
 * (2026-11-30 수집). `campus-map-official-3d.webp`는 북쪽이 위인 비스듬한 3D 뷰이므로,
 * 지도 x(%)는 경도(동쪽 ↑)와, 지도 y(%)는 위도(북쪽 ↓)와 같은 방향으로 움직여야 합니다.
 *
 * 좌표를 고쳐서 아래 KNOWN_ISSUES 항목이 해결되면, 해당 항목을 목록에서 지워 테스트를 다시 켜세요.
 */

/** 공식 캠퍼스맵 번호와 위도·경도 (buildingCode 기준) */
const OFFICIAL_COORDS: Record<string, { no: number; lat: number; lng: number }> = {
  energy: { no: 4, lat: 37.282358, lng: 127.042647 },
  woncheon: { no: 5, lat: 37.282947, lng: 127.043461 },
  hwasil: { no: 8, lat: 37.283278, lng: 127.042716 },
  west: { no: 9, lat: 37.283683, lng: 127.042676 },
  east: { no: 10, lat: 37.283764, lng: 127.043765 },
  tosil: { no: 13, lat: 37.284248, lng: 127.04329 },
  paldal: { no: 14, lat: 37.284318, lng: 127.044403 },
  rotc: { no: 15, lat: 37.285223, lng: 127.044964 },
  sanhak: { no: 16, lat: 37.286461, lng: 127.045753 },
  shinhak: { no: 24, lat: 37.2832, lng: 127.045954 }, // 학생회관2
  seongho: { no: 25, lat: 37.282701, lng: 127.045208 },
  yulgok: { no: 29, lat: 37.2821, lng: 127.046309 },
  dasan: { no: 30, lat: 37.28286, lng: 127.047675 },
  pharmacy: { no: 31, lat: 37.282871, lng: 127.048147 },
  yeonam: { no: 33, lat: 37.282105, lng: 127.047696 },
  gym: { no: 37, lat: 37.279961, lng: 127.045402 },
  songjae: { no: 40, lat: 37.280679, lng: 127.047294 },
  hongjae: { no: 50, lat: 37.281556, lng: 127.04793 },
  hyegang: { no: 53, lat: 37.283554, lng: 127.04838 },
};

const OFFICIAL_LANDMARKS: Record<string, { no: number; lat: number; lng: number }> = {
  gate: { no: 1, lat: 37.279902, lng: 127.04371 },
  dorms: { no: 20, lat: 37.284827, lng: 127.046116 }, // 용지관 기준
  library: { no: 27, lat: 37.281376, lng: 127.044175 },
  amphitheater: { no: 28, lat: 37.28169, lng: 127.045387 },
  stadium: { no: 38, lat: 37.280517, lng: 127.04436 },
  hospital: { no: 41, lat: 37.279411, lng: 127.047584 },
};

/**
 * 알려진 불일치 예외 목록 — 2026-12-03 전 구역 3D 지도·좌표 보정 완료로 전건 해소됨.
 * 키 형식 — 순서: `order:<a>/<b>:<x|y>`, 오차: `offset:<code>`
 */
const KNOWN_ISSUES = new Set<string>([]);

const IMAGE_W = 1800;
const IMAGE_H = 1005;
const LAT0 = 37.2826;
const M_PER_DEG_LNG = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const M_PER_DEG_LAT = 110_540;

/** 공식 위도·경도를 미터 단위 평면 좌표로 (x: 동쪽 +, y: 남쪽 +) */
function toMeters(p: { lat: number; lng: number }): [number, number] {
  return [(p.lng - 127.0457) * M_PER_DEG_LNG, (LAT0 - p.lat) * M_PER_DEG_LAT];
}

/** 순서를 검사할 이웃 거리(m)와, 실제로 의미 있는 차이로 볼 최소 간격(m) */
const NEIGHBOR_RADIUS_M = 250;
const MIN_SEPARATION_M = { x: 20, y: 40 };
/** 지도에서 반대 방향으로 이만큼(%) 넘게 벗어나야 순서가 뒤집힌 것으로 판단 */
const ORDER_TOLERANCE_PCT = 0.5;
/** 공식 좌표를 지도에 투영한 위치와 현재 위치 사이의 허용 오차(px, 원본 1800×1005 기준) */
const MAX_OFFSET_PX = 80;

function solve3(a: number[][], b: number[]): number[] {
  const m = a.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const f = m[r][i] / m[i][i];
      for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c];
    }
  }
  return [0, 1, 2].map((i) => m[i][3] / m[i][i]);
}

/** 공식 좌표(m) → 지도 픽셀로 가는 아핀 변환을 최소제곱으로 구합니다. */
function fitAffine(nodes: CampusMapNode[]) {
  const ata = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const atx = [0, 0, 0];
  const aty = [0, 0, 0];
  for (const node of nodes) {
    const [mx, my] = toMeters(OFFICIAL_COORDS[node.code]);
    const row = [mx, my, 1];
    const px = (node.x * IMAGE_W) / 100;
    const py = (node.y * IMAGE_H) / 100;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) ata[i][j] += row[i] * row[j];
      atx[i] += row[i] * px;
      aty[i] += row[i] * py;
    }
  }
  const cx = solve3(ata, atx);
  const cy = solve3(ata, aty);
  return (p: { lat: number; lng: number }): [number, number] => {
    const [mx, my] = toMeters(p);
    return [cx[0] * mx + cx[1] * my + cx[2], cy[0] * mx + cy[1] * my + cy[2]];
  };
}

const nodeByCode = new Map(CAMPUS_MAP_NODES.map((n) => [n.code, n]));

describe('캠퍼스 지도 노드 기본 계약', () => {
  it('건물 코드가 중복 없이 공식 좌표 목록과 정확히 일치한다', () => {
    const codes = CAMPUS_MAP_NODES.map((n) => n.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect([...codes].sort()).toEqual(Object.keys(OFFICIAL_COORDS).sort());
  });

  it('모든 좌표가 지도 이미지 안(0~100%)에 있다', () => {
    for (const p of [...CAMPUS_MAP_NODES, ...CAMPUS_LANDMARKS]) {
      expect(p.x, `${'code' in p ? p.code : p.id}.x`).toBeGreaterThanOrEqual(0);
      expect(p.x, `${'code' in p ? p.code : p.id}.x`).toBeLessThanOrEqual(100);
      expect(p.y, `${'code' in p ? p.code : p.id}.y`).toBeGreaterThanOrEqual(0);
      expect(p.y, `${'code' in p ? p.code : p.id}.y`).toBeLessThanOrEqual(100);
    }
  });
  it('알려진 좌표 불일치 예외(KNOWN_ISSUES)가 비어 있다', () => {
    expect(KNOWN_ISSUES.size).toBe(0);
  });

  it('주요 랜드마크와 이웃 건물의 상대 위치가 실제 지리와 같다', () => {
    const landmarkById = new Map(CAMPUS_LANDMARKS.map((l) => [l.id, l]));
    const hospital = landmarkById.get('hospital')!;
    const library = landmarkById.get('library')!;
    const amphitheater = landmarkById.get('amphitheater')!;
    const songjae = nodeByCode.get('songjae')!;
    const hongjae = nodeByCode.get('hongjae')!;
    const woncheon = nodeByCode.get('woncheon')!;
    const seongho = nodeByCode.get('seongho')!;

    // 아주대병원은 송재관·홍재관보다 남쪽에 위치
    expect(hospital.y).toBeGreaterThan(songjae.y);
    expect(hospital.y).toBeGreaterThan(hongjae.y);
    // 중앙도서관은 원천관보다 남쪽, 노천극장보다 서쪽·남쪽에 위치
    expect(library.y).toBeGreaterThan(woncheon.y);
    expect(library.x).toBeLessThan(amphitheater.x);
    expect(library.y).toBeGreaterThan(amphitheater.y);
    // 노천극장은 성호관보다 남동쪽에 위치
    expect(amphitheater.x).toBeGreaterThan(seongho.x);
    expect(amphitheater.y).toBeGreaterThan(seongho.y);
  });
});

describe('이웃 건물 간 상하·좌우 순서가 실제 지리와 같다', () => {
  const codes = Object.keys(OFFICIAL_COORDS);
  const cases: { key: string; a: string; b: string; axis: 'x' | 'y' }[] = [];
  for (let i = 0; i < codes.length; i++) {
    for (let j = i + 1; j < codes.length; j++) {
      const [a, b] = [codes[i], codes[j]];
      const [ax, ay] = toMeters(OFFICIAL_COORDS[a]);
      const [bx, by] = toMeters(OFFICIAL_COORDS[b]);
      if (Math.hypot(ax - bx, ay - by) > NEIGHBOR_RADIUS_M) continue;
      if (Math.abs(bx - ax) >= MIN_SEPARATION_M.x) cases.push({ key: `order:${a}/${b}:x`, a, b, axis: 'x' });
      if (Math.abs(by - ay) >= MIN_SEPARATION_M.y) cases.push({ key: `order:${a}/${b}:y`, a, b, axis: 'y' });
    }
  }

  for (const { key, a, b, axis } of cases) {
    const [ax, ay] = toMeters(OFFICIAL_COORDS[a]);
    const [bx, by] = toMeters(OFFICIAL_COORDS[b]);
    const realDelta = axis === 'x' ? bx - ax : by - ay;
    const dirLabel = axis === 'x' ? (realDelta > 0 ? '오른쪽(동)' : '왼쪽(서)') : realDelta > 0 ? '아래(남)' : '위(북)';
    const test = KNOWN_ISSUES.has(key) ? it.skip : it;
    test(`${a} 기준 ${b}는 ${dirLabel}에 있다 [${key}]`, () => {
      const na = nodeByCode.get(a)!;
      const nb = nodeByCode.get(b)!;
      const mapDelta = axis === 'x' ? nb.x - na.x : nb.y - na.y;
      // 실제 방향과 반대로 허용치 이상 벗어나면 실패
      expect(
        Math.sign(realDelta) * mapDelta,
        `${b}가 ${a}보다 ${dirLabel}에 있어야 하는데 지도에서는 ${axis}축으로 ${mapDelta.toFixed(1)}%p 차이`,
      ).toBeGreaterThan(-ORDER_TOLERANCE_PCT);
    });
  }
});

describe('공식 좌표를 지도에 투영한 위치와 현재 위치의 오차가 허용 범위 안이다', () => {
  // 알려진 이슈 건물은 변환 추정에서 빼서, 틀린 좌표가 기준을 끌어당기지 않게 합니다.
  const reference = CAMPUS_MAP_NODES.filter((n) => !KNOWN_ISSUES.has(`offset:${n.code}`));
  const project = fitAffine(reference);

  const targets = [
    ...CAMPUS_MAP_NODES.map((n) => ({ id: n.code, x: n.x, y: n.y, official: OFFICIAL_COORDS[n.code] })),
    ...CAMPUS_LANDMARKS.filter((l) => l.id in OFFICIAL_LANDMARKS).map((l) => ({
      id: l.id,
      x: l.x,
      y: l.y,
      official: OFFICIAL_LANDMARKS[l.id],
    })),
  ];

  for (const t of targets) {
    const key = `offset:${t.id}`;
    const test = KNOWN_ISSUES.has(key) ? it.skip : it;
    test(`${t.id} (공식 #${t.official.no}) 오차 ${MAX_OFFSET_PX}px 이하 [${key}]`, () => {
      const [ex, ey] = project(t.official);
      const dist = Math.hypot(ex - (t.x * IMAGE_W) / 100, ey - (t.y * IMAGE_H) / 100);
      expect(
        dist,
        `추정 위치 x=${((ex / IMAGE_W) * 100).toFixed(1)}%, y=${((ey / IMAGE_H) * 100).toFixed(1)}%`,
      ).toBeLessThanOrEqual(MAX_OFFSET_PX);
    });
  }
});
