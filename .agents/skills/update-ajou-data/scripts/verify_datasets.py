"""Validate schema and sanity metrics of public/data/ajou-*.json datasets."""

from __future__ import annotations

import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[4]
TIMETABLE_PATH = PROJECT_ROOT / "public" / "data" / "ajou-timetable.json"
EVENTS_PATH = PROJECT_ROOT / "public" / "data" / "ajou-events.json"


def verify_timetable(path: Path) -> list[str]:
    errors: list[str] = []
    if not path.exists():
        return [f"Missing timetable file: {path}"]

    data = json.loads(path.read_text(encoding="utf-8"))
    rooms = data.get("rooms", [])
    buildings = data.get("buildings", [])
    if len(rooms) < 10:
        errors.append(f"Suspiciously low room count: {len(rooms)}")
    if len(buildings) < 3:
        errors.append(f"Suspiciously low building count: {len(buildings)}")

    session_count = 0
    for room in rooms:
        schedules = room.get("schedules", {})
        for day, sessions in schedules.items():
            for s in sessions:
                session_count += 1
                start_min = s.get("startMin", -1)
                end_min = s.get("endMin", -1)
                if not (0 <= start_min < end_min <= 1440):
                    errors.append(
                        f"Invalid session time in {room.get('id')} ({day}): {start_min}~{end_min}"
                    )

    print(
        f"[Timetable] semester={data.get('semesterLabel')} | "
        f"buildings={len(buildings)} | rooms={len(rooms)} | "
        f"sessions={session_count} | unparsed={data.get('unparsedCourses')}"
    )
    return errors


def verify_events(path: Path) -> list[str]:
    errors: list[str] = []
    if not path.exists():
        return [f"Missing events file: {path}"]

    data = json.loads(path.read_text(encoding="utf-8"))
    events = data.get("events", [])
    exam_periods = data.get("examPeriods", [])

    for ev in events:
        start_min = ev.get("startMin", -1)
        end_min = ev.get("endMin", -1)
        if not (0 <= start_min < end_min <= 1440):
            errors.append(f"Invalid event time in {ev.get('id')}: {start_min}~{end_min}")

    print(
        f"[Events] scannedNotices={data.get('scannedNotices')} | "
        f"events={len(events)} | examPeriods={len(exam_periods)} | "
        f"updatedAt={data.get('updatedAt')}"
    )
    return errors


def main() -> int:
    errors = verify_timetable(TIMETABLE_PATH) + verify_events(EVENTS_PATH)
    if errors:
        print("\nValidation FAILED:", file=sys.stderr)
        for err in errors[:20]:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print("All dataset checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
