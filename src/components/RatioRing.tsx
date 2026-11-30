export type EmptyTone = 'many' | 'few' | 'none';

/** 빈 강의실 비율 → 색 단계. 절반 이상 초록, 일부 주황, 0곳 빨강. */
export function getEmptyTone(empty: number, total: number): EmptyTone {
  if (empty <= 0 || total <= 0) return 'none';
  return empty / total >= 0.5 ? 'many' : 'few';
}

export const TONE_TEXT: Record<EmptyTone, string> = {
  many: 'text-sage',
  few: 'text-ochre',
  none: 'text-vermilion',
};

const TONE_STROKE: Record<EmptyTone, string> = {
  many: 'stroke-sage',
  few: 'stroke-ochre-dot',
  none: 'stroke-vermilion',
};

interface RatioRingProps {
  empty: number;
  total: number;
  /** 바깥 지름(px) */
  size: number;
  /** 링 두께(px) */
  thickness: number;
  /** 가운데에 퍼센트 표시 */
  showPercent?: boolean;
  /** 선택된 마커처럼 브랜드 배경 위에 올릴 때 흰색 링 */
  inverted?: boolean;
  className?: string;
}

/** 건물 빈 강의실 비율을 원형으로 표시합니다 (지도 마커·건물 헤더 공용). */
export function RatioRing({
  empty,
  total,
  size,
  thickness,
  showPercent = false,
  inverted = false,
  className = '',
}: RatioRingProps) {
  const ratio = total > 0 ? Math.min(1, Math.max(0, empty / total)) : 0;
  const tone = getEmptyTone(empty, total);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const percent = Math.round(ratio * 100);

  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center ${className}`}
      style={{ width: size, height: size }}
      role={showPercent ? 'img' : undefined}
      aria-label={showPercent ? `빈 강의실 ${percent}%` : undefined}
      aria-hidden={showPercent ? undefined : true}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={thickness}
          className={inverted ? 'stroke-on-color/35' : 'stroke-grey-200'}
        />
        {ratio > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={thickness}
            strokeLinecap="round"
            strokeDasharray={`${c * ratio} ${c}`}
            className={inverted ? 'stroke-on-color' : TONE_STROKE[tone]}
          />
        )}
      </svg>
      {showPercent && (
        <span
          className={`absolute font-extrabold tracking-tight ${percent >= 100 ? 'text-[11px]' : 'text-[13px]'} ${
            inverted ? 'text-on-color' : TONE_TEXT[tone]
          }`}
        >
          {percent}%
        </span>
      )}
    </span>
  );
}

/** 건물 제목 + "N개 강의실 중 M곳 비어 있음" + 원형 비율 (목록 건물 헤더 공용) */
export function BuildingRatioSummary({ empty, total }: { empty: number; total: number }) {
  const tone = getEmptyTone(empty, total);
  return (
    <p className="mt-0.5 text-[13.5px] text-grey-600">
      {total}개 강의실 중 <b className={`font-bold ${TONE_TEXT[tone]}`}>{empty}곳</b> 비어 있음
    </p>
  );
}
