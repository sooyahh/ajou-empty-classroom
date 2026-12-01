import {
  BUILDING_RESERVATION_GUIDES,
  DEFAULT_RESERVATION_GUIDE,
  ROOM_SPECIFIC_RESERVATION_GUIDES,
  STUDY_ALTERNATIVE_LINK,
} from '../data/roomReservationGuides';
import type { Classroom, ReservationLink, RoomReservationGuide } from '../types/timetable';

export function resolveRoomReservationGuide(
  room: Pick<Classroom, 'id' | 'buildingCode'>,
): RoomReservationGuide {
  return (
    ROOM_SPECIFIC_RESERVATION_GUIDES[room.id] ??
    BUILDING_RESERVATION_GUIDES[room.buildingCode] ??
    DEFAULT_RESERVATION_GUIDE
  );
}

export function getStudyAlternativeLink(): ReservationLink {
  return STUDY_ALTERNATIVE_LINK;
}
