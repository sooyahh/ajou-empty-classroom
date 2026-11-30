import type { Classroom, RoomAvailability, RoomPolicySummary } from '../types/timetable';
import { RoomRow } from './RoomRow';
import { TimelineAxis, type ListTimeline } from './RoomTimeline';

interface FavoriteItem {
  room: Classroom;
  availability: RoomAvailability;
  policySummary?: RoomPolicySummary;
}

interface FavoritesSectionProps {
  items: FavoriteItem[];
  onSelectRoom: (room: Classroom) => void;
  timeline?: ListTimeline;
}

export function FavoritesSection({ items, onSelectRoom, timeline }: FavoritesSectionProps) {
  if (items.length === 0) return null;

  return (
    <section>
      <div className="px-5 pt-6 pb-2">
        <h2 className="text-[19px] font-bold text-grey-900">즐겨찾기</h2>
      </div>
      {timeline && <TimelineAxis timeline={timeline} />}
      <div>
        {items.map(({ room, availability, policySummary }) => (
          <RoomRow
            key={room.id}
            room={room}
            availability={availability}
            policySummary={policySummary}
            showBuildingName
            timeline={timeline}
            onSelect={onSelectRoom}
          />
        ))}
      </div>
      <div className="mt-2 h-2 bg-grey-100" />
    </section>
  );
}
