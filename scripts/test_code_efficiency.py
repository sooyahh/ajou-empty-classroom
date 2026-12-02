"""code_efficiency.py 테스트. 네트워크와 실제 저장소 수정은 하지 않습니다."""

from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

import code_efficiency as ce

HIDE_LINE = "        status: nextReports >= 2 ? 'HIDDEN' : s.status,\n"


class UnusedImportTest(unittest.TestCase):
    def test_removes_unused_name_and_keeps_used_name(self) -> None:
        source = "import { used, unused } from './mod';\nconst value = used();\n"
        updated = ce.fix_unused_imports(source)
        self.assertEqual(updated, "import { used } from './mod';\nconst value = used();\n")

    def test_removes_whole_import_when_nothing_is_used(self) -> None:
        source = "import { unused } from './mod';\nexport const value = 1;\n"
        updated = ce.fix_unused_imports(source)
        self.assertEqual(updated, "export const value = 1;\n")

    def test_keeps_side_effect_import(self) -> None:
        source = "import './index.css';\nexport const value = 1;\n"
        self.assertIsNone(ce.fix_unused_imports(source))

    def test_keeps_type_import_that_is_used(self) -> None:
        source = "import type { DayKey } from './types';\nexport const day: DayKey = 'mon';\n"
        self.assertIsNone(ce.fix_unused_imports(source))

    def test_keeps_alias_target_not_original_name(self) -> None:
        source = "import { raw as used } from './mod';\nconst value = used();\n"
        self.assertIsNone(ce.fix_unused_imports(source))

    def test_multiline_import_drops_one_name(self) -> None:
        source = (
            "import {\n"
            "  used,\n"
            "  unused,\n"
            "  type DayKey,\n"
            "} from './mod';\n"
            "export const day: DayKey = used();\n"
        )
        updated = ce.fix_unused_imports(source)
        self.assertIsNotNone(updated)
        assert updated is not None
        self.assertNotIn("unused", updated)
        self.assertIn("used", updated)
        self.assertIn("type DayKey", updated)

    def test_name_in_comment_is_kept(self) -> None:
        source = "import { maybe } from './mod';\n// maybe is mentioned on purpose\n"
        self.assertIsNone(ce.fix_unused_imports(source))

    def test_default_and_named_import(self) -> None:
        source = "import handler, { used, unused } from './api';\nconst value = handler(used);\n"
        updated = ce.fix_unused_imports(source)
        self.assertEqual(
            updated,
            "import handler, { used } from './api';\nconst value = handler(used);\n",
        )


class ThresholdTest(unittest.TestCase):
    def test_wires_constant_and_existing_import(self) -> None:
        source = (
            "import { computeScheduleExpiresAt, getRequiredConfirmations } from './availability';\n"
            "function hide(s: { status: string }) {\n"
            "  const nextReports = 1;\n"
            "  return {\n"
            f"{HIDE_LINE}"
            "  };\n"
            "}\n"
        )
        updated = ce.wire_hide_threshold(source, "./availability")
        self.assertIsNotNone(updated)
        assert updated is not None
        self.assertIn("REPORT_HIDE_THRESHOLD", updated)
        self.assertNotIn("nextReports >= 2", updated)
        self.assertIn("from './availability'", updated)

    def test_does_not_touch_other_number_two(self) -> None:
        source = "if (nextReports >= 2) {\n  return true;\n}\n"
        self.assertIsNone(ce.wire_hide_threshold(source, "./availability"))

    def test_second_run_is_noop(self) -> None:
        source = (
            "import { REPORT_HIDE_THRESHOLD } from './availability';\n"
            "const row = { status: nextReports >= REPORT_HIDE_THRESHOLD ? 'HIDDEN' : s.status };\n"
        )
        self.assertIsNone(ce.wire_hide_threshold(source, "./availability"))

    def test_adds_import_when_missing(self) -> None:
        source = "import fs from 'node:fs';\nconst row = {\n" + HIDE_LINE + "};\n"
        updated = ce.wire_hide_threshold(source, "./src/lib/availability")
        self.assertIsNotNone(updated)
        assert updated is not None
        self.assertIn(
            "import { REPORT_HIDE_THRESHOLD } from './src/lib/availability';\n",
            updated,
        )


class PlanTest(unittest.TestCase):
    def test_unused_import_wins_over_threshold(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write(
                root,
                "src/a.ts",
                "import { unused } from './mod';\nexport const value = 1;\n",
            )
            self._write(
                root,
                "src/lib/communityStore.ts",
                "import { getRequiredConfirmations } from './availability';\n" + HIDE_LINE,
            )
            planned = ce.plan_fix(root)
            self.assertIsNotNone(planned)
            assert planned is not None
            self.assertEqual(planned.kind, "unused-import")
            self.assertEqual(list(planned.files), ["src/a.ts"])

    def test_threshold_updates_both_copies_and_skips_schema(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write(
                root,
                "src/lib/communityStore.ts",
                "import { getRequiredConfirmations } from './availability';\n"
                "const needed = getRequiredConfirmations;\n"
                + HIDE_LINE,
            )
            self._write(
                root,
                "vite.config.ts",
                "import fs from 'node:fs';\nconst file = fs;\n" + HIDE_LINE,
            )
            self._write(root, "supabase/schema.sql", "report_count + 1 >= 2\n")
            self._write(root, "public/data/ajou-timetable.json", "{}\n")
            planned = ce.plan_fix(root)
            self.assertIsNotNone(planned)
            assert planned is not None
            self.assertEqual(planned.kind, "hide-threshold")
            self.assertEqual(
                set(planned.files),
                {"src/lib/communityStore.ts", "vite.config.ts"},
            )
            self.assertNotIn("supabase/schema.sql", planned.files)
            self.assertNotIn("public/data/ajou-timetable.json", planned.files)

    def test_apply_writes_only_allowlisted_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self._write(
                root,
                "src/lib/communityStore.ts",
                "import { getRequiredConfirmations } from './availability';\n"
                "const needed = getRequiredConfirmations;\n"
                + HIDE_LINE,
            )
            self._write(
                root,
                "vite.config.ts",
                "import fs from 'node:fs';\nconst file = fs;\n" + HIDE_LINE,
            )
            report = root / "report.md"
            result = root / "result.json"
            with contextlib.redirect_stdout(io.StringIO()):
                code = ce.main(
                    [
                        "--root",
                        str(root),
                        "--apply-one",
                        "--report",
                        str(report),
                        "--result",
                        str(result),
                    ]
                )
            self.assertEqual(code, 0)
            payload = json.loads(result.read_text(encoding="utf-8"))
            self.assertTrue(payload["changed"])
            self.assertIn("REPORT_HIDE_THRESHOLD", (root / "vite.config.ts").read_text(encoding="utf-8"))
            self.assertIn("화면에서 달라지는 점은 없습니다.", report.read_text(encoding="utf-8"))

    def test_real_repo_plan_stays_inside_allowlist(self) -> None:
        planned = ce.plan_fix(ce.PROJECT_ROOT)
        if planned is None:
            return
        for rel in planned.files:
            self.assertTrue(ce.is_allowed_rel(rel), rel)

    def _write(self, root: Path, rel: str, text: str) -> None:
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8", newline="\n")


class AllowlistTest(unittest.TestCase):
    def test_blocks_generated_data_and_schema(self) -> None:
        self.assertFalse(ce.is_allowed_rel("public/data/ajou-timetable.json"))
        self.assertFalse(ce.is_allowed_rel("data/raw/courses.json"))
        self.assertFalse(ce.is_allowed_rel("supabase/schema.sql"))
        self.assertFalse(ce.is_allowed_rel("scripts/parser.py"))
        self.assertTrue(ce.is_allowed_rel("src/App.tsx"))
        self.assertTrue(ce.is_allowed_rel("api/parse-timetable-image.ts"))
        self.assertTrue(ce.is_allowed_rel("vite.config.ts"))


if __name__ == "__main__":
    unittest.main()
