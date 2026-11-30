"""Unit tests for Ajou University notice extractor and academic calendar exam period parser."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from notice_parser import (
    extract_events_from_notice,
    extract_rooms_from_text,
    parse_academic_calendar_exam_periods,
)


class TestAjouNoticeParser(unittest.TestCase):
    def test_excludes_partial_exam_proctor_notices_to_prevent_confusion(self) -> None:
        detail = {
            "articleNo": "379941",
            "title": "[AI융합교육원] 2026-2학기 AI리터러시 교과목 기말고사 대학원생 감독 모집",
            "category": "학사",
            "writer": "소프트웨어융합대학교학팀",
            "postDate": "2026-11-25",
            "sourceUrl": "https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=379941",
            "contentHtml": """
            <div class="fr-view">
              <table>
                <tr><td>12/17(목)</td><td>10:30-12:30</td><td>팔달관 409호</td></tr>
              </table>
            </div>
            """,
        }
        self.assertEqual(extract_events_from_notice(detail), [])

    def test_extracts_non_exam_contest_and_repost_seminar(self) -> None:
        detail = {
            "articleNo": "379536",
            "title": "[수학과/소학회 MiC 주관] 제6회 산업수학프로그래밍 경진대회 개최 안내(12.03.(목))",
            "category": "행사",
            "writer": "수학과",
            "postDate": "2026-11-17",
            "sourceUrl": "https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=379536",
            "contentHtml": """
            <div class="fr-view">
              <p>■ 일시: 2026.12.03.(목) 18:00 ~ 20:00 (*17:50분까지 입실완료)</p>
              <p>■ 장소: 팔달관 311호</p>
              <p>■ 신청기한: 2026.11.26.(목) 23:59까지 구글 폼 신청</p>
            </div>
            """,
        }
        events = extract_events_from_notice(detail)
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["eventKind"], "EVENT")
        self.assertEqual(events[0]["date"], "2026-12-03")
        self.assertEqual((events[0]["startMin"], events[0]["endMin"]), (1080, 1200))
        self.assertEqual(events[0]["room"]["id"], "paldal-311")

        repost_detail = {
            "articleNo": "379930",
            "title": "당일재공지 / [불어권협력센터] 2026학년도 릴레이 세미나(4) 개최 안내",
            "category": "행사",
            "writer": "불어권협력센터",
            "postDate": "2026-11-25",
            "sourceUrl": "https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=379930",
            "contentHtml": """
            <div class="fr-view">
              <p>■ 일시: 2026.11.25.(수) 15:00 ~ 16:30</p>
              <p>■ 장소: 다산관 506호</p>
            </div>
            """,
        }
        repost_events = extract_events_from_notice(repost_detail)
        self.assertEqual(len(repost_events), 1)
        self.assertEqual(
            repost_events[0]["title"], "[불어권협력센터] 2026학년도 릴레이 세미나(4)"
        )

    def test_multi_room_comma_list_extraction(self) -> None:
        rooms = extract_rooms_from_text("다산관 B106호, B121호(대강당)")
        self.assertEqual({r["id"] for r in rooms}, {"dasan-B106", "dasan-B121"})

    def test_ignores_admin_office_contact_address(self) -> None:
        detail = {
            "articleNo": "379000",
            "title": "장학금 서류 제출 안내",
            "category": "장학",
            "writer": "교학팀",
            "postDate": "2026-11-20",
            "sourceUrl": "https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=379000",
            "contentHtml": """
            <div class="fr-view">
              <p>신청기간: 2026.11.20. 09:00 ~ 18:00</p>
              <p>문의처: 팔달관 708호 교학팀</p>
            </div>
            """,
        }
        self.assertEqual(extract_events_from_notice(detail), [])

    def test_parse_academic_calendar_exam_periods(self) -> None:
        sample_html = """
        <div class="b-cal-day-box"><p><span>2026</span></p></div>
        <div>
          <p>4월</p>
          <div>
            <div class="b-cal-wrap">
              <p class="b-cal-date">21(화) <span>~</span> 27(월)</p>
              <ul class="b-cal-undergrad">
                <li><span class="b-cal-pc-hide">[학부]</span>1학기 중간시험</li>
              </ul>
            </div>
          </div>
        </div>
        <div>
          <p>12월</p>
          <div>
            <div class="b-cal-wrap">
              <p class="b-cal-date">15(화) <span>~</span> 21(월)</p>
              <ul class="b-cal-undergrad">
                <li><span class="b-cal-pc-hide">[학부]</span>2학기 기말시험</li>
              </ul>
            </div>
          </div>
        </div>
        """
        periods = parse_academic_calendar_exam_periods(sample_html, base_year=2026)
        self.assertEqual(len(periods), 2)
        self.assertEqual(periods[0]["title"], "1학기 중간시험")
        self.assertEqual((periods[0]["startDate"], periods[0]["endDate"]), ("2026-04-21", "2026-04-27"))
        self.assertEqual(periods[1]["title"], "2학기 기말시험")
        self.assertEqual((periods[1]["startDate"], periods[1]["endDate"]), ("2026-12-15", "2026-12-21"))


if __name__ == "__main__":
    unittest.main()
