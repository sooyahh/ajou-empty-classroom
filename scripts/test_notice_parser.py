"""Unit tests for Ajou University notice extractor and academic calendar exam period parser."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from notice_parser import (
    _closure_dated_ranges,
    extract_building_closures_from_notice,
    extract_date_from_text,
    extract_events_from_notice,
    extract_rooms_from_text,
    normalize_event_activity_title,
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

    def test_normalize_event_activity_title_strips_markers_and_compound_suffixes(self) -> None:
        cases = [
            # 실제 수집 사례: '개최 및 참가 신청 안내'가 '개최 및 참가'로 남던 문제
            (
                "[수학과/BK21] 「겨울학교: 의료·보건 데이터 분석」 개최 및 참가 신청 안내(~12.30 18:00까지)",
                "[수학과/BK21] 「겨울학교: 의료·보건 데이터 분석」",
            ),
            # 실제 수집 사례: 제목 앞 '★오늘마감!' 표식
            (
                "★오늘마감! [앵커] 경기도형 창업특화주택(청년형) 입주자 모집 설명회(선착순 50명)",
                "[앵커] 경기도형 창업특화주택(청년형) 입주자 모집 설명회(선착순 50명)",
            ),
            ("[마감임박] [SW] 해커톤 진행/참여 안내", "[SW] 해커톤"),
            ("[긴급] [학생처] 특강 운영 안내", "[학생처] 특강"),
            ("당일재공지 / [불어권협력센터] 릴레이 세미나(5) 개최 안내", "[불어권협력센터] 릴레이 세미나(5)"),
            # 행사 이름의 일부인 단어는 지우지 않는다
            ("긴급구조 교육 개최 안내", "긴급구조 교육"),
            ("D-Day 축제", "D-Day 축제"),
            # 지울 것만 남는 제목은 원문을 유지한다
            ("오늘마감", "오늘마감"),
        ]
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(normalize_event_activity_title(raw), expected)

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

    def test_exam_period_end_date_crossing_month(self) -> None:
        def calendar_html(month: int, date_text: str) -> str:
            return f"""
            <div class="b-cal-day-box"><p><span>2026</span></p></div>
            <div>
              <p>{month}월</p>
              <div>
                <div class="b-cal-wrap">
                  <p class="b-cal-date">{date_text}</p>
                  <ul class="b-cal-undergrad"><li>[학부]2학기 중간시험</li></ul>
                </div>
              </div>
            </div>
            """

        cases = [
            # 두 자리 월(10·11·12월)로 끝나는 범위가 연도(2010·2011)로 오인되면 안 된다
            (10, "27(화) <span>~</span> 11.2(월)", ("2026-10-27", "2026-11-02")),
            (9, "28(월) <span>~</span> 10.5(월)", ("2026-09-28", "2026-10-05")),
            (4, "28(화) <span>~</span> 5.4(월)", ("2026-04-28", "2026-05-04")),
            # 연말→연초 및 두 자리 연도 접두사
            (12, "28(월) <span>~</span> 1.3(일)", ("2026-12-28", "2027-01-03")),
            (12, "28(월) <span>~</span> 27.1.3(일)", ("2026-12-28", "2027-01-03")),
            # 단일 날짜
            (12, "15(화)", ("2026-12-15", "2026-12-15")),
        ]
        for month, date_text, expected in cases:
            with self.subTest(date_text=date_text):
                periods = parse_academic_calendar_exam_periods(calendar_html(month, date_text), base_year=2026)
                self.assertEqual(len(periods), 1)
                self.assertEqual((periods[0]["startDate"], periods[0]["endDate"]), expected)
                self.assertEqual(periods[0]["id"], f"exam-{expected[0]}-{expected[1]}")

    def test_exam_period_in_year_prefixed_january_header(self) -> None:
        # 실제 학사일정은 다음 해 1·2월 머리글을 "2027. 1월"처럼 연도와 함께 표기한다.
        # 이 머리글도 월 구분으로 인식해야 1·2월 일정이 누락되거나 12월로 오인되지 않는다.
        html_text = """
        <div class="b-cal-day-box"><p><span>2026</span></p></div>
        <div>
          <p>
            12월
          </p>
          <div>
            <div class="b-cal-wrap">
              <p class="b-cal-date">15(화) <span>~</span> 21(월)</p>
              <ul class="b-cal-undergrad"><li><span class="b-cal-pc-hide">[학부]</span>2학기 기말시험</li></ul>
            </div>
          </div>
        </div>
        <div>
          <p>
            2027.
            1월
          </p>
          <div>
            <div class="b-cal-wrap">
              <p class="b-cal-date">11(월) <span>~</span> 15(금)</p>
              <ul class="b-cal-undergrad"><li><span class="b-cal-pc-hide">[학부]</span>동계 계절수업 기말시험</li></ul>
            </div>
          </div>
        </div>
        """
        periods = parse_academic_calendar_exam_periods(html_text, base_year=2026)
        self.assertEqual(
            [(p["title"], p["startDate"], p["endDate"]) for p in periods],
            [
                ("2학기 기말시험", "2026-12-15", "2026-12-21"),
                ("동계 계절수업 기말시험", "2027-01-11", "2027-01-15"),
            ],
        )

    def test_exam_period_with_end_before_start_is_dropped(self) -> None:
        html_text = """
        <div class="b-cal-day-box"><p><span>2026</span></p></div>
        <div>
          <p>10월</p>
          <div>
            <div class="b-cal-wrap">
              <p class="b-cal-date">27(화) <span>~</span> 20(화)</p>
              <ul class="b-cal-undergrad"><li>[학부]2학기 중간시험</li></ul>
            </div>
          </div>
        </div>
        """
        self.assertEqual(parse_academic_calendar_exam_periods(html_text, base_year=2026), [])


    def test_extracts_exam_building_closure_per_day(self) -> None:
        detail = {
            "articleNo": "378716",
            "title": "2027학년도 논술고사 실시에 따른 고사건물 출입통제 및 출입허가신청 안내",
            "category": "학사",
            "writer": "입학처",
            "postDate": "2026-11-05",
            "sourceUrl": "https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=378716",
            "contentHtml": """
            <div class="fr-view">
              <p>2) 신청방법 및 제출기한 : 11.12.(목)까지 소속 부서에 제출</p>
              <p>- 기간 : 고사 당일 (12.05.( 토 ) 06 ~ 23 시 , 12.06( 일 ) 06 시 ~ 19 시까지) 고사 건물 전면 출입 금지</p>
              <p>-고사건물: 다산관, 성호관, 약학관, 율곡관, 체육관, 팔달관, 중앙도서관</p>
            </div>
            """,
        }
        closures = extract_building_closures_from_notice(detail)
        self.assertEqual(
            [(c["date"], c["startMin"], c["endMin"]) for c in closures],
            [("2026-12-05", 360, 1380), ("2026-12-06", 360, 1140)],
        )
        # All 7 buildings from the notice, and 중앙도서관 is not mistaken for 서관 (west)
        self.assertEqual(
            [b["code"] for b in closures[0]["buildings"]],
            ["dasan", "seongho", "pharmacy", "yulgok", "gym", "paldal", "library"],
        )
        self.assertEqual(closures[0]["title"], "2027학년도 논술고사 실시에 따른 고사건물 출입통제")
        self.assertEqual(closures[0]["id"], "closure-378716-2026-12-05")

    def test_closure_falls_back_to_title_for_image_only_notice(self) -> None:
        detail = {
            "articleNo": "378962",
            "title": "제109회 한국어능력시험(TOPIK) 시행에 따른 성호관 출입 제한 안내(11.14~11.15)",
            "postDate": "2026-11-09",
            "sourceUrl": "https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=378962",
            "contentHtml": '<div class="fr-view"><p><img src="poster.png"></p></div>',
        }
        closures = extract_building_closures_from_notice(detail)
        self.assertEqual(
            [(c["date"], c["startMin"], c["endMin"]) for c in closures],
            [("2026-11-14", 0, 1440), ("2026-11-15", 0, 1440)],
        )
        self.assertEqual(closures[0]["buildings"], [{"code": "seongho", "name": "성호관"}])

    def test_non_closure_notice_yields_no_closure(self) -> None:
        detail = {
            "articleNo": "380542",
            "title": "[재공지] 2027학년도 논술고사 시행에 따른 교내 무선인터넷(Wi-Fi) 전면 차단 안내(12/5(토)~12/6(일))",
            "postDate": "2026-12-04",
            "sourceUrl": "https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo=380542",
            "contentHtml": "<p>차단 일시: 2026년 12월 5일(토) 08:00 ~ 12월 6일(일) 16:00</p>",
        }
        self.assertEqual(extract_building_closures_from_notice(detail), [])

    def test_closure_range_spanning_two_dates_and_typo_filter(self) -> None:
        self.assertEqual(
            _closure_dated_ranges("10월 31일(토) 오전 8시 ~ 11월 1일(일) 오후 5시", 2026, 10),
            [("2026-10-31", 480, 1440), ("2026-11-01", 0, 1020)],
        )
        self.assertEqual(
            _closure_dated_ranges("2026.08.09.(일) 06:00 ~ 18:00", 2026, 8),
            [("2026-08-09", 360, 1080)],
        )
        # A date earlier than the post date (notice typo "01월") is dropped
        self.assertEqual(
            _closure_dated_ranges(
                "일시 : 2026 년 01 월 31 일 ( 토 ) 오전 8 시 ~ 11 월 1 일 ( 일 ) 오후 5 시",
                2026,
                10,
                "2026-10-28",
            ),
            [("2026-11-01", 0, 1020)],
        )

    def test_year_less_dates_across_new_year(self) -> None:
        # December post about January -> next year
        self.assertEqual(extract_date_from_text("1월 5일(화) 특강", 2026, 12), "2027-01-05")
        # January post recalling December -> last year, not a phantom event next December
        self.assertEqual(extract_date_from_text("12/30(수) 행사 결과", 2027, 1), "2026-12-30")
        # Mid-year posts keep the post year
        self.assertEqual(extract_date_from_text("12월 3일 행사", 2026, 6), "2026-12-03")
        # A January closure notice spanning New Year keeps only the dates from the post date on
        self.assertEqual(
            _closure_dated_ranges("12.31(목) ~ 1.2(토) 출입 통제", 2027, 1, "2027-01-01"),
            [("2027-01-02", 0, 1440)],
        )

if __name__ == "__main__":
    unittest.main()
