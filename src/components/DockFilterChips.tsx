import type { ReactNode } from 'react';
import type { MinFreeFilter } from './FilterPanel';

const MIN_FREE_CHIPS: readonly (readonly [MinFreeFilter, string])[] = [
  ['now', '지금 빈 곳'],
  ['60', '1시간 이상'],
  ['120', '2시간 이상'],
  ['180', '3시간 이상'],
  ['rest', '오늘 계속'],
];

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`tactile-press h-8 shrink-0 rounded-full px-3 text-[13px] font-semibold ${
        active
          ? 'bg-filter text-filter-text'
          : 'bg-white/65 text-grey-800 ring-1 ring-white/80 hover:bg-white/85'
      }`}
    >
      {children}
    </button>
  );
}

interface DockFilterChipsProps {
  minFree: MinFreeFilter;
  onChangeMinFree: (value: MinFreeFilter) => void;
  excludeSpecial: boolean;
  onToggleExcludeSpecial: () => void;
  excludeRestricted: boolean;
  onToggleExcludeRestricted: () => void;
}

/** PC 오른쪽 패널의 가로 필터 버튼 줄 (모바일은 FilterPanel 사용) */
export function DockFilterChips({
  minFree,
  onChangeMinFree,
  excludeSpecial,
  onToggleExcludeSpecial,
  excludeRestricted,
  onToggleExcludeRestricted,
}: DockFilterChipsProps) {
  return (
    <div className="scroll-fade-x hidden gap-1.5 overflow-x-auto px-5 pb-3.5 no-scrollbar lg:flex">
      {MIN_FREE_CHIPS.map(([val, label]) => {
        const active = minFree === val;
        return (
          <Chip key={val} active={active} onClick={() => onChangeMinFree(active ? 'all' : val)}>
            {label}
          </Chip>
        );
      })}
      <Chip active={excludeSpecial} onClick={onToggleExcludeSpecial}>
        실습실 제외
      </Chip>
      <Chip active={excludeRestricted} onClick={onToggleExcludeRestricted}>
        제한 공간 제외
      </Chip>
    </div>
  );
}
