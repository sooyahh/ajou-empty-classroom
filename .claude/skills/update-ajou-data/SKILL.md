---
name: update-ajou-data
description: >-
  Collects, refreshes, and validates Ajou University timetable (ajou-timetable.json)
  and irregular notice/exam events (ajou-events.json). Use when the user asks to
  crawl, refresh, sync, or update semester timetables, classroom schedules,
  academic calendar exam periods, or notice board events.
---

# Update Ajou Timetable & Notice Datasets

Follow this runbook whenever refreshing `public/data/ajou-timetable.json` or `public/data/ajou-events.json`.

## 1. Run Parser Unit Tests First
Before crawling external endpoints, verify the parsers are healthy:
```powershell
npm run test:py
```

## 2. Collect Requested Dataset(s)
> Note: Crawling requires live network access to `mhaksa.ajou.ac.kr` or `www.ajou.ac.kr`. If sandboxed execution blocks network access, re-run the collection step outside the sandbox.

- **Irregular Notices & Exam Periods (`public/data/ajou-events.json`)**:
  ```powershell
  python scripts/collect_ajou_notices.py --lookback-days 45 --pages 3
  ```
  *(Add `--use-gemini` only if `GEMINI_API_KEY` is configured and unstructured poster parsing is requested.)*

- **Semester Regular Timetable (`public/data/ajou-timetable.json`)**:
  ```powershell
  python scripts/collect_ajou_timetable.py
  ```
  *(To target a specific year/semester: `python scripts/collect_ajou_timetable.py --year 2026 --semester 2` where `--semester` is `1`, `summer`, `2`, or `winter`.)*

## 3. Validate Output Integrity
Run the dataset integrity validator to confirm non-empty rooms/buildings, valid minute ranges (`0 <= startMin < endMin <= 1440`), and summary counts:
```powershell
python .agents/skills/update-ajou-data/scripts/verify_datasets.py
```

- **Abort & Investigate** if `rooms` count drops to `0` or decreases by >30% unexpectedly (may indicate an upstream `mhaksa.ajou.ac.kr` maintenance page or HTML layout change).
- Report before/after metrics (`semesterLabel`, `rooms` count, `unparsedCourses`, `events` count) to the user.
