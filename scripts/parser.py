"""Pure parsing and normalization utilities for Ajou University course timetables."""

from __future__ import annotations

import re
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

DAY_MAP: dict[str, str] = {
    "월": "mon",
    "화": "tue",
    "수": "wed",
    "목": "thu",
    "금": "fri",
    "토": "sat",
    "일": "sun",
}

DAY_KEYS: list[str] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]

TOKEN_PATTERN = re.compile(
    r"([월화수목금토일])\s*"
    r"(\d{1,2}:\d{2}~\d{1,2}:\d{2}|\d{1,2}(?:\.5)?|[A-Z])\s*"
    r"(?:\(([^)]*)\))?"
)

TIME_RANGE_PATTERN = re.compile(r"^(\d{1,2}):(\d{2})~(\d{1,2}):(\d{2})$")
NUMERIC_PERIOD_PATTERN = re.compile(r"^(\d{1,2}(?:\.5)?)$")
BARE_ROOM_PATTERN = re.compile(r"^[Bb]?\d")

# Longest prefixes first so multi-character prefixes match before 1-character ones.
BUILDING_PREFIX_MAP: list[tuple[str, tuple[str, str, str]]] = [
    ("연암", ("yeonam", "연암관", "연암")),
    ("신학", ("shinhak", "신학생회관", "신학")),
    ("토실", ("tosil", "토목실험동", "토실")),
    ("화실", ("hwasil", "화공실험동", "화실")),
    ("팔", ("paldal", "팔달관", "팔")),
    ("성", ("seongho", "성호관", "성")),
    ("다", ("dasan", "다산관", "다")),
    ("율", ("yulgok", "율곡관", "율")),
    ("원", ("woncheon", "원천관", "원")),
    ("산", ("sanhak", "산학협력원", "산")),
    ("혜", ("hyegang", "혜강관", "혜")),
    ("전", ("energy", "에너지센터", "전")),
    ("서", ("west", "서관", "서")),
    ("동", ("east", "동관", "동")),
    ("종", ("jonghap", "종합관", "종")),
    ("약", ("pharmacy", "약학관", "약")),
    ("송", ("songjae", "송재관", "송")),
    ("홍", ("hongjae", "홍재관", "홍")),
    ("체", ("gym", "체육관", "체")),
    ("학", ("rotc", "학군단", "학")),
    ("광", ("gwanggyo", "광교관", "광")),
    ("캠", ("campusplaza", "캠퍼스플라자", "캠")),
    ("미", ("mirae", "미래관", "미")),
    ("일", ("ilshin", "일신관", "일")),
    ("웰", ("wellbeing", "웰빙센터", "웰")),
]

SPECIAL_BUILDING_CODES: set[str] = {"tosil", "hwasil", "gym", "rotc"}
LAB_KEYWORDS: tuple[str, ...] = ("실험", "실습", "실기")


def parse_period_to_minutes(token: str) -> tuple[int, int] | None:
    """Convert an Ajou period token or HH:MM~HH:MM range to (start_min, end_min)."""
    token = token.strip()
    if not token:
        return None

    m_range = TIME_RANGE_PATTERN.match(token)
    if m_range:
        sh, sm, eh, em = map(int, m_range.groups())
        start_min = sh * 60 + sm
        end_min = eh * 60 + em
        if 0 <= start_min < end_min <= 1440:
            return (start_min, end_min)
        return None

    m_num = NUMERIC_PERIOD_PATTERN.match(token)
    if m_num:
        val = float(m_num.group(1))
        start_min = int(round((8.0 + val) * 60))
        end_min = start_min + 50
        return (start_min, end_min)

    if len(token) == 1 and token.isalpha():
        ch = token.upper()
        if ch == "Z":
            return (480, 530)
        if "A" <= ch <= "J":
            idx = ord(ch) - ord("A")
            start_min = 540 + idx * 90
            end_min = start_min + 75
            return (start_min, end_min)

    return None


def extract_floor(room_number: str) -> tuple[int, str]:
    """Extract numeric floor and Korean floor label from a room number."""
    rn = room_number.strip().upper()
    m_basement = re.match(r"^B(\d)", rn)
    if m_basement:
        b_num = int(m_basement.group(1))
        return (-b_num, f"B{b_num}층")

    m_digits = re.match(r"^(\d+)", rn)
    if m_digits:
        digits = m_digits.group(1)
        if len(digits) >= 4:
            floor = int(digits[:2])
            return (floor, f"{floor}층")
        if len(digits) == 3:
            floor = int(digits[0])
            return (floor, f"{floor}층")
        floor = int(digits)
        return (floor, f"{floor}층")

    return (0, "기타")


def parse_room_info(raw_room: str) -> dict[str, Any] | None:
    """Normalize raw Ajou room string (e.g. '팔409', '다B106', 'B101') to structured metadata."""
    cleaned = re.sub(r"\s+", "", raw_room or "").strip()
    if not cleaned:
        return None

    # Ignore obvious non-room placeholders
    if cleaned in {"-", "미정", "미배정", "온라인", "비대면", "e-learning", "이러닝"}:
        return None

    building_code = ""
    building_name = ""
    short_name = ""
    room_number = ""

    if BARE_ROOM_PATTERN.match(cleaned):
        building_code, building_name, short_name = ("hongjae", "홍재관", "홍")
        room_number = cleaned.upper() if cleaned[0] in ("b", "B") else cleaned
    else:
        matched = False
        for prefix, (b_code, b_name, s_name) in BUILDING_PREFIX_MAP:
            if cleaned.startswith(prefix) and len(cleaned) > len(prefix):
                rest = cleaned[len(prefix) :]
                if rest and (rest[0].isdigit() or rest[0] in ("B", "b")):
                    building_code, building_name, short_name = (b_code, b_name, s_name)
                    room_number = rest.upper() if rest[0] in ("b", "B") else rest
                    matched = True
                    break

        if not matched:
            m_unknown = re.match(r"^([^\d]+?)(B?\d.*)$", cleaned, re.IGNORECASE)
            if m_unknown:
                prefix = m_unknown.group(1).strip()
                rest = m_unknown.group(2).strip()
                building_code = f"etc_{prefix}"
                building_name = prefix
                short_name = prefix
                room_number = rest.upper() if rest[0] in ("b", "B") else rest
            else:
                # Standalone named room/space without digits
                building_code = f"etc_{cleaned}"
                building_name = cleaned
                short_name = cleaned
                room_number = cleaned

    if re.search(r"\d", room_number):
        room_number = re.sub(r"호+$", "", room_number)

    floor, floor_label = extract_floor(room_number)
    room_id = f"{building_code}-{room_number}"
    short_code = f"{short_name}{room_number}" if short_name != room_number else room_number
    display_name = (
        f"{building_name} {room_number}호"
        if re.search(r"\d", room_number)
        else f"{building_name} {room_number}"
    )

    return {
        "id": room_id,
        "buildingCode": building_code,
        "buildingName": building_name,
        "shortName": short_name,
        "roomNumber": room_number,
        "shortCode": short_code,
        "displayName": display_name,
        "floor": floor,
        "floorLabel": floor_label,
    }


def _split_room_list(raw: str) -> list[str]:
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    return parts


def parse_course_slots(course: dict[str, Any]) -> tuple[list[dict[str, Any]], bool]:
    """Parse a single raw course dict into normalized occupancy slot dicts.

    Returns (slots, had_unparsed_tokens).
    """
    lt_tm_nm = (course.get("ltTmNm") or "").strip()
    if not lt_tm_nm:
        return ([], False)

    lt_room_nm = (course.get("ltRoomNm") or "").strip()
    matches = list(TOKEN_PATTERN.finditer(lt_tm_nm))

    # Check if there is leftover non-whitespace text not matched by TOKEN_PATTERN
    consumed = TOKEN_PATTERN.sub("", lt_tm_nm).strip()
    had_unparsed = bool(consumed)

    if not matches:
        return ([], True)

    # Determine fallback room for tokens missing (...)
    explicit_rooms: set[str] = set()
    for m in matches:
        r_str = (m.group(3) or "").strip()
        if r_str:
            for r in _split_room_list(r_str):
                explicit_rooms.add(r)

    fallback_room = ""
    if len(explicit_rooms) == 1:
        fallback_room = next(iter(explicit_rooms))
    elif lt_room_nm and "," not in lt_room_nm:
        fallback_room = lt_room_nm

    title = (course.get("sbjtKorNm") or course.get("sbjtEngNm") or "").strip()
    professor = (
        course.get("maLecturerEmplNm") or course.get("maLecturerEmplEngNm") or ""
    ).strip()
    department = (course.get("sustCdNm") or course.get("colgNm") or "").strip()
    course_code = (
        course.get("sbjtCd") or course.get("tlsnNo") or course.get("openLtNo") or ""
    ).strip()
    course_level = "grad" if course.get("_source") == "grad" else "undergrad"

    slots: list[dict[str, Any]] = []
    for m in matches:
        day_kor = m.group(1)
        period_tok = m.group(2)
        room_group = m.group(3)

        day_key = DAY_MAP.get(day_kor)
        interval = parse_period_to_minutes(period_tok)
        if not day_key or not interval:
            had_unparsed = True
            continue

        start_min, end_min = interval

        if room_group is None:
            # Parentheses omitted on this token -> use fallback room if available
            room_candidates = [fallback_room] if fallback_room else []
        else:
            room_group_stripped = room_group.strip()
            if room_group_stripped:
                room_candidates = _split_room_list(room_group_stripped)
            elif lt_room_nm and "," not in lt_room_nm:
                room_candidates = [lt_room_nm]
            else:
                # Explicitly empty () and no single fallback room -> online/unassigned
                room_candidates = []

        for raw_room in room_candidates:
            room_info = parse_room_info(raw_room)
            if not room_info:
                continue
            slots.append(
                {
                    "room": room_info,
                    "day": day_key,
                    "startMin": start_min,
                    "endMin": end_min,
                    "title": title,
                    "professor": professor,
                    "department": department,
                    "courseCode": course_code,
                    "level": course_level,
                    "rawTime": f"{day_kor}{period_tok}",
                }
            )

    return (slots, had_unparsed)


def _room_sort_key(room: dict[str, Any]) -> tuple[int, int, str]:
    rn = room["roomNumber"]
    m_num = re.search(r"(\d+)", rn)
    num_val = int(m_num.group(1)) if m_num else 99999
    return (room["floor"], num_val, rn)


def build_timetable_dataset(
    courses: list[dict[str, Any]],
    *,
    year: str,
    semester_code: str,
    semester_label: str,
    updated_at: str | None = None,
) -> dict[str, Any]:
    """Normalize raw course rows into the final frontend timetable dataset."""
    rooms_meta: dict[str, dict[str, Any]] = {}
    raw_slots_by_room_day: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    seen_dedup: set[tuple[str, str, int, int, str]] = set()
    room_course_titles: dict[str, set[str]] = defaultdict(set)

    courses_with_time = 0
    unparsed_courses = 0
    unparsed_samples: list[str] = []

    for course in courses:
        lt_tm = (course.get("ltTmNm") or "").strip()
        if lt_tm:
            courses_with_time += 1

        slots, had_unparsed = parse_course_slots(course)
        if had_unparsed:
            unparsed_courses += 1
            if len(unparsed_samples) < 20:
                unparsed_samples.append(lt_tm)

        for slot in slots:
            room = slot["room"]
            room_id = room["id"]
            if room_id not in rooms_meta:
                rooms_meta[room_id] = room

            dedup_key = (
                room_id,
                slot["day"],
                slot["startMin"],
                slot["endMin"],
                slot["title"],
            )
            if dedup_key in seen_dedup:
                continue
            seen_dedup.add(dedup_key)

            room_course_titles[room_id].add(slot["title"])
            raw_slots_by_room_day[(room_id, slot["day"])].append(
                {
                    "startMin": slot["startMin"],
                    "endMin": slot["endMin"],
                    "title": slot["title"],
                    "professor": slot["professor"],
                    "department": slot["department"],
                    "courseCode": slot["courseCode"],
                    "level": slot["level"],
                    "rawTime": slot["rawTime"],
                }
            )

    # Merge consecutive slots of the SAME course within <= 15 min gap
    final_rooms: list[dict[str, Any]] = []
    building_counts: dict[str, dict[str, Any]] = {}

    for room_id, meta in rooms_meta.items():
        schedules: dict[str, list[dict[str, Any]]] = {d: [] for d in DAY_KEYS}

        for day in DAY_KEYS:
            day_slots = raw_slots_by_room_day.get((room_id, day), [])
            if not day_slots:
                continue

            # Group by (title, professor) to merge consecutive blocks of same course
            by_course: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
            for s in day_slots:
                by_course[(s["title"], s["professor"])].append(s)

            merged_day: list[dict[str, Any]] = []
            for course_slots in by_course.values():
                course_slots.sort(key=lambda x: (x["startMin"], x["endMin"]))
                current = dict(course_slots[0])
                raw_times = [current["rawTime"]]
                for nxt in course_slots[1:]:
                    if nxt["startMin"] - current["endMin"] <= 15:
                        current["endMin"] = max(current["endMin"], nxt["endMin"])
                        raw_times.append(nxt["rawTime"])
                    else:
                        current["rawTime"] = " ".join(raw_times)
                        merged_day.append(current)
                        current = dict(nxt)
                        raw_times = [current["rawTime"]]
                current["rawTime"] = " ".join(raw_times)
                merged_day.append(current)

            merged_day.sort(key=lambda x: (x["startMin"], x["endMin"], x["title"]))
            schedules[day] = merged_day

        titles = room_course_titles.get(room_id, set())
        lab_hits = sum(1 for t in titles if any(k in t for k in LAB_KEYWORDS))
        is_special = (
            meta["buildingCode"] in SPECIAL_BUILDING_CODES
            or (len(titles) > 0 and lab_hits / len(titles) >= 0.5)
        )
        room_note = "실험·실습/특수공간 (평시 잠김 주의)" if is_special else ""

        room_obj = {
            **meta,
            "isSpecialRoom": is_special,
            "roomNote": room_note,
            "schedules": schedules,
        }
        final_rooms.append(room_obj)

        b_code = meta["buildingCode"]
        if b_code not in building_counts:
            building_counts[b_code] = {
                "code": b_code,
                "name": meta["buildingName"],
                "shortName": meta["shortName"],
                "roomCount": 0,
            }
        building_counts[b_code]["roomCount"] += 1

    buildings = sorted(
        building_counts.values(),
        key=lambda b: (-b["roomCount"], b["name"]),
    )
    building_order = {b["code"]: idx for idx, b in enumerate(buildings)}

    final_rooms.sort(
        key=lambda r: (building_order[r["buildingCode"]],) + _room_sort_key(r)
    )

    return {
        "semesterLabel": semester_label,
        "year": year,
        "semesterCode": semester_code,
        "updatedAt": updated_at or datetime.now(timezone.utc).isoformat(),
        "totalCourses": len(courses),
        "coursesWithTime": courses_with_time,
        "unparsedCourses": unparsed_courses,
        "unparsedSamples": unparsed_samples,
        "buildings": buildings,
        "rooms": final_rooms,
    }


def parse_course_schedule_slots(course: dict[str, Any]) -> list[dict[str, Any]]:
    """Parse a single raw course dict into merged schedule slots for student timetables.

    Unlike `parse_course_slots` (which expands per-room occupancy), this preserves
    online/unassigned-room timed slots and collapses multi-room tokens into a single slot.
    """
    lt_tm_nm = (course.get("ltTmNm") or "").strip()
    if not lt_tm_nm:
        return []

    lt_room_nm = (course.get("ltRoomNm") or "").strip()
    matches = list(TOKEN_PATTERN.finditer(lt_tm_nm))
    if not matches:
        return []

    explicit_rooms: set[str] = set()
    for m in matches:
        r_str = (m.group(3) or "").strip()
        if r_str:
            for r in _split_room_list(r_str):
                explicit_rooms.add(r)

    fallback_room = ""
    if len(explicit_rooms) == 1:
        fallback_room = next(iter(explicit_rooms))
    elif lt_room_nm and "," not in lt_room_nm:
        fallback_room = lt_room_nm

    raw_slots: list[dict[str, Any]] = []
    for m in matches:
        day_kor = m.group(1)
        period_tok = m.group(2)
        room_group = m.group(3)

        day_key = DAY_MAP.get(day_kor)
        interval = parse_period_to_minutes(period_tok)
        if not day_key or not interval:
            continue

        start_min, end_min = interval

        if room_group is None:
            room_candidates = [fallback_room] if fallback_room else []
        else:
            room_group_stripped = room_group.strip()
            if room_group_stripped:
                room_candidates = _split_room_list(room_group_stripped)
            elif lt_room_nm and "," not in lt_room_nm:
                room_candidates = [lt_room_nm]
            else:
                room_candidates = []

        valid_rooms: list[dict[str, Any]] = []
        seen_room_ids: set[str] = set()
        for raw_room in room_candidates:
            info = parse_room_info(raw_room)
            if info and info["id"] not in seen_room_ids:
                seen_room_ids.add(info["id"])
                valid_rooms.append(info)

        slot_obj: dict[str, Any] = {
            "day": day_key,
            "startMin": start_min,
            "endMin": end_min,
            "rawTime": f"{day_kor}{period_tok}",
        }
        if valid_rooms:
            primary = valid_rooms[0]
            slot_obj["roomId"] = primary["id"]
            slot_obj["buildingCode"] = primary["buildingCode"]
            slot_obj["buildingName"] = primary["buildingName"]
            slot_obj["roomShortCode"] = "·".join(r["shortCode"] for r in valid_rooms)
            slot_obj["roomDisplayName"] = ", ".join(r["displayName"] for r in valid_rooms)

        raw_slots.append(slot_obj)

    if not raw_slots:
        return []

    # Group by (day, roomId) and merge consecutive blocks within <= 15 min gap
    by_day_room: dict[tuple[str, str | None], list[dict[str, Any]]] = defaultdict(list)
    for s in raw_slots:
        by_day_room[(s["day"], s.get("roomId"))].append(s)

    merged_slots: list[dict[str, Any]] = []
    for group_slots in by_day_room.values():
        group_slots.sort(key=lambda x: (x["startMin"], x["endMin"]))
        current = dict(group_slots[0])
        raw_times = [current["rawTime"]]
        for nxt in group_slots[1:]:
            if nxt["startMin"] - current["endMin"] <= 15:
                current["endMin"] = max(current["endMin"], nxt["endMin"])
                raw_times.append(nxt["rawTime"])
            else:
                current["rawTime"] = " ".join(raw_times)
                merged_slots.append(current)
                current = dict(nxt)
                raw_times = [current["rawTime"]]
        current["rawTime"] = " ".join(raw_times)
        merged_slots.append(current)

    day_order = {d: idx for idx, d in enumerate(DAY_KEYS)}
    merged_slots.sort(key=lambda x: (day_order.get(x["day"], 99), x["startMin"], x["endMin"]))
    return merged_slots


def _parse_credits(raw_pnt: Any) -> float | int | None:
    if raw_pnt is None or raw_pnt == "":
        return None
    try:
        val = float(raw_pnt)
    except (TypeError, ValueError):
        return None
    return int(val) if val.is_integer() else val


def build_courses_dataset(
    courses: list[dict[str, Any]],
    *,
    year: str,
    semester_code: str,
    semester_label: str,
    updated_at: str | None = None,
) -> dict[str, Any]:
    """Build section-indexed course catalog (distinguishing sections via tlsnNo)."""
    sections_by_id: dict[str, dict[str, Any]] = {}
    departments_by_id: dict[str, list[str]] = defaultdict(list)

    for course in courses:
        slots = parse_course_schedule_slots(course)
        if not slots:
            continue

        title = (course.get("sbjtKorNm") or course.get("sbjtEngNm") or "").strip()
        if not title:
            continue

        professor = (
            course.get("maLecturerEmplNm") or course.get("maLecturerEmplEngNm") or ""
        ).strip()
        department = (course.get("sustCdNm") or course.get("colgNm") or "").strip()
        course_code = (
            course.get("sbjtCd") or course.get("tlsnNo") or course.get("openLtNo") or ""
        ).strip()
        tlsn_no = str(course.get("tlsnNo") or "").strip()
        class_no = str(course.get("clssNo") or "").strip()
        lt_tm_nm = (course.get("ltTmNm") or "").strip()
        level = "grad" if course.get("_source") == "grad" else "undergrad"

        section_id = tlsn_no or f"{course_code}-{class_no}-{title}-{professor}-{lt_tm_nm}"

        if department and department not in departments_by_id[section_id]:
            departments_by_id[section_id].append(department)

        if section_id in sections_by_id:
            continue

        section_obj: dict[str, Any] = {
            "id": section_id,
            "tlsnNo": tlsn_no,
            "courseCode": course_code,
            "classNo": class_no,
            "title": title,
            "professor": professor,
            "department": department,
            "level": level,
            "rawSchedule": lt_tm_nm,
            "slots": slots,
        }
        credits = _parse_credits(course.get("pnt"))
        if credits is not None:
            section_obj["credits"] = credits

        sections_by_id[section_id] = section_obj

    final_courses: list[dict[str, Any]] = []
    for section_id, section_obj in sections_by_id.items():
        depts = departments_by_id.get(section_id, [])
        if depts:
            section_obj["department"] = depts[0]
            if len(depts) > 1:
                section_obj["departments"] = depts
        final_courses.append(section_obj)

    final_courses.sort(key=lambda c: (c["title"], c["classNo"], c["id"]))

    return {
        "semesterLabel": semester_label,
        "year": year,
        "semesterCode": semester_code,
        "updatedAt": updated_at or datetime.now(timezone.utc).isoformat(),
        "totalSections": len(final_courses),
        "courses": final_courses,
    }
