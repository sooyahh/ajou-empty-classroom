"""health_check.py의 순수 로직 테스트 (네트워크 사용 없음)."""

from __future__ import annotations

import unittest
from datetime import datetime, timedelta, timezone

import health_check as hc

NOW = datetime(2026, 11, 30, 0, 0, tzinfo=timezone.utc)


class EvaluateAgeTest(unittest.TestCase):
    def test_recent_timestamp_is_ok(self) -> None:
        ok, detail = hc.evaluate_age("2026-11-29T12:00:00+00:00", NOW, timedelta(days=3))
        self.assertTrue(ok)
        self.assertIn("12.0시간", detail)

    def test_stale_timestamp_fails(self) -> None:
        ok, detail = hc.evaluate_age("2026-11-20T00:00:00+00:00", NOW, timedelta(days=3))
        self.assertFalse(ok)
        self.assertIn("10.0일", detail)

    def test_missing_value_fails(self) -> None:
        self.assertFalse(hc.evaluate_age(None, NOW, timedelta(days=3))[0])

    def test_invalid_format_fails(self) -> None:
        self.assertFalse(hc.evaluate_age("어제", NOW, timedelta(days=3))[0])

    def test_naive_timestamp_is_treated_as_utc(self) -> None:
        self.assertTrue(hc.evaluate_age("2026-11-29T23:00:00", NOW, timedelta(days=1))[0])


class DatasetChecksTest(unittest.TestCase):
    def test_timetable_with_few_rooms_fails(self) -> None:
        data = {"rooms": [{}] * 3, "updatedAt": "2026-11-29T00:00:00+00:00"}
        results = hc.check_timetable(data, "", NOW)
        self.assertFalse(results[0].ok)
        self.assertTrue(results[1].ok)

    def test_timetable_healthy(self) -> None:
        data = {"rooms": [{}] * 50, "updatedAt": "2026-11-29T00:00:00+00:00"}
        self.assertTrue(all(r.ok for r in hc.check_timetable(data, "", NOW)))

    def test_fetch_error_is_reported(self) -> None:
        results = hc.check_timetable(None, "HTTP 404", NOW)
        self.assertFalse(results[0].ok)
        self.assertEqual(results[0].detail, "HTTP 404")

    def test_events_stale_fails(self) -> None:
        data = {"updatedAt": "2026-11-01T00:00:00+00:00"}
        self.assertFalse(hc.check_events(data, "", NOW)[0].ok)


class SupabaseCheckTest(unittest.TestCase):
    def test_skipped_without_credentials(self) -> None:
        result = hc.check_supabase("", "")
        self.assertTrue(result.ok)
        self.assertTrue(result.skipped)


class ReportTest(unittest.TestCase):
    def test_report_marks_each_state(self) -> None:
        report = hc.render_report(
            [
                hc.CheckResult("A", True, "good"),
                hc.CheckResult("B", False, "bad"),
                hc.CheckResult("C", True, "skip", skipped=True),
            ],
            NOW,
        )
        self.assertIn("✅ 정상", report)
        self.assertIn("❌ 실패", report)
        self.assertIn("⏭️ 건너뜀", report)
        self.assertIn("2026-11-30 09:00 KST", report)


if __name__ == "__main__":
    unittest.main()
