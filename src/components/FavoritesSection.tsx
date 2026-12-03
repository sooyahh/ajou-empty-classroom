import { useState } from 'react';
import { Star, X } from 'lucide-react';
import type { Classroom, RoomAvailability, RoomPolicySummary } from '../types/timetable';
import { RoomRow } from './RoomRow';
import type { ListTimeline } from './RoomTimeline';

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

const HINT_DISMISSED_KEY = 'ajou_empty_favorites_hint_dismissed_v1';

function loadHintDismissed(): boolean {
  try {
    return localStorage.getItem(HINT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** 즐겨찾기가 비어 있을 때 기능을 알려 주는 슬림 카드. 닫으면 이 브라우저에서는 다시 보이지 않습니다. */
function FavoritesHint({ onDismiss }: { onDismiss: () => void }) {
  return (
    <section className="px-3.5 pt-2.5">
      <div className="relative flex items-center gap-2.5 rounded-[14px] glass-card py-2.5 pr-9 pl-3.5 text-[12.5px]">
        <Star className="h-4 w-4 shrink-0 text-brand" strokeWidth={2} aria-hidden="true" />
        <p className="min-w-0 truncate text-grey-700">
          <b className="font-semibold text-grey-900">자주 가는 강의실</b>을 별표(★)로 즐겨찾기해
          보세요.
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="안내 닫기"
          className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-grey-500 hover:bg-grey-200/70 hover:text-grey-900"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>
    </section>
  );
}

export function FavoritesSection({ items, onSelectRoom, timeline }: FavoritesSectionProps) {
  const [hintDismissed, setHintDismissed] = useState(loadHintDismissed);

  if (items.length === 0) {
    if (hintDismissed) return null;
    return (
      <FavoritesHint
        onDismiss={() => {
          setHintDismissed(true);
          try {
            localStorage.setItem(HINT_DISMISSED_KEY, '1');
          } catch {
            // 저장이 막힌 환경에서는 이번 방문 동안만 숨긴다
          }
        }}
      />
    );
  }

  return (
    <section className="px-3.5 pt-3">
      <div className="rounded-[20px] glass-card p-4">
        <div className="pb-2">
          <h2 className="text-[17px] font-extrabold text-grey-900">즐겨찾기</h2>
        </div>
        <div className="divide-y divide-grey-200/50">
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
      </div>
    </section>
  );
}
