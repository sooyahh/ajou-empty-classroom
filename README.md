# 아주 빈강의실

> 아주대학교의 빈 강의실을 실시간으로 찾아 주는 웹 서비스입니다. 학교 시간표와 공지를 자동으로 수집하고, 학생 제보로 실제 상황을 보완합니다.

[![CI](https://github.com/sooyahh/ajou-empty-classroom/actions/workflows/ci.yml/badge.svg)](https://github.com/sooyahh/ajou-empty-classroom/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Python](https://img.shields.io/badge/Python-stdlib%20only-3776AB?logo=python&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-RLS-3FCF8E?logo=supabase&logoColor=white)

**🔗 서비스 바로가기**: https://ajou-empty-classroom.vercel.app

## 🖥️ 미리보기

![사이트 이용 화면 — 건물 선택, 층·시간 필터, 강의실 검색](docs/images/demo.gif)

> 지도에서 건물을 누르고 → 층과 "2시간 이상" 필터로 좁혀 보고 → 강의실 이름(`팔409`)으로 바로 검색하는 흐름입니다.

![메인 화면 — 캠퍼스 지도와 건물별 빈 강의실 수](docs/images/main.jpg)

> 메인 화면: 3D 캠퍼스 지도 위에 건물별 빈 강의실 수가 표시됩니다.

![건물 상세 화면 — 팔달관 층별 탭과 강의실별 오늘 빈 시간](docs/images/building-detail.jpg)

> 건물을 누르면 층별 탭과 강의실별 오늘 빈 시간(막대)을 확인할 수 있습니다. 예시는 팔달관입니다.

## 왜 만들었나

공강 시간에 공부할 곳을 찾으려면 건물을 돌며 강의실 문을 하나씩 열어 봐야 했습니다. 학교는 강의 시간표를 공개하지만, 그건 **강의별** 정보라서 "지금 이 강의실이 비었나?"를 알려면 수천 개 강의를 강의실 기준으로 다시 묶어야 합니다. 시간표에 없는 시험·행사·동아리 사용도 반영되지 않습니다.

이 서비스는 이 문제를 세 겹으로 풉니다.

1. **정규 시간표**를 강의실 × 시간 단위로 다시 정리합니다.
2. **학교 공지와 학사일정**에서 비정기 행사와 시험기간을 찾아 반영합니다.
3. 그래도 놓친 현장 상황은 **학생 제보**("사용 중", "잠겨 있음")로 보완합니다.

## 주요 기능

- **지금 비어 있는 강의실**: 강의실마다 비었는지, 다음 수업은 언제 시작하는지, 앞 수업은 언제 끝나는지 보여 줍니다.
- **3D 캠퍼스 지도**: 건물을 누르면 그 건물의 강의실만 볼 수 있습니다.
- **비정기 일정 반영**: 공지에서 찾은 행사와 시험기간을 강의실 상태에 반영하고, 시험기간에는 배너로 알려 줍니다.
- **커뮤니티 제보·일정**: 로그인 없이 제보하고 동아리·보강·대관 일정을 등록합니다. 본인이 올린 것만 지울 수 있습니다.
- **즐겨찾기·검색·필터**: `팔409`처럼 학생들이 실제로 쓰는 약칭으로도 검색됩니다.
- **내 시간표 & 공강 추천**: 내 수업을 등록하면 공강 시간과 앞뒤 수업 위치를 고려해 가까운 빈 강의실을 추천합니다.
- **에브리타임 캡처로 시간표 등록**: 시간표 스크린샷을 올리면 Gemini가 수업 블록을 읽고, 학교 시간표의 실제 강의와 자동 매칭한 뒤 검수 화면에서 확인해 등록합니다.
- **공간 이용 정책 안내**: 의대 전용·출입 제한 건물, 연습실·설계실처럼 이용 조건이 있는 공간, 야간 개방 여부를 배지와 안내로 보여 줍니다.

현재 데이터: 2026학년도 2학기 기준 **19개 건물, 283개 강의실, 2,986개 수업 세션**을 다루며, 시간이 있는 강의 중 파싱에 실패한 강의는 0건입니다.

## 아키텍처

```mermaid
flowchart LR
  subgraph Actions["GitHub Actions (자동 수집)"]
    T["collect_ajou_timetable.py<br/>매주 월요일"] --> P["parser.py<br/>강의실·시간 정규화"]
    N["collect_ajou_notices.py<br/>매일 08:00"] --> NP["notice_parser.py<br/>행사·시험기간 추출"]
  end
  P --> J1[("ajou-timetable.json")]
  NP --> J2[("ajou-events.json")]
  J1 & J2 -->|커밋 → 자동 재배포| V["Vercel<br/>React 19 SPA"]
  V <-->|제보·일정| S{"저장소 선택"}
  V -->|시간표 캡처| G["/api/parse-timetable-image<br/>Vercel 함수 → Gemini"]
  S --> S1["① Supabase (RLS)"]
  S --> S2["② 개발 서버 로컬 API"]
  S --> S3["③ localStorage"]
```

- **서버 없이 동작**합니다. 시간표 계산은 전부 브라우저에서 하고, 데이터는 정적 JSON으로 배포합니다. 데이터 갱신은 GitHub Actions가 수집 → 검증 → 커밋을 맡고, 커밋이 올라가면 Vercel이 재배포합니다.
- 서버가 필요한 건 커뮤니티 기능과 시간표 캡처 인식뿐입니다. 커뮤니티는 Supabase를, 캡처 인식은 API 키를 숨기기 위해 Vercel 서버리스 함수 하나(`api/parse-timetable-image.ts`)를 씁니다.

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 프론트엔드 | React 19, TypeScript (strict), Tailwind CSS v4, Vite 6, Lucide Icons |
| 데이터 수집 | Python 3 표준 라이브러리만 사용 (`urllib`, `http.cookiejar`, `re`), Gemini API (선택) |
| 백엔드 | Supabase (Postgres, Row Level Security, RPC 함수), Vercel Functions (시간표 캡처 인식) |
| 테스트·품질 | Vitest, Python `unittest`, ESLint, Prettier |
| 인프라 | Vercel, GitHub Actions (CI, 데이터 동기화 2종, 일일 상태 점검) |

## 기술적으로 고민한 부분

### 1. 강의실 표기 정규화
학사 시스템의 강의실 표기는 제각각입니다. `팔409`(팔달관), `다B106`(다산관 지하), `산811`처럼 건물 약칭이 붙기도 하고, 홍재관은 `102`처럼 **숫자만** 적혀 있습니다. `미정`, `온라인`, `이러닝` 같은 값도 섞여 있습니다. [`parse_room_info`](scripts/parser.py)는 약칭-건물 코드 표, 지하층 `B` 처리, 숫자만 있는 경우의 홍재관 규칙, 강의실이 아닌 값 걸러내기를 한곳에서 처리합니다. 같은 건물 코드를 지도 데이터([`campusMapNodes.ts`](src/data/campusMapNodes.ts))에서도 써서 검색, 지도, 목록이 항상 같은 강의실을 가리킵니다.

### 2. 시간을 "자정 기준 분" 정수 하나로 통일
`09:00`, `9:00~10:15`, 교시 표기처럼 형태가 다른 시각을 모두 `540`, `615` 같은 정수로 바꿔 계산합니다. 그래서 겹침 판정과 "다음 수업까지 남은 시간"이 단순한 정수 비교가 되고, 시간대 문제도 생기지 않습니다([`availability.ts`](src/lib/availability.ts)).

### 3. 환경에 따라 저장소를 고르는 3단계 폴백
커뮤니티 기능은 **Supabase → 개발 서버 로컬 API → localStorage** 순으로 쓸 수 있는 저장소를 고릅니다([`communityStore.ts`](src/lib/communityStore.ts)). 그래서 키 없이 저장소를 받아도 바로 실행되고, 백엔드가 장애일 때도 화면이 깨지지 않습니다. 세 구현이 어긋나지 않도록 같은 규칙(토큰 길이, 서버가 정하는 필드)을 [`vite.config.ts`](vite.config.ts) 미들웨어와 [`schema.sql`](supabase/schema.sql)에 똑같이 적용했습니다.

### 4. 로그인 없는 서비스의 권한 설계
로그인이 없으면 "내 글만 삭제"를 어떻게 보장할지가 문제입니다. 브라우저마다 무작위 소유자 토큰을 만들고, Supabase에서는 다음처럼 막았습니다([`schema.sql`](supabase/schema.sql)).

- 원본 테이블은 익명 사용자가 읽을 수 없습니다. 공개 조회용 뷰는 토큰 대신 **SHA-256 해시**만 보여 주고, 클라이언트는 자기 토큰을 같은 방식으로 해시해 "내 글"을 알아봅니다.
- 쓰기는 정해진 컬럼만 `INSERT`할 수 있습니다. 추천 수와 작성 시각은 서버가 정합니다.
- 수정·삭제 권한은 없애고, 삭제와 추천은 `security definer` RPC 함수로만 허용합니다. 삭제는 토큰이 맞을 때만 됩니다.

### 5. 비정형 공지에서 일정 뽑기
학교 공지는 형식이 자유로워 "○월 ○일 ○○관 ○○호" 같은 정보를 규칙 기반으로 먼저 뽑고, 포스터형처럼 규칙으로 안 되는 공지만 선택적으로 Gemini에 맡깁니다. API 키가 없어도 규칙 기반만으로 동작합니다.

### 6. 데이터 수집을 안전하게 자동화
학교 사이트가 점검 중이면 빈 데이터를 받아 서비스가 "모든 강의실이 비었음"으로 보일 수 있습니다. 그래서 자동 수집 워크플로는 **파서 테스트 → 수집 → 무결성 검사**(강의실 수가 0이 되거나 30% 넘게 줄면 실패)를 통과해야만 커밋합니다. 여기에 더해 매일 [`health_check.py`](scripts/health_check.py)가 사이트 응답, 데이터 신선도, 공지 페이지 구조 변경, Supabase 응답을 점검해 수집이 조용히 멈추는 상황을 잡아냅니다.

### 7. 시간표 캡처 인식은 "AI가 읽고, 코드가 맞춘다"
Gemini에게는 캡처에서 요일·시각·과목명·강의실 글자만 읽게 하고(구조화 JSON 스키마 강제), 실제 강의와의 매칭은 [`timetableImageImport.ts`](src/lib/timetableImageImport.ts)가 학교 시간표 데이터와 비교해 결정합니다. 그래서 모델이 글자를 조금 틀려도 실제 존재하는 강의로만 등록되고, 애매한 항목은 사용자가 검수 화면에서 고릅니다. 서버 함수에는 이미지 크기·형식 제한과 IP별 요청 횟수 제한, 기본 모델 실패 시 대체 모델 폴백을 넣었습니다.

## 품질 관리

- **테스트**: Vitest(빈 강의실 계산, 커뮤니티 저장소, 지도 좌표, 내 시간표, 공간 정책, 캡처 매칭)와 Python 테스트(시간표·공지 파서, 상태 점검)
- **지도 좌표 회귀 테스트**: 지도 위 건물 위치를 공식 캠퍼스맵 좌표와 비교해, 좌표를 고치다 다른 건물이 어긋나는 일을 막습니다.
- **`npm run check` 한 번으로** 타입체크, 린트, 두 언어의 테스트, 프로덕션 빌드를 모두 돌리고, CI에서도 같은 명령을 씁니다.

## 다른 학교에 적용하기

아주대 전용으로 만들어졌지만 구조는 학교와 무관합니다. 다른 대학에 맞추려면 아래 부분을 바꾸면 됩니다.

| 바꿀 것 | 위치 |
|---|---|
| 시간표 수집 (학사 시스템 주소·응답 형식) | [`scripts/collect_ajou_timetable.py`](scripts/collect_ajou_timetable.py) |
| 강의실 표기 → 건물·강의실 변환 규칙 | [`scripts/parser.py`](scripts/parser.py) |
| 공지·시험기간 수집 | [`scripts/collect_ajou_notices.py`](scripts/collect_ajou_notices.py), [`scripts/notice_parser.py`](scripts/notice_parser.py) |
| 건물 목록과 지도 좌표, 지도 이미지 | [`src/data/campusMapNodes.ts`](src/data/campusMapNodes.ts), `public/campus-map-official-3d.webp` |
| 건물·공간 이용 정책 | [`src/data/roomPolicies.ts`](src/data/roomPolicies.ts) |

시각 계산, 빈 강의실 판정, 커뮤니티 기능은 학교와 상관없이 그대로 쓸 수 있습니다. 적용해 보셨다면 이슈로 알려 주세요.

## 개발하기

- **개발 가이드** (실행 방법, 명령어, 프로젝트 구조, 데이터 파이프라인, 배포, CI, AI 코딩 도구 설정): [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)
- **프로젝트 규칙**: [`AGENTS.md`](AGENTS.md)

### 빠르게 실행하기

필요한 것: **Node.js 22 이상**

```bash
npm install
npm run dev
```

브라우저에서 `http://localhost:5173`을 열면 됩니다. 시간표 데이터는 저장소에 포함되어 있어 따로 수집하지 않아도 바로 동작하고, Supabase 없이도 커뮤니티 기능이 로컬에서 동작합니다.

## 데이터 출처

- 정규 시간표: 아주대학교 학사 시스템 공개 시간표
- 공지·시험기간: 아주대학교 홈페이지 공지사항, 학사일정
- 건물 위치 기준: [아주대학교 캠퍼스맵](https://www.ajou.ac.kr/kr/intro/way01.do)

이 프로젝트는 아주대학교의 공식 서비스가 아닙니다. 실제 강의실 사용 여부는 현장 상황과 다를 수 있습니다.

## 라이선스

소스 코드는 [MIT License](LICENSE)로 배포됩니다. 시간표·공지 데이터와 캠퍼스 지도 이미지(`public/campus-map-official-3d.webp`)의 권리는 아주대학교에 있으며 MIT 라이선스 적용 대상이 아닙니다.
