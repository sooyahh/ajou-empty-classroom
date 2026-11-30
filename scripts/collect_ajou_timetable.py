"""Collect Ajou University undergraduate & graduate timetables from mhaksa.ajou.ac.kr."""

from __future__ import annotations

import argparse
import http.cookiejar
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any

# Allow running directly as `python scripts/collect_ajou_timetable.py`
SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from parser import build_courses_dataset, build_timetable_dataset

BASE_URL = "https://mhaksa.ajou.ac.kr:30443"
PUBLIC_URL = f"{BASE_URL}/public.html"
CVT_URL = f"{BASE_URL}/nt/cvt.do"

SEMESTER_MAP: dict[str, tuple[str, str]] = {
    "1": ("U0002001", "1학기"),
    "summer": ("U0002002", "하계계절학기"),
    "2": ("U0002003", "2학기"),
    "winter": ("U0002004", "동계계절학기"),
}

UNDERGRAD_CODES: set[str] = {
    "U0209001",
    "U0209002",
    "U0209003",
    "U0209004",
    "U0209005",
    "U0209006",
    "U0209007",
    "U0209029",
}

FALLBACK_GRAD_CODES: list[str] = [
    "U0209008",
    "U0209009",
    "U0209010",
    "U0209011",
    "U0209012",
    "U0209013",
    "U0209014",
    "U0209015",
    "U0209016",
    "U0209017",
    "U0209022",
    "U0209023",
    "U0209024",
]


def default_year_and_semester(now: datetime | None = None) -> tuple[str, str]:
    """Select active regular semester by calendar month (avoids early winter rollover)."""
    dt = now or datetime.now()
    month = dt.month
    if 3 <= month <= 6:
        sem = "1"
    elif 7 <= month <= 8:
        sem = "summer"
    elif 9 <= month <= 12:
        sem = "2"
    else:
        sem = "winter"
    return (str(dt.year), sem)


class AjouMhaksaClient:
    """Minimal stdlib HTTP client for Ajou mhaksa /nt/cvt.do public endpoints."""

    def __init__(self, timeout: int = 60, max_retries: int = 3) -> None:
        self.timeout = timeout
        self.max_retries = max_retries
        self.cookie_jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.cookie_jar)
        )

    def init_session(self) -> None:
        req = urllib.request.Request(
            PUBLIC_URL,
            method="GET",
            headers={
                "User-Agent": "Mozilla/5.0",
                "Referer": PUBLIC_URL,
            },
        )
        with self.opener.open(req, timeout=self.timeout) as resp:
            resp.read()

    def post_action(self, action_url: str, param: dict[str, Any]) -> dict[str, Any]:
        payload = json.dumps({"url": action_url, "param": param}).encode("utf-8")
        last_err: Exception | None = None

        for attempt in range(1, self.max_retries + 1):
            req = urllib.request.Request(
                CVT_URL,
                data=payload,
                method="POST",
                headers={
                    "Content-Type": "application/json;charset=UTF-8",
                    "Referer": PUBLIC_URL,
                    "User-Agent": "Mozilla/5.0",
                },
            )
            try:
                with self.opener.open(req, timeout=self.timeout) as resp:
                    body = resp.read().decode("utf-8")
                data = json.loads(body)
                if data.get("ErrorCode") == "401":
                    raise RuntimeError(f"Auth error 401 from /nt/cvt.do: {data}")
                return data
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, RuntimeError) as err:
                last_err = err
                if attempt < self.max_retries:
                    backoff = 2**attempt
                    print(
                        f"  [retry {attempt}/{self.max_retries}] {action_url} failed: {err}. Waiting {backoff}s...",
                        file=sys.stderr,
                    )
                    time.sleep(backoff)

        raise RuntimeError(f"Failed calling {action_url} after {self.max_retries} attempts: {last_err}")


def fetch_graduate_codes(client: AjouMhaksaClient) -> list[str]:
    """Fetch U0209* graduate program codes dynamically, falling back to verified list."""
    try:
        res = client.post_action(
            "/com/com/cmmn/code/findCodeCombo.action",
            {
                "strType": "",
                "strDataSet": "DS_SUBMATT_CD",
                "strGrpCd": "U0209",
                "strCampFg": "T",
                "strUseYn": "1",
                "strModeFg": "T",
                "strWhere": "X",
                "strUnivGrscFg": "X",
            },
        )
        rows = res.get("DatasetList", {}).get("DS_SUBMATT_CD", [])
        codes = [
            row.get("cmmnCd", "").strip()
            for row in rows
            if row.get("cmmnCd", "").startswith("U0209")
            and row.get("cmmnCd", "").strip() not in UNDERGRAD_CODES
        ]
        merged = sorted(set(codes) | set(FALLBACK_GRAD_CODES))
        return merged
    except Exception as err:
        print(f"Warning: could not fetch dynamic U0209 codes ({err}); using fallback list.", file=sys.stderr)
        return list(FALLBACK_GRAD_CODES)


def fetch_all_courses(year: str, semester_code: str) -> list[dict[str, Any]]:
    client = AjouMhaksaClient()
    print("Initializing session with mhaksa.ajou.ac.kr:30443...")
    client.init_session()

    all_courses: list[dict[str, Any]] = []

    print(f"Fetching undergraduate courses ({year} / {semester_code})...")
    ug_res = client.post_action(
        "/uni/uni/cour/lssn/findCourLecturePlanDocumentReg.action",
        {
            "strYy": year,
            "strShtmCd": semester_code,
            "strSubmattFg": "",
            "strSustcd": "",
            "strMjCd": "",
            "strSubmattFldFg": "",
            "strEmplNo": "",
            "strStaffNm": "",
            "strSbjtKorNm": "",
        },
    )
    ug_rows = ug_res.get("DatasetList", {}).get("DS_COUR120", [])
    for row in ug_rows:
        row["_source"] = "undergrad"
    all_courses.extend(ug_rows)
    print(f"  Undergraduate courses fetched: {len(ug_rows)}")

    grad_codes = fetch_graduate_codes(client)
    print(f"Fetching graduate courses across {len(grad_codes)} program codes...")
    grad_total = 0
    for code in grad_codes:
        g_res = client.post_action(
            "/uni/gun/gcou/lssn/findGcouLecturePlanDocumentReg.action",
            {
                "strSubmattFg": code,
                "strYy": year,
                "strShtmCd": semester_code,
                "strSustCd": "",
                "strMjCd": "",
            },
        )
        g_rows = g_res.get("DatasetList", {}).get("DS_COUR120", [])
        for row in g_rows:
            row["_source"] = "grad"
        all_courses.extend(g_rows)
        grad_total += len(g_rows)
        if g_rows:
            print(f"  [{code}] {len(g_rows)} courses")
    print(f"  Graduate courses fetched total: {grad_total}")

    return all_courses


def main() -> int:
    def_year, def_sem = default_year_and_semester()

    ap = argparse.ArgumentParser(description="Collect and normalize Ajou University timetable data.")
    ap.add_argument("--year", default=def_year, help=f"Academic year (default: {def_year})")
    ap.add_argument(
        "--semester",
        choices=list(SEMESTER_MAP.keys()),
        default=def_sem,
        help=f"Semester key: 1, summer, 2, winter (default: {def_sem})",
    )
    ap.add_argument(
        "--from-raw",
        type=Path,
        default=None,
        help="Re-parse from an existing raw JSON file without network requests",
    )
    ap.add_argument(
        "--out",
        type=Path,
        default=PROJECT_ROOT / "public" / "data" / "ajou-timetable.json",
        help="Output path for normalized JSON",
    )
    ap.add_argument(
        "--courses-out",
        type=Path,
        default=PROJECT_ROOT / "public" / "data" / "ajou-courses.json",
        help="Output path for section-indexed courses catalog JSON",
    )
    args = ap.parse_args()

    shtm_cd, shtm_name = SEMESTER_MAP[args.semester]
    semester_label = f"{args.year}학년도 {shtm_name}"
    raw_path = PROJECT_ROOT / "data" / "raw" / f"courses-{args.year}-{args.semester}.json"

    if args.from_raw:
        print(f"Loading raw courses from {args.from_raw}...")
        courses = json.loads(args.from_raw.read_text(encoding="utf-8"))
    else:
        courses = fetch_all_courses(args.year, shtm_cd)
        raw_path.parent.mkdir(parents=True, exist_ok=True)
        raw_path.write_text(json.dumps(courses, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Saved raw backup to {raw_path}")

    dataset = build_timetable_dataset(
        courses,
        year=args.year,
        semester_code=shtm_cd,
        semester_label=semester_label,
    )
    courses_dataset = build_courses_dataset(
        courses,
        year=args.year,
        semester_code=shtm_cd,
        semester_label=semester_label,
        updated_at=dataset["updatedAt"],
    )

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(dataset, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    args.courses_out.parent.mkdir(parents=True, exist_ok=True)
    args.courses_out.write_text(
        json.dumps(courses_dataset, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    ug_cnt = sum(1 for c in courses if c.get("_source") != "grad")
    grad_cnt = sum(1 for c in courses if c.get("_source") == "grad")
    unparsed_rate = (
        (dataset["unparsedCourses"] / dataset["coursesWithTime"] * 100.0)
        if dataset["coursesWithTime"]
        else 0.0
    )

    print("\n=== Collection & Normalization Summary ===")
    print(f"Semester        : {semester_label} ({shtm_cd})")
    print(f"Courses fetched : {len(courses)} (undergrad: {ug_cnt}, grad: {grad_cnt})")
    print(f"With time field : {dataset['coursesWithTime']}")
    print(f"Unparsed courses: {dataset['unparsedCourses']} ({unparsed_rate:.2f}%)")
    if dataset["unparsedSamples"]:
        print(f"Unparsed samples: {dataset['unparsedSamples'][:5]}")
    print(f"Buildings found : {len(dataset['buildings'])}")
    print(
        "  "
        + ", ".join(f"{b['name']}({b['roomCount']})" for b in dataset["buildings"])
    )
    print(f"Total rooms     : {len(dataset['rooms'])}")
    print(f"Output written  : {args.out} ({args.out.stat().st_size:,} bytes)")
    print(f"Course sections : {courses_dataset['totalSections']}")
    print(f"Courses written : {args.courses_out} ({args.courses_out.stat().st_size:,} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
