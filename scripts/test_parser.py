"""Unit tests for Ajou University timetable parser."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from parser import (
    build_courses_dataset,
    build_timetable_dataset,
    parse_course_schedule_slots,
    parse_course_slots,
    parse_period_to_minutes,
    parse_room_info,
)


class TestAjouTimetableParser(unittest.TestCase):
    def test_numeric_and_half_periods(self) -> None:
        self.assertEqual(parse_period_to_minutes("0"), (480, 530))
        self.assertEqual(parse_period_to_minutes("1"), (540, 590))
        self.assertEqual(parse_period_to_minutes("5.5"), (810, 860))
        self.assertEqual(parse_period_to_minutes("8.5"), (990, 1040))
        self.assertEqual(parse_period_to_minutes("10"), (1080, 1130))
        self.assertEqual(parse_period_to_minutes("13"), (1260, 1310))

    def test_alphabet_periods(self) -> None:
        self.assertEqual(parse_period_to_minutes("Z"), (480, 530))
        self.assertEqual(parse_period_to_minutes("A"), (540, 615))
        self.assertEqual(parse_period_to_minutes("B"), (630, 705))
        self.assertEqual(parse_period_to_minutes("C"), (720, 795))
        self.assertEqual(parse_period_to_minutes("D"), (810, 885))
        self.assertEqual(parse_period_to_minutes("E"), (900, 975))
        self.assertEqual(parse_period_to_minutes("F"), (990, 1065))
        self.assertEqual(parse_period_to_minutes("G"), (1080, 1155))
        self.assertEqual(parse_period_to_minutes("H"), (1170, 1245))

    def test_direct_time_range(self) -> None:
        self.assertEqual(parse_period_to_minutes("19:30~22:00"), (1170, 1320))
        self.assertEqual(parse_period_to_minutes("09:00~10:30"), (540, 630))

    def test_room_normalization_and_floors(self) -> None:
        r1 = parse_room_info("팔409")
        assert r1 is not None
        self.assertEqual(r1["buildingCode"], "paldal")
        self.assertEqual(r1["buildingName"], "팔달관")
        self.assertEqual(r1["floor"], 4)
        self.assertEqual(r1["floorLabel"], "4층")
        self.assertEqual(r1["displayName"], "팔달관 409호")

        r2 = parse_room_info("팔1025")
        assert r2 is not None
        self.assertEqual(r2["floor"], 10)
        self.assertEqual(r2["floorLabel"], "10층")

        r3 = parse_room_info("다B106")
        assert r3 is not None
        self.assertEqual(r3["buildingCode"], "dasan")
        self.assertEqual(r3["buildingName"], "다산관")
        self.assertEqual(r3["roomNumber"], "B106")
        self.assertEqual(r3["floor"], -1)
        self.assertEqual(r3["floorLabel"], "B1층")

        r4 = parse_room_info("신학B103")
        assert r4 is not None
        self.assertEqual(r4["buildingCode"], "shinhak")
        self.assertEqual(r4["buildingName"], "신학생회관")
        self.assertEqual(r4["floor"], -1)

        r5 = parse_room_info("B101")
        assert r5 is not None
        self.assertEqual(r5["buildingCode"], "hongjae")
        self.assertEqual(r5["buildingName"], "홍재관")
        self.assertEqual(r5["roomNumber"], "B101")
        self.assertEqual(r5["floor"], -1)

        r6 = parse_room_info("102")
        assert r6 is not None
        self.assertEqual(r6["buildingCode"], "hongjae")
        self.assertEqual(r6["floor"], 1)

        r7 = parse_room_info("국제205")
        assert r7 is not None
        self.assertEqual(r7["buildingName"], "국제")
        self.assertEqual(r7["roomNumber"], "205")

    def test_missing_spaces_and_parentheses_fallback(self) -> None:
        slots, unparsed = parse_course_slots(
            {
                "sbjtKorNm": "시설경영",
                "maLecturerEmplNm": "김교수",
                "ltTmNm": "금5.5(산811) 금6.5(산811)금7.5(산811) ",
                "ltRoomNm": "산811",
            }
        )
        self.assertFalse(unparsed)
        self.assertEqual(len(slots), 3)
        self.assertEqual([s["startMin"] for s in slots], [810, 870, 930])

        slots2, unparsed2 = parse_course_slots(
            {
                "sbjtKorNm": "실시설계",
                "maLecturerEmplNm": "이교수",
                "ltTmNm": "수8.5(산825) 수9.5(산825) 수10.5",
                "ltRoomNm": "산825",
            }
        )
        self.assertFalse(unparsed2)
        self.assertEqual(len(slots2), 3)
        self.assertTrue(all(s["room"]["shortCode"] == "산825" for s in slots2))

    def test_direct_time_and_multi_room_and_empty_room(self) -> None:
        slots, unparsed = parse_course_slots(
            {
                "sbjtKorNm": "야간세미나",
                "maLecturerEmplNm": "박교수",
                "ltTmNm": "목19:30~22:00 (다307)",
                "ltRoomNm": "다307",
            }
        )
        self.assertFalse(unparsed)
        self.assertEqual(len(slots), 1)
        self.assertEqual((slots[0]["startMin"], slots[0]["endMin"]), (1170, 1320))

        multi_slots, unparsed_m = parse_course_slots(
            {
                "sbjtKorNm": "약학특강",
                "ltTmNm": "월A(약105,약106)",
                "ltRoomNm": "약105,약106",
            }
        )
        self.assertFalse(unparsed_m)
        self.assertEqual({s["room"]["shortCode"] for s in multi_slots}, {"약105", "약106"})

        empty_slots, unparsed_e = parse_course_slots(
            {
                "sbjtKorNm": "온라인강의",
                "ltTmNm": "월6() 월7()",
                "ltRoomNm": "",
            }
        )
        self.assertFalse(unparsed_e)
        self.assertEqual(empty_slots, [])

    def test_dedup_and_consecutive_merge(self) -> None:
        courses = [
            # Duplicate cross-listed course
            {
                "sbjtKorNm": "한국어초급",
                "maLecturerEmplNm": "이건희",
                "ltTmNm": "월10(다B115) 월11(다B115) 월12(다B115)",
                "ltRoomNm": "다B115",
                "_source": "grad",
            },
            {
                "sbjtKorNm": "한국어초급",
                "maLecturerEmplNm": "이건희",
                "ltTmNm": "월10(다B115) 월11(다B115) 월12(다B115)",
                "ltRoomNm": "다B115",
                "_source": "grad",
            },
            # Consecutive alphabet blocks (15 min break)
            {
                "sbjtKorNm": "지능형사물인터넷",
                "maLecturerEmplNm": "홍교수",
                "ltTmNm": "수F(팔409) 수G(팔409)",
                "ltRoomNm": "팔409",
                "_source": "undergrad",
            },
            # Different course right after should NOT merge
            {
                "sbjtKorNm": "강화학습기초",
                "maLecturerEmplNm": "최교수",
                "ltTmNm": "수H(팔409)",
                "ltRoomNm": "팔409",
                "_source": "undergrad",
            },
        ]
        ds = build_timetable_dataset(
            courses,
            year="2026",
            semester_code="U0002003",
            semester_label="2026학년도 2학기",
        )
        rooms = {r["shortCode"]: r for r in ds["rooms"]}

        da_mon = rooms["다B115"]["schedules"]["mon"]
        self.assertEqual(len(da_mon), 1)
        self.assertEqual((da_mon[0]["startMin"], da_mon[0]["endMin"]), (1080, 1250))

        pal_wed = rooms["팔409"]["schedules"]["wed"]
        self.assertEqual(len(pal_wed), 2)
        self.assertEqual((pal_wed[0]["startMin"], pal_wed[0]["endMin"]), (990, 1155))
        self.assertEqual((pal_wed[1]["startMin"], pal_wed[1]["endMin"]), (1170, 1245))

    def test_strips_trailing_ho_suffix_from_room_number(self) -> None:
        cases = [
            ("송101호", "songjae-101", "101", "송101", "송재관 101호"),
            ("송102호", "songjae-102", "102", "송102", "송재관 102호"),
            ("101호", "hongjae-101", "101", "홍101", "홍재관 101호"),
            ("국제205호", "etc_국제-205", "205", "국제205", "국제 205호"),
        ]
        for raw, expected_id, expected_num, expected_short, expected_display in cases:
            info = parse_room_info(raw)
            assert info is not None
            self.assertEqual(info["id"], expected_id)
            self.assertEqual(info["roomNumber"], expected_num)
            self.assertEqual(info["shortCode"], expected_short)
            self.assertEqual(info["displayName"], expected_display)

    def test_course_schedule_slots_preserves_online_and_splits_rooms(self) -> None:
        # 1. Online timed slots are preserved without room fields
        online_slots = parse_course_schedule_slots(
            {
                "sbjtKorNm": "건강문제와 간호",
                "ltTmNm": "월6() 월7()",
                "ltRoomNm": "",
            }
        )
        self.assertEqual(len(online_slots), 1)
        self.assertEqual(online_slots[0]["day"], "mon")
        self.assertEqual((online_slots[0]["startMin"], online_slots[0]["endMin"]), (840, 950))
        self.assertNotIn("roomId", online_slots[0])

        # 2. Multi-room token collapses into single slot
        multi_slots = parse_course_schedule_slots(
            {
                "sbjtKorNm": "약학특강",
                "ltTmNm": "월A(약105,약106)",
                "ltRoomNm": "약105,약106",
            }
        )
        self.assertEqual(len(multi_slots), 1)
        self.assertEqual(multi_slots[0]["roomShortCode"], "약105·약106")
        self.assertEqual(multi_slots[0]["buildingCode"], "pharmacy")

        # 3. Same-day room change keeps separate slots while merging consecutive same-room slots
        split_slots = parse_course_schedule_slots(
            {
                "sbjtKorNm": "AI캡스톤디자인",
                "ltTmNm": "수E(팔409) 수F(팔317) 수G(팔317) 수H(팔317)",
                "ltRoomNm": "팔409,팔317",
            }
        )
        self.assertEqual(len(split_slots), 2)
        self.assertEqual(split_slots[0]["roomShortCode"], "팔409")
        self.assertEqual((split_slots[0]["startMin"], split_slots[0]["endMin"]), (900, 975))
        self.assertEqual(split_slots[1]["roomShortCode"], "팔317")
        self.assertEqual((split_slots[1]["startMin"], split_slots[1]["endMin"]), (990, 1245))

    def test_build_courses_dataset_sections_and_cross_listing(self) -> None:
        raw_courses = [
            # Same (sbjtCd, title, professor) but different sections via tlsnNo
            {
                "sbjtCd": "CCMP113",
                "clssNo": "1",
                "tlsnNo": "I009",
                "sbjtKorNm": "AI리터러시",
                "maLecturerEmplNm": "배상현",
                "sustCdNm": "경영학과",
                "ltTmNm": "월C(연암104) 수C(연암104)",
                "ltRoomNm": "연암104",
                "pnt": 3.0,
                "_source": "undergrad",
            },
            {
                "sbjtCd": "CCMP113",
                "clssNo": "2",
                "tlsnNo": "I010",
                "sbjtKorNm": "AI리터러시",
                "maLecturerEmplNm": "배상현",
                "sustCdNm": "경영학과",
                "ltTmNm": "월E(연암104) 수E(연암104)",
                "ltRoomNm": "연암104",
                "pnt": 3.0,
                "_source": "undergrad",
            },
            # Cross-listed identical tlsnNo across departments -> should collapse to 1 section
            {
                "sbjtCd": "PBA111",
                "clssNo": "1",
                "tlsnNo": "K012",
                "sbjtKorNm": "행정학개론",
                "maLecturerEmplNm": "김소희",
                "sustCdNm": "심리학과",
                "ltTmNm": "화C(율358-1) 금C(율358-1)",
                "ltRoomNm": "율358-1",
                "pnt": 3.0,
                "_source": "undergrad",
            },
            {
                "sbjtCd": "PBA111",
                "clssNo": "1",
                "tlsnNo": "K012",
                "sbjtKorNm": "행정학개론",
                "maLecturerEmplNm": "김소희",
                "sustCdNm": "행정학과",
                "ltTmNm": "화C(율358-1) 금C(율358-1)",
                "ltRoomNm": "율358-1",
                "pnt": 3.0,
                "_source": "undergrad",
            },
            # Course without time should be excluded
            {
                "sbjtCd": "NSC4218",
                "clssNo": "1",
                "tlsnNo": "G064",
                "sbjtKorNm": "현장인턴십4",
                "maLecturerEmplNm": "박상규",
                "sustCdNm": "화학과",
                "ltTmNm": "",
                "ltRoomNm": "",
                "_source": "undergrad",
            },
        ]
        ds = build_courses_dataset(
            raw_courses,
            year="2026",
            semester_code="U0002003",
            semester_label="2026학년도 2학기",
        )
        self.assertEqual(ds["totalSections"], 3)
        by_id = {c["id"]: c for c in ds["courses"]}
        self.assertIn("I009", by_id)
        self.assertIn("I010", by_id)
        self.assertNotEqual(by_id["I009"]["slots"], by_id["I010"]["slots"])
        self.assertEqual(by_id["I009"]["credits"], 3)

        k012 = by_id["K012"]
        self.assertEqual(k012["department"], "심리학과")
        self.assertEqual(k012["departments"], ["심리학과", "행정학과"])
        self.assertNotIn("G064", by_id)


if __name__ == "__main__":
    unittest.main()
