import { ChevronRight } from 'lucide-react';
import type { Classroom } from '../types/timetable';
import type { EvaluatedRoom } from '../lib/roomFilters';
import type { RoomGroup } from '../hooks/useRoomListView';
import { BuildingBadge } from './BuildingHeader';
import { BuildingRatioSummary, RatioRing } from './RatioRing';
import { FloorChips } from './FloorChips';
import { RoomRow } from './RoomRow';
import type { ListTimeline } from './RoomTimeline';

/** 시간표 막대의 시간 범위 (예: '9~22시') */
function timelineHours(timeline: ListTimeline): string {
  return `${Math.floor(timeline.range.startMin / 60)}~${Math.floor(timeline.range.endMin / 60)}시`;
}

/** 필터 결과가 하나도 없을 때 */
export function EmptyRoomResult({ onResetFilters }: { onResetFilters: () => void }) {
  return (
    <div className="px-5 pt-10 pb-20 text-center">
      <img
        src={`${import.meta.env.BASE_URL}illustrations/empty-result.webp`}
        alt=""
        width={480}
        height={480}
        loading="lazy"
        className="mx-auto mb-4 h-44 w-44 select-none"
        draggable={false}
      />
      <p className="text-[16px] font-semibold text-grey-900">조건에 맞는 강의실이 없어요</p>
      <p className="mt-1 text-[14px] text-grey-500">
        필터를 줄이거나 다른 건물·시간을 골라 보세요.
      </p>
      <button
        type="button"
        onClick={onResetFilters}
        className="mt-5 h-10 rounded-full bg-grey-100 px-4 text-[14px] font-medium text-grey-800 hover:bg-grey-200"
      >
        필터 초기화
      </button>
    </div>
  );
}

/** 건물 하나를 골랐을 때의 강의실 전체 목록 카드 */
export function SelectedBuildingRoomsCard({
  rooms,
  timeline,
  onSelectRoom,
}: {
  rooms: EvaluatedRoom[];
  timeline: ListTimeline | null;
  onSelectRoom: (room: Classroom) => void;
}) {
  return (
    <div className="rounded-[20px] glass-card p-3.5">
      {timeline && (
        <div className="flex items-center justify-between px-1.5 pb-1.5 text-[11.5px] font-medium text-grey-500">
          <span>강의실 목록</span>
          <span className="tabular-nums">{timelineHours(timeline)}</span>
        </div>
      )}
      <div className="divide-y divide-grey-200/50">
        {rooms.map(({ room, availability, policySummary }) => (
          <RoomRow
            key={room.id}
            room={room}
            availability={availability}
            policySummary={policySummary}
            hideBuildingBadges
            timeline={timeline ?? undefined}
            onSelect={onSelectRoom}
          />
        ))}
      </div>
    </div>
  );
}

/** 전체 캠퍼스·검색 결과에서 건물마다 묶어 보여 주는 카드 */
export function BuildingGroupCard({
  group: g,
  onSelectBuilding,
  onSelectFloor,
  onSelectRoom,
}: {
  group: RoomGroup;
  onSelectBuilding: (code: string) => void;
  onSelectFloor: (code: string, floor: number | 'all') => void;
  onSelectRoom: (room: Classroom) => void;
}) {
  return (
    <section className="rounded-[20px] glass-card p-4">
      <div className="flex items-center justify-between gap-3 pb-2">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectBuilding(g.building.code)}
              className="inline-flex min-w-0 items-center gap-1 text-left text-[17px] font-extrabold text-grey-900 hover:text-brand"
            >
              <span className="truncate">{g.building.name}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-grey-400" strokeWidth={2} />
            </button>
            <BuildingBadge policy={g.buildingBadge} />
          </div>
          <BuildingRatioSummary empty={g.stats.empty} total={g.stats.total} />
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="tabular-nums text-[11.5px] font-medium text-grey-500">
            {timelineHours(g.timeline)}
          </span>
          <RatioRing
            empty={g.stats.empty}
            total={g.stats.total}
            size={44}
            thickness={5}
            showPercent
          />
        </div>
      </div>
      <FloorChips
        floors={g.floors}
        selected={g.floor}
        onSelect={(f) => onSelectFloor(g.building.code, f)}
        className="pb-1.5"
      />
      {g.visible.length === 0 && (
        <p className="py-4 text-[13.5px] text-grey-500">이 층에는 지금 빈 강의실이 없어요.</p>
      )}
      <div className="divide-y divide-grey-200/50">
        {g.visible.map(({ room, availability, policySummary }) => (
          <RoomRow
            key={room.id}
            room={room}
            availability={availability}
            policySummary={policySummary}
            hideBuildingBadges
            timeline={g.timeline}
            onSelect={onSelectRoom}
          />
        ))}
      </div>
      {g.hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => onSelectBuilding(g.building.code)}
          className="mt-1 flex w-full items-center justify-center gap-0.5 rounded-[12px] py-2.5 text-[13px] font-semibold text-grey-700 hover:bg-white/60"
        >
          {g.stats.total}곳 모두 보기
          <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
        </button>
      )}
    </section>
  );
}
