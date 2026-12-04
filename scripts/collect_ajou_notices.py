"""Collect irregular classroom events from Ajou University public notice board."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from notice_parser import (
    CLOSURE_TITLE_KEYWORDS,
    extract_building_closures_from_notice,
    extract_events_from_notice,
    extract_events_with_gemini,
    parse_academic_calendar_exam_periods,
    parse_notice_detail_html,
    parse_notice_list_html,
)

NOTICE_BASE_URL = "https://www.ajou.ac.kr/kr/ajou/notice.do"
SCHEDULE_BASE_URL = "https://www.ajou.ac.kr/kr/bachelor/schedule.do"


def fetch_html(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
            "Accept-Language": "ko-KR,ko;q=0.9",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def collect_candidate_articles(lookback_days: int, max_pages: int = 3, page_size: int = 50) -> list[dict[str, Any]]:
    cutoff = (date.today() - timedelta(days=lookback_days)).isoformat()
    by_id: dict[str, dict[str, Any]] = {}

    for page_idx in range(max_pages):
        offset = page_idx * page_size
        url = f"{NOTICE_BASE_URL}?mode=list&articleLimit={page_size}&article.offset={offset}"
        try:
            html_str = fetch_html(url)
            items = parse_notice_list_html(html_str)
            non_pinned_dates: list[str] = []
            for item in items:
                if not item["isPinned"] and item["postDate"]:
                    non_pinned_dates.append(item["postDate"])
                if item["postDate"] and item["postDate"] < cutoff:
                    continue
                by_id[item["articleNo"]] = item
            # Stop paging early if oldest non-pinned post on this page is older than cutoff
            if non_pinned_dates and min(non_pinned_dates) < cutoff:
                break
        except Exception as err:
            print(f"  [warn] list page offset={offset} failed: {err}", file=sys.stderr)

    return sorted(by_id.values(), key=lambda x: int(x["articleNo"]), reverse=True)


def collect_closure_candidate_articles(lookback_days: int) -> list[dict[str, Any]]:
    """Title-search the board for access-closure notices.

    Closure notices (e.g. 논술고사 고사건물 출입통제) are posted weeks before the closure, so they
    can fall outside the newest list pages read by collect_candidate_articles.
    """
    cutoff = (date.today() - timedelta(days=lookback_days)).isoformat()
    by_id: dict[str, dict[str, Any]] = {}
    query = urllib.parse.quote("출입")
    url = f"{NOTICE_BASE_URL}?mode=list&srSearchKey=article_title&srSearchVal={query}&articleLimit=50"
    try:
        for item in parse_notice_list_html(fetch_html(url)):
            if item["postDate"] and item["postDate"] < cutoff:
                continue
            if not any(k in item["title"] for k in CLOSURE_TITLE_KEYWORDS):
                continue
            by_id[item["articleNo"]] = item
    except Exception as err:
        print(f"  [warn] closure notice search failed: {err}", file=sys.stderr)
    return list(by_id.values())


def _fetch_and_extract(
    item: dict[str, Any],
    api_key: str,
) -> tuple[bool, list[dict[str, Any]], list[dict[str, Any]]]:
    art_no = item["articleNo"]
    detail_url = f"{NOTICE_BASE_URL}?mode=view&articleNo={art_no}"
    try:
        detail_html = fetch_html(detail_url)
        detail = parse_notice_detail_html(art_no, detail_html)
        if not detail["title"]:
            detail["title"] = item["title"]
        if not detail["postDate"]:
            detail["postDate"] = item["postDate"]
    except Exception:
        return (False, [], [])

    extracted = extract_events_from_notice(detail)
    if not extracted and api_key and detail.get("category") in ("행사", "취업", "비교과", "학술", "학사"):
        extracted = extract_events_with_gemini(detail, api_key)
    closures = extract_building_closures_from_notice(detail)
    return (True, extracted, closures)


def main() -> int:
    ap = argparse.ArgumentParser(description="Collect irregular classroom events from Ajou notices.")
    ap.add_argument("--lookback-days", type=int, default=45, help="Days to look back (default: 45)")
    ap.add_argument("--pages", type=int, default=3, help="Max list pages of 50 notices (default: 3)")
    ap.add_argument(
        "--use-gemini",
        action="store_true",
        help="Use GEMINI_API_KEY for poster/unstructured notice fallback",
    )
    ap.add_argument(
        "--out",
        type=Path,
        default=PROJECT_ROOT / "public" / "data" / "ajou-events.json",
        help="Output JSON path",
    )
    args = ap.parse_args()

    api_key = os.environ.get("GEMINI_API_KEY", "").strip() if args.use_gemini else ""

    print(f"Collecting recent Ajou notices (last {args.lookback_days} days, up to {args.pages * 50} items)...")
    candidates = collect_candidate_articles(args.lookback_days, max_pages=args.pages)
    known_ids = {item["articleNo"] for item in candidates}
    extra_closure_items = [
        item for item in collect_closure_candidate_articles(args.lookback_days) if item["articleNo"] not in known_ids
    ]
    if extra_closure_items:
        print(f"  Added {len(extra_closure_items)} older building-closure notices from title search.")
        candidates.extend(extra_closure_items)
    print(f"  Found {len(candidates)} recent notices. Fetching details in parallel...")

    all_events: list[dict[str, Any]] = []
    seen_event_keys: set[tuple[str, str, int, int]] = set()
    scanned = 0

    # Collect in parallel, then deduplicate newest articleNo first (removes 당일재공지 duplicates)
    fetched_pairs: list[tuple[int, list[dict[str, Any]]]] = []
    closure_pairs: list[tuple[int, list[dict[str, Any]]]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        future_to_art = {
            pool.submit(_fetch_and_extract, item, api_key): int(item["articleNo"])
            for item in candidates
        }
        for fut in as_completed(future_to_art):
            art_id = future_to_art[fut]
            ok, extracted, closures = fut.result()
            if ok:
                scanned += 1
            if extracted:
                fetched_pairs.append((art_id, extracted))
            if closures:
                closure_pairs.append((art_id, closures))

    fetched_pairs.sort(key=lambda x: x[0], reverse=True)
    for _, extracted in fetched_pairs:
        for ev in extracted:
            key = (ev["room"]["id"], ev["date"], ev["startMin"], ev["endMin"])
            if key in seen_event_keys:
                continue
            seen_event_keys.add(key)
            all_events.append(ev)

    all_events.sort(key=lambda e: (e["date"], e["startMin"], e["room"]["displayName"]))

    # Building closures: newest notice wins for the same (date, building set)
    closure_pairs.sort(key=lambda x: x[0], reverse=True)
    building_closures: list[dict[str, Any]] = []
    seen_closure_keys: set[tuple[str, tuple[str, ...]]] = set()
    for _, closures in closure_pairs:
        for cl in closures:
            key = (cl["date"], tuple(sorted(b["code"] for b in cl["buildings"])))
            if key in seen_closure_keys:
                continue
            seen_closure_keys.add(key)
            building_closures.append(cl)
    building_closures.sort(key=lambda c: (c["date"], c["startMin"], c["articleNo"]))

    if scanned == 0:
        print(
            "[error] Scanned 0 notices (Ajou notice board fetch failed). Preserving existing dataset.",
            file=sys.stderr,
        )
        return 1

    # Collect official exam periods from Ajou academic calendar
    academic_year = date.today().year if date.today().month >= 3 else date.today().year - 1
    exam_periods: list[dict[str, Any]] = []
    try:
        cal_url = f"{SCHEDULE_BASE_URL}?mode=userList&year={academic_year}"
        print(f"Fetching official academic calendar ({cal_url})...")
        cal_html = fetch_html(cal_url)
        exam_periods = parse_academic_calendar_exam_periods(cal_html, base_year=academic_year)
    except Exception as err:
        print(f"  [warn] academic calendar fetch failed: {err}", file=sys.stderr)

    if not exam_periods and args.out.exists():
        try:
            prev_data = json.loads(args.out.read_text(encoding="utf-8-sig"))
            prev_exams = prev_data.get("examPeriods")
            if isinstance(prev_exams, list) and prev_exams:
                exam_periods = prev_exams
                print(f"  [warn] Preserved {len(exam_periods)} existing examPeriods.", file=sys.stderr)
        except Exception:
            pass

    output = {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "scannedNotices": scanned,
        "examPeriods": exam_periods,
        "events": all_events,
        "buildingClosures": building_closures,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")

    print("\n=== Ajou Notice Event & Exam Period Collection Summary ===")
    print(f"Notices scanned : {scanned}")
    print(f"Exam periods    : {len(exam_periods)}")
    for ep in exam_periods:
        print(f"  * {ep['startDate']} ~ {ep['endDate']} | {ep['title']}")
    print(f"Events extracted: {len(all_events)} (partial exam notices excluded)")
    for ev in all_events[:20]:
        print(
            f"  - {ev['date']} {ev['startMin']//60:02d}:{ev['startMin']%60:02d}~"
            f"{ev['endMin']//60:02d}:{ev['endMin']%60:02d} | {ev['room']['displayName']} | {ev['title']}"
        )
    print(f"Closures        : {len(building_closures)}")
    for cl in building_closures:
        names = ", ".join(b["name"] for b in cl["buildings"])
        print(
            f"  # {cl['date']} {cl['startMin']//60:02d}:{cl['startMin']%60:02d}~"
            f"{cl['endMin']//60:02d}:{cl['endMin']%60:02d} | {names} | {cl['title']}"
        )
    print(f"Output written  : {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
