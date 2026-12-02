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

/** 즐겨찾기가 비어 있을 때 기능을 알려 주는 카드. 닫으면 이 브라우저에서는 다시 보이지 않습니다. */
function FavoritesHint({ onDismiss }: { onDismiss: () => void }) {
  return (
    <section className="px-5 pt-4">
      <div className="relative flex items-center gap-3 rounded-[16px] border border-[#ECEEF2] bg-[#F8F9FA] py-3 pr-10 pl-3">
        <img
          src={`${import.meta.env.BASE_URL}illustrations/found-room.webp`}
          alt=""
          width={480}
          height={480}
          loading="lazy"
          className="h-[76px] w-[76px] shrink-0 select-none"
          draggable={false}
        />
        <div className="min-w-0">
          <p className="text-[14px] font-bold text-grey-900">자주 가는 강의실이 있나요?</p>
          <p className="mt-0.5 text-[13px] leading-snug text-grey-700">
            강의실을 열고{' '}
            <Star
              className="-mt-0.5 inline h-3.5 w-3.5 text-brand"
              strokeWidth={2}
              aria-label="별"
            />
            를 누르면 여기서 바로 빈 시간을 볼 수 있어요.
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="안내 닫기"
          className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full text-grey-500 hover:bg-grey-200 hover:text-grey-900"
        >
          <X className="h-4 w-4" strokeWidth={2} />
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
    <section>
      <div className="px-5 pt-6 pb-2">
        <h2 className="text-[19px] font-bold text-grey-900">즐겨찾기</h2>
      </div>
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
