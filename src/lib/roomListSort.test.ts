import { describe, expect, it } from 'vitest';
import { compareRoomsForList, type RoomListSortItem } from './roomListSort';

function item(
  id: string,
  opts: {
    special?: boolean;
    status?: RoomListSortItem['availability']['status'];
    freeMinutes?: number;
    isFreeRestOfDay?: boolean;
    currentEndsInMinutes?: number | null;
    restricted?: boolean;
    caution?: boolean;
  } = {},
): RoomListSortItem & { id: string } {
  return {
    id,
    room: { isSpecialRoom: opts.special ?? false },
    availability: {
      status: opts.status ?? 'EMPTY',
      freeMinutes: opts.freeMinutes ?? 60,
      isFreeRestOfDay: opts.isFreeRestOfDay ?? false,
      currentEndsInMinutes: opts.currentEndsInMinutes ?? null,
    },
    policySummary: {
      hasRestricted: opts.restricted ?? false,
      hasCaution: opts.caution ?? false,
    },
  };
}

describe('compareRoomsForList', () => {
  it('puts special/lab rooms after regular rooms even when labs are empty and regulars are occupied', () => {
    const emptyLab = item('lab', {
      special: true,
      status: 'EMPTY',
      isFreeRestOfDay: true,
      freeMinutes: 600,
    });
    const occupiedRegular = item('reg', {
      special: false,
      status: 'OCCUPIED',
      currentEndsInMinutes: 30,
    });

    const sorted = [emptyLab, occupiedRegular].sort(compareRoomsForList);
    expect(sorted.map((x) => x.id)).toEqual(['reg', 'lab']);
  });

  it('keeps empty regular rooms ahead of empty labs', () => {
    const lab = item('lab', {
      special: true,
      status: 'EMPTY',
      isFreeRestOfDay: true,
      freeMinutes: 600,
    });
    const regular = item('reg', { special: false, status: 'EMPTY', freeMinutes: 30 });

    const sorted = [lab, regular].sort(compareRoomsForList);
    expect(sorted.map((x) => x.id)).toEqual(['reg', 'lab']);
  });

  it('among regular rooms, prefers EMPTY over OCCUPIED and longer free time', () => {
    const occupied = item('occ', { status: 'OCCUPIED', currentEndsInMinutes: 10 });
    const shortFree = item('short', { status: 'EMPTY', freeMinutes: 30 });
    const longFree = item('long', { status: 'EMPTY', freeMinutes: 120, isFreeRestOfDay: true });

    const sorted = [occupied, shortFree, longFree].sort(compareRoomsForList);
    expect(sorted.map((x) => x.id)).toEqual(['long', 'short', 'occ']);
  });
});
