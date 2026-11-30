"""매일 실행하는 서비스 상태 점검 (표준 라이브러리만 사용).

점검 항목
1. 배포된 사이트와 데이터 JSON이 정상 응답하는가
2. 시간표·공지 데이터가 너무 오래되지 않았는가 (수집 워크플로가 조용히 멈추는 상황 감지)
3. 학교 공지 페이지 구조가 바뀌지 않았는가 (가벼운 수집 카나리, 커밋될 데이터는 건드리지 않음)
4. Supabase가 응답하는가 (환경 변수가 있을 때만; 무료 플랜 비활성 일시정지 방지)

하나라도 실패하면 종료 코드 1을 반환하고, `--report` 경로에 Markdown 요약을 남깁니다.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parents[1]

DEFAULT_SITE_URL = "https://ajou-empty-classroom.vercel.app"
# 시간표는 주 1회, 공지는 매일 수집한다. GitHub cron 지연을 감안해 여유를 둔다.
TIMETABLE_MAX_AGE = timedelta(days=9)
EVENTS_MAX_AGE = timedelta(days=3)
MIN_ROOMS = 10
HTTP_TIMEOUT_SEC = 20
CANARY_TIMEOUT_SEC = 240


@dataclass(frozen=True)
class CheckResult:
    name: str
    ok: bool
    detail: str
    skipped: bool = False


def evaluate_age(updated_at: str | None, now: datetime, max_age: timedelta) -> tuple[bool, str]:
    """`updatedAt` 문자열이 허용 기간 안인지 판단합니다."""
    if not updated_at:
        return False, "updatedAt 값이 없습니다"
    try:
        parsed = datetime.fromisoformat(updated_at)
    except ValueError:
        return False, f"updatedAt 형식을 읽을 수 없습니다: {updated_at}"
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    age = now - parsed
    hours = age.total_seconds() / 3600
    if age > max_age:
        return False, f"마지막 갱신이 {hours / 24:.1f}일 전입니다 (허용 {max_age.days}일)"
    return True, f"마지막 갱신 {hours:.1f}시간 전"


def _http_get(url: str, headers: dict[str, str] | None = None) -> tuple[int, bytes]:
    req = urllib.request.Request(url, headers={"User-Agent": "ajou-empty-classroom-health/1.0", **(headers or {})})
    with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_SEC) as res:  # noqa: S310 (고정된 https URL만 사용)
        return res.status, res.read()


def check_site(site_url: str) -> CheckResult:
    try:
        status, body = _http_get(site_url)
    except (urllib.error.URLError, TimeoutError) as err:
        return CheckResult("사이트 응답", False, f"접속 실패: {err}")
    if status != 200:
        return CheckResult("사이트 응답", False, f"HTTP {status}")
    if b'id="root"' not in body:
        return CheckResult("사이트 응답", False, "HTML에 앱 루트(#root)가 없습니다")
    return CheckResult("사이트 응답", True, f"HTTP 200 ({len(body):,} bytes)")


def fetch_dataset(site_url: str, filename: str) -> tuple[dict[str, Any] | None, str]:
    url = f"{site_url.rstrip('/')}/data/{filename}"
    try:
        status, body = _http_get(url)
        if status != 200:
            return None, f"HTTP {status}"
        data = json.loads(body)
    except (urllib.error.URLError, TimeoutError) as err:
        return None, f"접속 실패: {err}"
    except json.JSONDecodeError as err:
        return None, f"JSON 파싱 실패: {err}"
    if not isinstance(data, dict):
        return None, "최상위 값이 객체가 아닙니다"
    return data, ""


def check_timetable(data: dict[str, Any] | None, error: str, now: datetime) -> list[CheckResult]:
    if data is None:
        return [CheckResult("시간표 데이터", False, error)]
    results: list[CheckResult] = []
    rooms = data.get("rooms", [])
    results.append(
        CheckResult(
            "시간표 강의실 수",
            len(rooms) >= MIN_ROOMS,
            f"{len(rooms)}개 (최소 {MIN_ROOMS}개)",
        )
    )
    ok, detail = evaluate_age(data.get("updatedAt"), now, TIMETABLE_MAX_AGE)
    results.append(CheckResult("시간표 신선도", ok, detail))
    return results


def check_events(data: dict[str, Any] | None, error: str, now: datetime) -> list[CheckResult]:
    if data is None:
        return [CheckResult("공지 데이터", False, error)]
    ok, detail = evaluate_age(data.get("updatedAt"), now, EVENTS_MAX_AGE)
    return [CheckResult("공지 신선도", ok, detail)]


def check_notice_canary() -> CheckResult:
    """공지 수집기를 최소 범위로 돌려 학교 사이트 구조 변경을 감지합니다."""
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "events.json"
        cmd = [
            sys.executable,
            str(PROJECT_ROOT / "scripts" / "collect_ajou_notices.py"),
            "--lookback-days",
            "14",
            "--pages",
            "1",
            "--out",
            str(out),
        ]
        try:
            proc = subprocess.run(
                cmd, capture_output=True, text=True, timeout=CANARY_TIMEOUT_SEC, check=False
            )
        except subprocess.TimeoutExpired:
            return CheckResult("공지 수집 카나리", False, f"{CANARY_TIMEOUT_SEC}초 안에 끝나지 않았습니다")
        if proc.returncode != 0:
            tail = (proc.stderr or proc.stdout).strip().splitlines()[-1:] or ["(출력 없음)"]
            return CheckResult("공지 수집 카나리", False, f"수집기 종료 코드 {proc.returncode}: {tail[0]}")
        try:
            scanned = int(json.loads(out.read_text(encoding="utf-8")).get("scannedNotices", 0))
        except (OSError, ValueError) as err:
            return CheckResult("공지 수집 카나리", False, f"결과 파일을 읽을 수 없습니다: {err}")
    if scanned < 1:
        return CheckResult("공지 수집 카나리", False, "최근 공지를 한 건도 읽지 못했습니다 (페이지 구조 변경 의심)")
    return CheckResult("공지 수집 카나리", True, f"공지 {scanned}건 정상 파싱")


def check_supabase(url: str, anon_key: str) -> CheckResult:
    if not url or not anon_key:
        return CheckResult("Supabase 응답", True, "환경 변수가 없어 건너뜀", skipped=True)
    endpoint = f"{url.rstrip('/')}/rest/v1/live_reports_public?select=*&limit=1"
    try:
        status, _ = _http_get(endpoint, {"apikey": anon_key, "Authorization": f"Bearer {anon_key}"})
    except urllib.error.HTTPError as err:
        return CheckResult("Supabase 응답", False, f"HTTP {err.code}")
    except (urllib.error.URLError, TimeoutError) as err:
        return CheckResult("Supabase 응답", False, f"접속 실패: {err}")
    return CheckResult("Supabase 응답", status == 200, f"HTTP {status}")


def render_report(results: list[CheckResult], now: datetime) -> str:
    lines = [
        "## 일일 서비스 점검 결과",
        "",
        f"- 점검 시각: {now.astimezone(timezone(timedelta(hours=9))):%Y-%m-%d %H:%M} KST",
        "",
        "| 항목 | 결과 | 상세 |",
        "|---|---|---|",
    ]
    for r in results:
        mark = "⏭️ 건너뜀" if r.skipped else ("✅ 정상" if r.ok else "❌ 실패")
        lines.append(f"| {r.name} | {mark} | {r.detail} |")
    return "\n".join(lines) + "\n"


def run_all(site_url: str, now: datetime, supabase_url: str, supabase_key: str, canary: bool) -> list[CheckResult]:
    results = [check_site(site_url)]
    timetable, tt_err = fetch_dataset(site_url, "ajou-timetable.json")
    events, ev_err = fetch_dataset(site_url, "ajou-events.json")
    results += check_timetable(timetable, tt_err, now)
    results += check_events(events, ev_err, now)
    if canary:
        results.append(check_notice_canary())
    results.append(check_supabase(supabase_url, supabase_key))
    return results


def main() -> int:
    ap = argparse.ArgumentParser(description="Ajou 빈 강의실 서비스 일일 상태 점검")
    ap.add_argument("--site-url", default=os.environ.get("HEALTH_SITE_URL", DEFAULT_SITE_URL))
    ap.add_argument("--report", type=Path, default=None, help="Markdown 요약을 저장할 경로")
    ap.add_argument("--skip-canary", action="store_true", help="학교 사이트 수집 카나리를 건너뜁니다")
    args = ap.parse_args()

    now = datetime.now(timezone.utc)
    results = run_all(
        args.site_url,
        now,
        os.environ.get("VITE_SUPABASE_URL", "").strip(),
        os.environ.get("VITE_SUPABASE_ANON_KEY", "").strip(),
        canary=not args.skip_canary,
    )
    report = render_report(results, now)
    print(report)
    if args.report:
        args.report.write_text(report, encoding="utf-8")
    return 0 if all(r.ok for r in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
