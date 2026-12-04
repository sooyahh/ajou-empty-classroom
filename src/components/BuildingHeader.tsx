import { ArrowLeft } from 'lucide-react';
import type { BuildingInfo, RoomAccessPolicy } from '../types/timetable';
import { BuildingRatioSummary, RatioRing } from './RatioRing';

/** 건물 이름 옆 출입 정책 배지 (예: '시험기간 통제') */
export function BuildingBadge({ policy }: { policy: RoomAccessPolicy | null }) {
  if (!policy?.shortBadge) return null;
  return (
    <span
      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        policy.level === 'RESTRICTED'
          ? 'bg-vermilion-soft text-vermilion'
          : 'bg-ochre-soft text-ochre'
      }`}
    >
      {policy.shortBadge}
    </span>
  );
}

const VARIANTS = {
  /** PC 오른쪽 패널 위쪽 */
  dock: {
    back: 'inline-flex items-center gap-1 text-[13px] font-medium text-grey-500 hover:text-grey-900',
    backStroke: 1.75,
    title: 'truncate text-[22px] font-extrabold tracking-tight text-grey-900',
    ringSize: 56,
  },
  /** 모바일 목록 안 카드 */
  card: {
    back: 'inline-flex items-center gap-1 text-[13px] font-semibold text-grey-600 hover:text-grey-900',
    backStroke: 2,
    title: 'truncate text-[19px] font-extrabold text-grey-900',
    ringSize: 52,
  },
} as const;

interface SelectedBuildingHeaderProps {
  building: BuildingInfo;
  stats: { empty: number; total: number };
  badge: RoomAccessPolicy | null;
  onBack: () => void;
  variant: keyof typeof VARIANTS;
}

/** 건물을 골랐을 때: '← 전체 캠퍼스' 버튼, 건물 이름·배지, 빈 강의실 비율 */
export function SelectedBuildingHeader({
  building,
  stats,
  badge,
  onBack,
  variant,
}: SelectedBuildingHeaderProps) {
  const v = VARIANTS[variant];
  return (
    <>
      <button type="button" onClick={onBack} className={v.back}>
        <ArrowLeft className="h-3.5 w-3.5" strokeWidth={v.backStroke} />
        전체 캠퍼스
      </button>
      <div className="mt-1.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className={v.title}>{building.name}</h2>
            <BuildingBadge policy={badge} />
          </div>
          <BuildingRatioSummary empty={stats.empty} total={stats.total} />
        </div>
        <RatioRing
          empty={stats.empty}
          total={stats.total}
          size={v.ringSize}
          thickness={6}
          showPercent
        />
      </div>
    </>
  );
}
