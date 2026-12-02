export interface FloorOption {
  floor: number;
  label: string;
}

interface FloorChipsProps {
  floors: readonly FloorOption[];
  selected: number | 'all';
  onSelect: (floor: number | 'all') => void;
  className?: string;
}

/** 건물 안 층 선택 칩 (선택한 건물 헤더·전체 캠퍼스의 건물 그룹 공용) */
export function FloorChips({ floors, selected, onSelect, className = '' }: FloorChipsProps) {
  if (floors.length < 2) return null;
  const chip = (active: boolean) =>
    `tactile-press h-7 shrink-0 rounded-full px-3 text-[13px] font-medium ${
      active ? 'bg-filter text-filter-text' : 'bg-[#F3F4F6] text-[#374151] hover:bg-grey-200'
    }`;
  return (
    <div
      className={`scroll-fade-x flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar ${className}`}
    >
      <button type="button" onClick={() => onSelect('all')} className={chip(selected === 'all')}>
        전체 층
      </button>
      {floors.map((f) => (
        <button
          key={f.floor}
          type="button"
          onClick={() => onSelect(f.floor)}
          className={chip(selected === f.floor)}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

/** 강의실 목록에서 층 목록(낮은 층부터)을 뽑습니다. */
export function collectFloors(
  rooms: readonly { floor: number; floorLabel: string }[],
): FloorOption[] {
  const map = new Map<number, string>();
  for (const r of rooms) map.set(r.floor, r.floorLabel);
  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([floor, label]) => ({ floor, label }));
}
