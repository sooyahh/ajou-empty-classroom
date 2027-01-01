"""Pure HTML and Korean schedule extraction utilities for Ajou University notices."""

from __future__ import annotations

import base64
import html
import json
import re
import urllib.request
from datetime import date, datetime
from typing import Any

from parser import BUILDING_PREFIX_MAP, parse_room_info

# Full building name -> short prefix used by parse_room_info
BUILDING_NAME_TO_PREFIX: list[tuple[str, str]] = [
    ("산학협력원", "산"),
    ("산학협력관", "산"),
    ("신학생회관", "신학"),
    ("토목실험동", "토실"),
    ("화공실험동", "화실"),
    ("에너지센터", "전"),
    ("캠퍼스플라자", "캠"),
    ("팔달관", "팔"),
    ("성호관", "성"),
    ("다산관", "다"),
    ("율곡관", "율"),
    ("원천관", "원"),
    ("연암관", "연암"),
    ("혜강관", "혜"),
    ("종합관", "종"),
    ("약학관", "약"),
    ("송재관", "송"),
    ("홍재관", "홍"),
    ("광교관", "광"),
    ("미래관", "미"),
    ("일신관", "일"),
    ("웰빙센터", "웰"),
    ("체육관", "체"),
    ("학군단", "학"),
    ("서관", "서"),
    ("동관", "동"),
]

BUILDING_FULL_NAMES_RE = "|".join(re.escape(name) for name, _ in BUILDING_NAME_TO_PREFIX)
BUILDING_PREFIX_MAP_DICT = dict(BUILDING_NAME_TO_PREFIX)

# Matches e.g. "팔달관 409호", "율곡관 150호(강당)", "다산관 B106호, B121호(대강당)"
FULL_ROOM_LIST_PATTERN = re.compile(
    rf"({BUILDING_FULL_NAMES_RE})\s*((?:(?:지하\s*)?B?\d{{3,4}}(?:-\d{{1,2}}|-[A-Z])?\s*호?(?:\([^)]*\))?(?:\s*[,/·]\s*)?)+)",
    re.IGNORECASE,
)
ROOM_ITEM_PATTERN = re.compile(
    r"(지하\s*)?(B?\d{3,4}(?:-\d{1,2}|-[A-Z])?)\s*호?",
    re.IGNORECASE,
)

EXAM_KEYWORDS = (
    "기말고사",
    "중간고사",
    "기말시험",
    "중간시험",
    "일제고사",
    "고사장",
    "감독 모집",
    "감독자 모집",
    "자격시험",
    "논술고사",
)

CALENDAR_EXAM_KEYWORDS = (
    "중간시험",
    "기말시험",
    "중간고사",
    "기말고사",
    "정기고사",
)

# Matches shorthand like "팔409", "다B106", "성304" when bounded cleanly
SHORT_PREFIXES_RE = "|".join(re.escape(p) for p, _ in BUILDING_PREFIX_MAP)
SHORT_ROOM_PATTERN = re.compile(
    rf"(?<![가-힣A-Za-z0-9])({SHORT_PREFIXES_RE})(B?\d{{3,4}}(?:-\d{{1,2}}|-[A-Z])?)(?![0-9])"
)

# Lines/clauses to skip to avoid false positives (application deadlines, admin office addresses)
DEADLINE_KEYWORDS = (
    "신청기간",
    "모집기간",
    "접수기간",
    "신청기한",
    "제출기한",
    "접수기한",
    "등록기간",
    "신청마감",
    "모집마감",
)
OFFICE_KEYWORDS = (
    "문의",
    "문의처",
    "제출처",
    "접수처",
    "방문접수",
    "교학팀",
    "행정실",
    "사무실",
    "담당부서",
    "연락처",
)

DATE_FULL_PATTERN = re.compile(
    r"(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?"
)
DATE_SHORT_PATTERN = re.compile(
    r"(?<!\d)(\d{1,2})\s*(?:[/월.]\s*)(\d{1,2})\s*일?\s*(?:\([월화수목금토일]\))?"
)

TIME_RANGE_COLON_PATTERN = re.compile(
    r"(오전|오후)?\s*(\d{1,2})\s*[:시]\s*(\d{2})?\s*분?\s*[~\-–]\s*(오전|오후)?\s*(\d{1,2})\s*[:시]\s*(\d{2})?\s*분?"
)
TIME_SINGLE_PATTERN = re.compile(
    r"(오전|오후)?\s*(\d{1,2})\s*(?:[:]\s*(\d{2})|시\s*(?:(\d{1,2})\s*분)?)"
)


def _clean_html_text(raw: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw))).strip()


def _strip_html_to_lines(fragment: str) -> list[str]:
    text = re.sub(r"<(br|p|div|li|tr|h[1-6])[^>]*>", "\n", fragment, flags=re.IGNORECASE)
    text = re.sub(r"<td[^>]*>|<th[^>]*>", " | ", text, flags=re.IGNORECASE)
    text = re.sub(r"<script[\s\S]*?</script>|<style[\s\S]*?</style>", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text).replace("\xa0", " ")
    lines = [re.sub(r"\s+", " ", line).strip() for line in text.splitlines()]
    return [ln for ln in lines if ln]


def _normalize_post_date(raw: str) -> str:
    s = raw.strip()
    m4 = re.search(r"(20\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})", s)
    if m4:
        return f"{int(m4.group(1)):04d}-{int(m4.group(2)):02d}-{int(m4.group(3)):02d}"
    m2 = re.search(r"(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})", s)
    if m2:
        return f"20{int(m2.group(1)):02d}-{int(m2.group(2)):02d}-{int(m2.group(3)):02d}"
    return ""


def parse_notice_list_html(page_html: str) -> list[dict[str, Any]]:
    """Parse Ajou notice board list HTML into article metadata dicts."""
    items: list[dict[str, Any]] = []
    seen: set[str] = set()

    for tr in re.findall(r"<tr[^>]*>[\s\S]*?</tr>", page_html, flags=re.IGNORECASE):
        m_art = re.search(r"articleNo=(\d+)", tr)
        if not m_art:
            continue
        article_no = m_art.group(1)
        if article_no in seen:
            continue
        seen.add(article_no)

        is_pinned = "b-top-box" in tr or "num-notice" in tr

        m_title = re.search(
            r'<a[^>]*articleNo=' + article_no + r'[^>]*>([\s\S]*?)</a>',
            tr,
            flags=re.IGNORECASE,
        )
        title = _clean_html_text(m_title.group(1)) if m_title else ""

        m_cate = re.search(r'<span[^>]*class="b-cate"[^>]*>([\s\S]*?)</span>', tr)
        category = _clean_html_text(m_cate.group(1)) if m_cate else ""

        m_writer = re.search(r'<span[^>]*class="b-writer"[^>]*>([\s\S]*?)</span>', tr)
        writer = _clean_html_text(m_writer.group(1)) if m_writer else ""

        m_date = re.search(r'<span[^>]*class="b-date"[^>]*>([\s\S]*?)</span>', tr)
        post_date = _normalize_post_date(m_date.group(1)) if m_date else ""

        items.append(
            {
                "articleNo": article_no,
                "title": title,
                "category": category,
                "writer": writer,
                "postDate": post_date,
                "isPinned": is_pinned,
            }
        )

    return items


def parse_notice_detail_html(article_no: str, detail_html: str) -> dict[str, Any]:
    """Parse an Ajou notice detail page into structured fields."""
    m_title = re.search(r'<span[^>]*class="b-title"[^>]*>([\s\S]*?)</span>', detail_html)
    title = _clean_html_text(m_title.group(1)) if m_title else ""

    m_cate = re.search(r'<span[^>]*class="b-cate"[^>]*>([\s\S]*?)</span>', detail_html)
    category = re.sub(r"[\[\]\s]+", "", _clean_html_text(m_cate.group(1))) if m_cate else ""

    m_writer = re.search(r'<li[^>]*class="b-writer-box"[^>]*>([\s\S]*?)</li>', detail_html)
    writer = _clean_html_text(m_writer.group(1)) if m_writer else ""

    m_date = re.search(r'<li[^>]*class="b-date-box"[^>]*>([\s\S]*?)</li>', detail_html)
    post_date = _normalize_post_date(m_date.group(1)) if m_date else ""

    content_html = ""
    if "b-content-box" in detail_html:
        part = detail_html.split("b-content-box", 1)[1]
        if "b-pager-box" in part:
            part = part.split("b-pager-box", 1)[0]
        content_html = part

    images = [
        f"https://www.ajou.ac.kr{src}" if src.startswith("/") else src
        for src in re.findall(r'<img[^>]+src="([^"]+)"', content_html, flags=re.IGNORECASE)
        if "/_attach/" in src
    ]

    return {
        "articleNo": str(article_no),
        "title": title,
        "category": category,
        "writer": writer,
        "postDate": post_date,
        "contentHtml": content_html,
        "images": images,
        "sourceUrl": f"https://www.ajou.ac.kr/kr/ajou/notice.do?mode=view&articleNo={article_no}",
    }


def _to_24h(hour: int, ampm: str | None) -> int:
    if ampm == "오후" and 1 <= hour <= 11:
        return hour + 12
    if ampm == "오전" and hour == 12:
        return 0
    return hour


def _infer_year(month: int, ref_year: int, ref_month: int) -> int:
    """Guess the year of a year-less "M.D" date relative to the notice's post month.

    Notices around New Year mention dates on the other side of it: a November/December post
    about "1.5" means next January, and a January/February post recalling "12.30" means last
    December (not a phantom event eleven months ahead).
    """
    if ref_month >= 11 and month <= 2:
        return ref_year + 1
    if ref_month <= 2 and month >= 11:
        return ref_year - 1
    return ref_year


def extract_date_from_text(text: str, ref_year: int, ref_month: int = 1) -> str | None:
    """Extract YYYY-MM-DD date from Korean text."""
    m_full = DATE_FULL_PATTERN.search(text)
    if m_full:
        y, mo, d = map(int, m_full.groups())
        try:
            return date(y, mo, d).isoformat()
        except ValueError:
            pass

    for m_short in DATE_SHORT_PATTERN.finditer(text):
        mo, d = int(m_short.group(1)), int(m_short.group(2))
        if not (1 <= mo <= 12 and 1 <= d <= 31):
            continue
        # Avoid confusing time like "10:30" (not matched) or "12.000원"
        span_end = m_short.end()
        if span_end < len(text) and text[span_end : span_end + 1] in (":", "원", "명", "시", "%"):
            continue
        # Require either / or 월 or weekday parenthesis or dot followed by day
        matched_str = m_short.group(0)
        if "/" not in matched_str and "월" not in matched_str and "(" not in matched_str:
            if "." not in matched_str:
                continue
        year = _infer_year(mo, ref_year, ref_month)
        try:
            return date(year, mo, d).isoformat()
        except ValueError:
            continue

    return None


def extract_time_range_from_text(text: str) -> tuple[int, int] | None:
    """Extract (startMin, endMin) from Korean time text."""
    m_range = TIME_RANGE_COLON_PATTERN.search(text)
    if m_range:
        s_ampm, sh_s, sm_s, e_ampm, eh_s, em_s = m_range.groups()
        sh = _to_24h(int(sh_s), s_ampm)
        sm = int(sm_s) if sm_s else 0
        # Inherit 오후 if start had 오후 and end has no ampm & eh < sh
        eff_e_ampm = e_ampm
        if not eff_e_ampm and s_ampm == "오후" and int(eh_s) <= 11:
            eff_e_ampm = "오후"
        eh = _to_24h(int(eh_s), eff_e_ampm)
        em = int(em_s) if em_s else 0
        start_min = sh * 60 + sm
        end_min = eh * 60 + em
        if 420 <= start_min < end_min <= 1440:
            return (start_min, end_min)

    m_single = TIME_SINGLE_PATTERN.search(text)
    if m_single:
        ampm, h_s, m_colon, m_kor = m_single.groups()
        # Ignore standalone numbers like "12시" if preceded by "23:59" deadline
        h = _to_24h(int(h_s), ampm)
        m = int(m_colon) if m_colon else (int(m_kor) if m_kor else 0)
        start_min = h * 60 + m
        if 480 <= start_min <= 1320:
            end_min = min(1320, start_min + 120)
            if end_min > start_min:
                return (start_min, end_min)

    return None


def classify_notice_event_kind(raw_title: str, row_or_body: str = "") -> str:
    """Classify notice-derived room occupancy as EXAM vs EVENT."""
    combined = f"{raw_title} {row_or_body}"
    if any(k in combined for k in EXAM_KEYWORDS):
        return "EXAM"
    return "EVENT"


def normalize_event_activity_title(raw_title: str) -> str:
    """Convert a notice post title (e.g. '...감독 모집', '...신청 안내') into the actual room activity name."""
    t = raw_title.strip()
    # Remove leading repost prefixes
    t = re.sub(r"^(?:당일\s*재공지|재공지)\s*[/·:\-]?\s*", "", t)
    # Remove leading urgency markers like '★오늘마감!', '[마감임박]', '[긴급]'
    t = re.sub(
        r"^(?:[★☆※◆■●▶\s]*(?:[\[(](?:오늘\s*마감|마감\s*임박|D-\d+|긴급)[\])]|오늘\s*마감|마감\s*임박)"
        r"[!！]*\s*)+",
        "",
        t,
    )
    t = re.sub(r"^[★☆※◆■●▶]+\s*", "", t)
    # Remove proctor recruitment phrases
    t = re.sub(r"\s*대학원생\s*감독(?:자|관)?\s*모집(?:\s*안내)?", "", t)
    t = re.sub(r"\s*감독(?:자|관|위원)?\s*모집(?:\s*안내)?", "", t)
    # Remove participant recruitment / announcement suffixes
    t = re.sub(r"\s*참가(?:자|팀|학생)?\s*모집.*$", "", t)
    # Single or compound suffixes: '신청 안내', '개최 및 참가 신청 안내', '진행/참여 안내'
    t = re.sub(r"\s*(?:(?:개최|진행|운영|신청|참여|참가)\s*(?:및|/|·)?\s*)+안내.*$", "", t)
    # Remove trailing date parentheses like (12.03.(목))
    t = re.sub(r"\s*\(\d{1,2}[./]\d{1,2}\.?(?:\([월화수목금토일]\))?\)\s*$", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t or raw_title.strip()


def extract_rooms_from_text(text: str) -> list[dict[str, Any]]:
    """Extract normalized Ajou classroom dicts from Korean notice text, supporting comma-listed rooms."""
    found: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for m in FULL_ROOM_LIST_PATTERN.finditer(text):
        b_full = m.group(1)
        rooms_tail = m.group(2)
        prefix = BUILDING_PREFIX_MAP_DICT.get(b_full)
        if not prefix:
            continue
        for rm_m in ROOM_ITEM_PATTERN.finditer(rooms_tail):
            has_basement_word = bool(rm_m.group(1))
            room_num = rm_m.group(2).upper()
            if has_basement_word and not room_num.startswith("B"):
                room_num = f"B{room_num}"
            info = parse_room_info(f"{prefix}{room_num}")
            if info and info["id"] not in seen_ids:
                seen_ids.add(info["id"])
                found.append(info)

    for m in SHORT_ROOM_PATTERN.finditer(text):
        raw = f"{m.group(1)}{m.group(2)}"
        info = parse_room_info(raw)
        if info and info["id"] not in seen_ids:
            seen_ids.add(info["id"])
            found.append(info)

    return found


def _is_deadline_line(line: str) -> bool:
    return any(k in line for k in DEADLINE_KEYWORDS)


def _is_office_only_line(line: str) -> bool:
    if any(lbl in line for lbl in ("장소", "강의실", "고사장", "시험실")):
        return False
    return any(k in line for k in OFFICE_KEYWORDS)


def extract_events_from_notice(detail: dict[str, Any]) -> list[dict[str, Any]]:
    """Extract irregular non-exam classroom events from a parsed Ajou notice detail dict.

    Partial exam/proctor notices are intentionally excluded because individual course
    exam rooms cannot be verified campus-wide; official exam periods are instead
    surfaced via the academic calendar warning banner.
    """
    content_html = detail.get("contentHtml") or ""
    if not content_html:
        return []

    raw_title = detail.get("title") or ""
    if classify_notice_event_kind(raw_title) == "EXAM":
        return []

    post_date = detail.get("postDate") or ""
    ref_year = int(post_date[:4]) if len(post_date) >= 4 else datetime.now().year
    ref_month = int(post_date[5:7]) if len(post_date) >= 7 else datetime.now().month

    events: list[dict[str, Any]] = []
    seen_keys: set[tuple[str, str, int, int]] = set()

    def add_event(
        ev_date: str,
        start_min: int,
        end_min: int,
        room: dict[str, Any],
        context_text: str = "",
    ) -> None:
        if classify_notice_event_kind(raw_title, context_text) == "EXAM":
            return
        key = (room["id"], ev_date, start_min, end_min)
        if key in seen_keys:
            return
        seen_keys.add(key)
        clean_title = normalize_event_activity_title(raw_title)
        events.append(
            {
                "id": f"notice-{detail['articleNo']}-{room['id']}-{ev_date}-{start_min}",
                "sourceType": "NOTICE",
                "eventKind": "EVENT",
                "articleNo": detail["articleNo"],
                "title": clean_title,
                "noticeTitle": raw_title,
                "category": detail.get("category") or "공지",
                "department": detail.get("writer") or "",
                "date": ev_date,
                "startMin": start_min,
                "endMin": end_min,
                "room": room,
                "sourceUrl": detail["sourceUrl"],
                "postDate": post_date,
            }
        )

    # 1. HTML Table row-based extraction (e.g. final exam proctor/room schedules)
    for table in re.findall(r"<table[\s\S]*?</table>", content_html, flags=re.IGNORECASE):
        for tr in re.findall(r"<tr[\s\S]*?</tr>", table, flags=re.IGNORECASE):
            cells = [
                _clean_html_text(c)
                for c in re.findall(r"<t[dh][^>]*>([\s\S]*?)</t[dh]>", tr, flags=re.IGNORECASE)
            ]
            row_text = " ".join(cells)
            if not row_text or _is_deadline_line(row_text) or _is_office_only_line(row_text):
                continue

            rooms = extract_rooms_from_text(row_text)
            if not rooms:
                continue
            ev_date = extract_date_from_text(row_text, ref_year, ref_month)
            time_range = extract_time_range_from_text(row_text)
            if ev_date and time_range:
                for rm in rooms:
                    add_event(ev_date, time_range[0], time_range[1], rm)

    if events:
        return events

    # 2. Labeled prose block extraction ("일시:", "장소:", "시간:")
    lines = _strip_html_to_lines(content_html)
    event_date: str | None = None
    event_time: tuple[int, int] | None = None
    event_rooms: list[dict[str, Any]] = []

    for line in lines:
        if _is_deadline_line(line):
            continue

        is_time_label = bool(re.search(r"(?:^|[■●•▶★\-※\s])(일시|날짜|일자|진행일시|행사일시|특강일시|시험일시|시간)\s*[:：]", line))
        is_place_label = bool(re.search(r"(?:^|[■●•▶★\-※\s])(장소|강의실|고사장|진행장소|행사장소|특강장소|교육장소)\s*[:：]", line))

        if is_time_label:
            d = extract_date_from_text(line, ref_year, ref_month)
            t = extract_time_range_from_text(line)
            if d and not event_date:
                event_date = d
            if t and not event_time:
                event_time = t

        if is_place_label and not _is_office_only_line(line):
            rms = extract_rooms_from_text(line)
            if rms:
                event_rooms.extend(rms)

    # Fallback: check title for date/time if place was explicitly labeled
    if event_rooms and (not event_date or not event_time):
        title = detail.get("title") or ""
        if not event_date:
            event_date = extract_date_from_text(title, ref_year, ref_month)
        if not event_time:
            event_time = extract_time_range_from_text(title)

    if event_date and event_time and event_rooms:
        for rm in event_rooms:
            add_event(event_date, event_time[0], event_time[1], rm)

    return events


# ---------------------------------------------------------------------------
# Building access closures ("고사건물 출입통제", "성호관 출입 제한" ...)
# ---------------------------------------------------------------------------

CLOSURE_TITLE_KEYWORDS = (
    "출입통제",
    "출입 통제",
    "출입제한",
    "출입 제한",
    "출입금지",
    "출입 금지",
)

# Full building name -> (buildingCode, buildingName), derived from parser.BUILDING_PREFIX_MAP
_PREFIX_TO_BUILDING = {prefix: (code, name) for prefix, (code, name, _short) in BUILDING_PREFIX_MAP}
CLOSURE_BUILDING_LOOKUP: dict[str, tuple[str, str]] = {
    full_name: _PREFIX_TO_BUILDING[prefix]
    for full_name, prefix in BUILDING_NAME_TO_PREFIX
    if prefix in _PREFIX_TO_BUILDING
}
# Buildings without lecture rooms that closure notices still name (kept so the list matches the notice)
CLOSURE_BUILDING_LOOKUP.update({"중앙도서관": ("library", "중앙도서관")})
_CLOSURE_NAMES_RE = "|".join(
    re.escape(n) for n in sorted(CLOSURE_BUILDING_LOOKUP, key=len, reverse=True)
)
# Lookbehind prevents "서관" matching inside "중앙도서관"
CLOSURE_BUILDING_PATTERN = re.compile(rf"(?<![가-힣])({_CLOSURE_NAMES_RE})")
CLOSURE_BUILDING_LABEL_PATTERN = re.compile(
    r"(?:고사\s*건물|진행\s*건물|대상\s*건물|통제\s*건물|해당\s*건물|통제\s*구역|대상)\s*[:：]"
)
CLOSURE_TIME_LABEL_PATTERN = re.compile(
    r"(?:기간|일시|진행\s*시간|통제\s*시간|통제\s*기간|시간)\s*[:：]"
)
_CLOSURE_TP = r"(오전|오후)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분)?)?"
_CLOSURE_TP_UNIT = r"(오전|오후)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})\s*분)?)"
# "06 ~ 23 시", "오전 8시 ~ 오후 5시", "06:00 ~ 18:00" (end hour must not be the month of a following date)
CLOSURE_HOUR_RANGE_PATTERN = re.compile(
    rf"(?<![\d.]){_CLOSURE_TP}\s*[~\-–]\s*{_CLOSURE_TP}(?!\d)(?!\s*[.월/]\s*\d)"
)
# Segment ending with an open range: "오전 8 시 ~" (continues to the next date)
CLOSURE_OPEN_START_PATTERN = re.compile(rf"(?<![\d.]){_CLOSURE_TP_UNIT}\s*[~\-–]\s*$")
# Segment starting with the closing time of an open range: "(일) 오후 5 시"
CLOSURE_CLOSE_END_PATTERN = re.compile(rf"^\s*\.?\s*(?:\([^)]*\))?\s*{_CLOSURE_TP_UNIT}")
CLOSURE_DATE_PATTERN = re.compile(
    r"(?:(20\d{2})\s*[.\-/년]\s*)?(?<![\d:])(\d{1,2})\s*[./월]\s*(\d{1,2})(?!\d)\s*일?\.?"
)


def _closure_buildings(text: str) -> list[dict[str, str]]:
    found: list[dict[str, str]] = []
    seen: set[str] = set()
    for m in CLOSURE_BUILDING_PATTERN.finditer(text):
        info = CLOSURE_BUILDING_LOOKUP.get(m.group(1))
        if info and info[0] not in seen:
            seen.add(info[0])
            found.append({"code": info[0], "name": info[1]})
    return found


def _closure_time_point(ampm: str | None, hour: str, minute: str | None, minute_ko: str | None) -> int:
    return _to_24h(int(hour), ampm) * 60 + int(minute or minute_ko or 0)


def _closure_dated_ranges(
    text: str, ref_year: int, ref_month: int, min_date: str = ""
) -> list[tuple[str, int, int]]:
    """Split text at each date and read an hour range after it.

    "12.05.(토) 06 ~ 23 시, 12.06(일) 06 시 ~ 19 시" -> [(12-05, 360, 1380), (12-06, 360, 1140)]
    "10월 31일(토) 오전 8시 ~ 11월 1일(일) 오후 5시" -> [(10-31, 480, 1440), (11-01, 0, 1020)]
    A date with no hour range is a whole-day closure. Dates before ``min_date`` (e.g. the post
    date) are dropped, which also filters out typo'd dates in notices.
    """
    matches: list[tuple[int, int, str]] = []
    for m in CLOSURE_DATE_PATTERN.finditer(text):
        y_s, mo_s, d_s = m.groups()
        mo, d = int(mo_s), int(d_s)
        if not (1 <= mo <= 12 and 1 <= d <= 31):
            continue
        tail = text[m.end() : m.end() + 1]
        if tail in (":", "원", "명", "%"):
            continue
        year = int(y_s) if y_s else _infer_year(mo, ref_year, ref_month)
        try:
            iso = date(year, mo, d).isoformat()
        except ValueError:
            continue
        matches.append((m.start(), m.end(), iso))

    results: list[tuple[str, int, int]] = []
    carried_open = False
    for idx, (_start, end, iso) in enumerate(matches):
        seg_end = matches[idx + 1][0] if idx + 1 < len(matches) else len(text)
        segment = text[end:seg_end]
        start_min, end_min = 0, 1440

        if carried_open:
            # Previous date opened a range ("오전 8시 ~"); this date closes it.
            carried_open = False
            close = CLOSURE_CLOSE_END_PATTERN.search(segment)
            if close:
                end_min = _closure_time_point(*close.groups()) or 1440
        else:
            hr = CLOSURE_HOUR_RANGE_PATTERN.search(segment)
            open_start = None if hr else CLOSURE_OPEN_START_PATTERN.search(segment)
            if hr:
                g = hr.groups()
                s_val = _closure_time_point(*g[0:4])
                e_val = _closure_time_point(*g[4:8])
                if 0 <= s_val < e_val <= 1440:
                    start_min, end_min = s_val, e_val
            elif open_start and idx + 1 < len(matches):
                start_min = _closure_time_point(*open_start.groups())
                carried_open = True

        if min_date and iso < min_date:
            continue
        if 0 <= start_min < end_min <= 1440:
            results.append((iso, start_min, end_min))
    return results


def normalize_closure_title(raw_title: str) -> str:
    t = re.sub(r"^\s*(?:\[[^\]]*\]\s*)+", "", raw_title.strip())
    t = re.sub(r"\s*\([^)]*\d[^)]*\)\s*$", "", t)
    t = re.sub(r"\s*및\s*\S+\s*안내\s*$", "", t)
    t = re.sub(r"\s*안내\s*$", "", t)
    return re.sub(r"\s+", " ", t).strip() or raw_title.strip()


def extract_building_closures_from_notice(detail: dict[str, Any]) -> list[dict[str, Any]]:
    """Extract whole-building access closures (one entry per date) from a parsed notice.

    Only notices whose title announces an access closure are considered. Buildings come from a
    labeled line ("고사건물: 다산관, 성호관 ...") or, failing that, from the title. Dates/hours come
    from a labeled line ("기간 : 12.05.(토) 06 ~ 23 시 ...") or, failing that, from the title.
    """
    raw_title = detail.get("title") or ""
    if not any(k in raw_title for k in CLOSURE_TITLE_KEYWORDS):
        return []

    post_date = detail.get("postDate") or ""
    ref_year = int(post_date[:4]) if len(post_date) >= 4 else datetime.now().year
    ref_month = int(post_date[5:7]) if len(post_date) >= 7 else datetime.now().month

    lines = _strip_html_to_lines(detail.get("contentHtml") or "")

    buildings: list[dict[str, str]] = []
    ranges: list[tuple[str, int, int]] = []
    for line in lines:
        if _is_deadline_line(line):
            continue
        if not buildings and CLOSURE_BUILDING_LABEL_PATTERN.search(line):
            buildings = _closure_buildings(line)
        if not ranges and CLOSURE_TIME_LABEL_PATTERN.search(line):
            ranges = _closure_dated_ranges(line, ref_year, ref_month, post_date)

    if not buildings:
        buildings = _closure_buildings(raw_title)
    if not ranges:
        ranges = _closure_dated_ranges(raw_title, ref_year, ref_month, post_date)
    if not buildings or not ranges:
        return []

    title = normalize_closure_title(raw_title)
    closures: list[dict[str, Any]] = []
    seen_dates: set[str] = set()
    for iso, start_min, end_min in ranges:
        if iso in seen_dates:
            continue
        seen_dates.add(iso)
        closures.append(
            {
                "id": f"closure-{detail['articleNo']}-{iso}",
                "articleNo": detail["articleNo"],
                "title": title,
                "noticeTitle": raw_title,
                "date": iso,
                "startMin": start_min,
                "endMin": end_min,
                "buildings": buildings,
                "sourceUrl": detail["sourceUrl"],
                "postDate": post_date,
            }
        )
    return closures


def extract_events_with_gemini(detail: dict[str, Any], api_key: str) -> list[dict[str, Any]]:
    """Optional Gemini 2.5 Flash multimodal extractor when GEMINI_API_KEY is provided."""
    if not api_key:
        return []

    lines = _strip_html_to_lines(detail.get("contentHtml") or "")
    body_text = "\n".join(lines)[:3000]
    prompt = (
        "다음은 아주대학교 공지사항이다. 실제 오프라인 강의실/강당을 점유하는 행사/특강/시험 일정만 JSON 배열로 추출하라. "
        "신청기간이나 교학팀 문의처 주소는 제외하라. 강의실 호실 번호가 없으면 빈 배열 []을 반환하라.\n"
        '스키마: [{"date":"YYYY-MM-DD","startTime":"HH:MM","endTime":"HH:MM","room":"예: 팔달관 409호"}]\n'
        f"작성일: {detail.get('postDate', '')}\n제목: {detail.get('title', '')}\n본문:\n{body_text}"
    )

    parts: list[dict[str, Any]] = [{"text": prompt}]
    # Attach first poster image if available and small enough
    for img_url in (detail.get("images") or [])[:1]:
        try:
            req = urllib.request.Request(img_url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw_bytes = resp.read()
                if len(raw_bytes) <= 2_500_000:
                    mime = "image/png" if img_url.lower().endswith(".png") else "image/jpeg"
                    parts.append(
                        {
                            "inline_data": {
                                "mime_type": mime,
                                "data": base64.b64encode(raw_bytes).decode("ascii"),
                            }
                        }
                    )
        except Exception:
            pass

    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {"responseMimeType": "application/json"},
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            res = json.loads(resp.read().decode("utf-8"))
        text_out = res["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text_out)
        if not isinstance(parsed, list):
            return []
    except Exception:
        return []

    results: list[dict[str, Any]] = []
    for item in parsed:
        if not isinstance(item, dict):
            continue
        ev_date = str(item.get("date") or "").strip()
        start_str = str(item.get("startTime") or "").strip()
        end_str = str(item.get("endTime") or "").strip()
        room_str = str(item.get("room") or "").strip()
        if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", ev_date):
            continue
        tr = extract_time_range_from_text(f"{start_str}~{end_str}")
        rms = extract_rooms_from_text(room_str)
        if tr and rms:
            rm = rms[0]
            results.append(
                {
                    "id": f"notice-{detail['articleNo']}-{rm['id']}-{ev_date}-{tr[0]}",
                    "sourceType": "NOTICE",
                    "articleNo": detail["articleNo"],
                    "title": detail["title"],
                    "category": detail.get("category") or "공지",
                    "department": detail.get("writer") or "",
                    "date": ev_date,
                    "startMin": tr[0],
                    "endMin": tr[1],
                    "room": rm,
                    "sourceUrl": detail["sourceUrl"],
                    "postDate": detail.get("postDate") or "",
                }
            )
    return results


def parse_academic_calendar_exam_periods(
    schedule_html: str,
    base_year: int | None = None,
) -> list[dict[str, Any]]:
    """Parse official midterm/final exam periods from Ajou /kr/bachelor/schedule.do HTML."""
    year = base_year
    if year is None:
        m_yr = re.search(r'<div[^>]*class="b-cal-day-box"[^>]*>[\s\S]*?<span>(20\d{2})</span>', schedule_html)
        year = int(m_yr.group(1)) if m_yr else datetime.now().year

    # Month headers are "3월" … "12월", but January/February of the next calendar year are
    # written with a year prefix such as "2027. 1월"; both forms must start a month block.
    month_blocks = re.findall(
        r"<p>\s*(?:(20\d{2})\.\s*)?(\d{1,2})월\s*</p>([\s\S]*?)"
        r"(?=<p>\s*(?:20\d{2}\.\s*)?\d{1,2}월\s*</p>|</div>\s*</div>\s*</div>)",
        schedule_html,
    )

    periods: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    source_url = f"https://www.ajou.ac.kr/kr/bachelor/schedule.do?mode=userList&year={year}"

    for block_year_str, month_str, body in month_blocks:
        month_num = int(month_str)
        if block_year_str:
            block_year = int(block_year_str)
        else:
            block_year = year + 1 if month_num <= 2 else year

        wraps = re.findall(
            r'<p[^>]*class="b-cal-date"[^>]*>([\s\S]*?)</p>\s*<ul[^>]*>([\s\S]*?)</ul>',
            body,
            flags=re.IGNORECASE,
        )
        for raw_date_html, raw_ul_html in wraps:
            date_text = _clean_html_text(raw_date_html)
            li_items = [
                _clean_html_text(li)
                for li in re.findall(r"<li[^>]*>([\s\S]*?)</li>", raw_ul_html, flags=re.IGNORECASE)
            ]
            exam_titles = [
                re.sub(r"^\[학부\]\s*", "", li).strip()
                for li in li_items
                if any(k in li for k in CALENDAR_EXAM_KEYWORDS)
            ]
            if not exam_titles:
                continue

            # Parse date range like "21(화) ~ 27(월)", "28(화) ~ 5.4(월)", or single "15(화)"
            parts = [p.strip() for p in date_text.split("~")]
            m_start = re.search(r"(?:(\d{1,2})\.)?(\d{1,2})", parts[0])
            if not m_start:
                continue
            s_month = int(m_start.group(1)) if m_start.group(1) else month_num
            s_day = int(m_start.group(2))
            s_year = block_year + 1 if (month_num == 12 and s_month <= 2) else block_year

            if len(parts) >= 2:
                # Two-digit year prefix ("27.1.3") only when followed by month.day, so that
                # cross-month ends like "11.2(월)" are not misread as year 2011.
                m_end = re.search(
                    r"(?:(\d{2})\.(?=\d{1,2}\.\d))?(?:(\d{1,2})\.)?(\d{1,2})",
                    parts[1],
                )
                if m_end:
                    e_year_short, e_month_s, e_day_s = m_end.groups()
                    e_month = int(e_month_s) if e_month_s else s_month
                    e_day = int(e_day_s)
                    if e_year_short:
                        e_year = 2000 + int(e_year_short)
                    else:
                        e_year = s_year + 1 if e_month < s_month else s_year
                else:
                    e_year, e_month, e_day = s_year, s_month, s_day
            else:
                e_year, e_month, e_day = s_year, s_month, s_day

            try:
                start_iso = date(s_year, s_month, s_day).isoformat()
                end_iso = date(e_year, e_month, e_day).isoformat()
            except ValueError:
                continue
            if end_iso < start_iso:
                continue

            for title in exam_titles:
                pid = f"exam-{start_iso}-{end_iso}"
                if pid in seen_ids:
                    continue
                seen_ids.add(pid)
                periods.append(
                    {
                        "id": pid,
                        "title": title,
                        "startDate": start_iso,
                        "endDate": end_iso,
                        "sourceUrl": source_url,
                    }
                )

    periods.sort(key=lambda p: p["startDate"])
    return periods

