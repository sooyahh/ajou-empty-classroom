import { ChevronDown } from 'lucide-react';
import type { BuildingInfo } from '../types/timetable';

export type MinFreeFilter = 'all' | 'now' | '60' | '120' | '180' | 'rest';

interface FilterPanelProps {
  buildings: BuildingInfo[];
  selectedBuilding: string;
  onSelectBuilding: (code: string) => void;
  availableFloors: { floor: number; label: string }[];
  selectedFloor: number | 'all';
  onSelectFloor: (floor: number | 'all') => void;
  minFree: MinFreeFilter;
  onChangeMinFree: (f: MinFreeFilter) => void;
  excludeSpecial: boolean;
  onToggleExcludeSpecial: (v: boolean) => void;
  excludeRestricted: boolean;
  onToggleExcludeRestricted: (v: boolean) => void;
}

const FREE_CHIPS: readonly (readonly [MinFreeFilter, string])[] = [
  ['now', '지금 빈 곳'],
  ['60', '1시간 이상'],
  ['120', '2시간 이상'],
  ['180', '3시간 이상'],
  ['rest', '오늘 계속 비는 곳'],
];

const CHIP_BASE =
  'tactile-press h-9 shrink-0 rounded-full px-3.5 text-[13.5px] font-semibold';
const CHIP_OFF = 'bg-white/65 text-grey-800 ring-1 ring-white/80 hover:bg-white/85';
const CHIP_ON = 'bg-filter text-filter-text';

export function FilterPanel({
  buildings,
  selectedBuilding,
  onSelectBuilding,
  availableFloors,
  selectedFloor,
  onSelectFloor,
  minFree,
  onChangeMinFree,
  excludeSpecial,
  onToggleExcludeSpecial,
  excludeRestricted,
  onToggleExcludeRestricted,
}: FilterPanelProps) {
  const buildingActive = selectedBuilding !== 'all';
  const floorActive = selectedFloor !== 'all';

  const selectedBuildingLabel = buildingActive
    ? (buildings.find((b) => b.code === selectedBuilding)?.name ?? '전체 건물')
    : '전체 건물';

  const selectedFloorLabel = floorActive
    ? (availableFloors.find((f) => f.floor === selectedFloor)?.label ?? '전체 층')
    : '전체 층';

  return (
    <div className="scroll-fade-x flex gap-2 overflow-x-auto px-5 pt-0 pb-3 no-scrollbar">
      {/* 건물 선택 칩 */}
      <div
        className={`relative inline-flex shrink-0 items-center gap-1 ${CHIP_BASE} ${
          buildingActive ? CHIP_ON : CHIP_OFF
        }`}
      >
        <span>{selectedBuildingLabel}</span>
        <ChevronDown
          className={`h-4 w-4 ${buildingActive ? 'text-filter-text' : 'text-grey-600'}`}
          strokeWidth={1.75}
        />
        <select
          aria-label="건물 선택"
          value={selectedBuilding}
          onChange={(e) => onSelectBuilding(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        >
          <option value="all" className="bg-white text-grey-900">
            전체 건물
          </option>
          {buildings.map((b) => (
            <option key={b.code} value={b.code} className="bg-white text-grey-900">
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {/* 층 선택 칩 */}
      {buildingActive && availableFloors.length > 1 && (
        <div
          className={`relative inline-flex shrink-0 items-center gap-1 ${CHIP_BASE} ${
            floorActive ? CHIP_ON : CHIP_OFF
          }`}
        >
          <span>{selectedFloorLabel}</span>
          <ChevronDown
            className={`h-4 w-4 ${floorActive ? 'text-filter-text' : 'text-grey-600'}`}
            strokeWidth={1.75}
          />
          <select
            aria-label="층 선택"
            value={selectedFloor === 'all' ? 'all' : String(selectedFloor)}
            onChange={(e) => {
              const v = e.target.value;
              onSelectFloor(v === 'all' ? 'all' : Number(v));
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          >
            <option value="all" className="bg-white text-grey-900">
              전체 층
            </option>
            {availableFloors.map((f) => (
              <option key={f.floor} value={String(f.floor)} className="bg-white text-grey-900">
                {f.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* 여유 시간 토글 칩 */}
      {FREE_CHIPS.map(([val, label]) => {
        const active = minFree === val;
        return (
          <button
            key={val}
            type="button"
            onClick={() => onChangeMinFree(active ? 'all' : val)}
            className={`${CHIP_BASE} ${active ? CHIP_ON : CHIP_OFF}`}
          >
            {label}
          </button>
        );
      })}

      {/* 실습실 제외 토글 칩 */}
      <button
        type="button"
        onClick={() => onToggleExcludeSpecial(!excludeSpecial)}
        className={`${CHIP_BASE} ${excludeSpecial ? CHIP_ON : CHIP_OFF}`}
      >
        실습실 제외
      </button>

      {/* 제한 공간 제외 토글 칩 */}
      <button
        type="button"
        onClick={() => onToggleExcludeRestricted(!excludeRestricted)}
        className={`${CHIP_BASE} ${excludeRestricted ? CHIP_ON : CHIP_OFF}`}
      >
        제한 공간 제외
      </button>
    </div>
  );
}
