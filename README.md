# 아주 빈강의실

> 아주대학교의 빈 강의실을 실시간으로 찾아 주는 웹 서비스입니다. 학교 시간표와 공지를 자동으로 수집하고, 학생 제보로 실제 상황을 보완합니다.

[![CI](https://github.com/sooyahh/ajou-empty-classroom/actions/workflows/ci.yml/badge.svg)](https://github.com/sooyahh/ajou-empty-classroom/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Python](https://img.shields.io/badge/Python-stdlib%20only-3776AB?logo=python&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-RLS-3FCF8E?logo=supabase&logoColor=white)

**🔗 서비스 바로가기**: https://ajou-empty-classroom.vercel.app

<!-- 스크린샷: docs/screenshot.png 를 추가한 뒤 아래 줄의 주석을 풀어 주세요.
![서비스 화면](docs/screenshot.png)
-->

## 🖥️ 미리보기

![메인 화면 — 캠퍼스 지도와 건물별 빈 강의실 수](docs/images/main.jpg)

> 메인 화면: 3D 캠퍼스 지도 위에 건물별 빈 강의실 수가 표시됩니다.

![건물 상세 화면 — 팔달관 층별 탭과 강의실별 오늘 빈 시간](docs/images/building-detail.jpg)

> 건물을 누르면 층별 탭과 강의실별 오늘 빈 시간(막대)을 확인할 수 있습니다. 예시는 팔달관입니다.

👉 직접 써 보기: https://ajou-empty-classroom.vercel.app/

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

---

# 개발 가이드

## 빠르게 시작하기

필요한 것: **Node.js 22 이상**, **Python 3.11 이상**(데이터 수집과 파서 테스트용, 외부 패키지 없음)

```powershell
npm install
```

```powershell
npm run dev
```

브라우저에서 `http://localhost:5173`을 열면 됩니다. 시간표 데이터(`public/data/*.json`)는 저장소에 포함되어 있어서 따로 수집하지 않아도 바로 동작합니다.

Supabase를 설정하지 않으면 커뮤니티 제보는 개발 서버의 로컬 API(`data/community-local.json`)에 저장됩니다. 자세한 내용은 [커뮤니티 데이터 저장 방식](#커뮤니티-데이터-저장-방식)을 보세요.

## 자주 쓰는 명령

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 실행 (로컬 커뮤니티 API 포함) |
| `npm run check` | **커밋 전 통합 검증**: 타입체크 → ESLint → Vitest → Python 파서 테스트 → 프로덕션 빌드 |
| `npm run test` | Vitest 감시 모드 |
| `npm run test:run` | Vitest 한 번 실행 |
| `npm run test:py` | Python 파서 테스트 (`scripts/test_*.py`) |
| `npm run lint` | ESLint |
| `npm run format` / `npm run format:check` | Prettier 포맷 적용 / 검사 |
| `npm run build` / `npm run preview` | 프로덕션 빌드 / 빌드 결과 미리보기 |
| `npm run collect` | 정규 시간표 수집 |
| `npm run collect:notices` | 공지·시험기간 수집 |

## 프로젝트 구조

```
├─ src/
│  ├─ App.tsx                 화면 전체 구성과 상태
│  ├─ components/             지도(CampusMapStage), 강의실 목록·상세, 필터, 검색, 제보·일정 등록 모달 등
│  ├─ data/campusMapNodes.ts  지도 위 건물·랜드마크 좌표 (+ 공식 캠퍼스맵 기준 회귀 테스트)
│  ├─ lib/availability.ts     빈 강의실 계산 (시각은 자정 기준 분 단위 정수)
│  ├─ data/roomPolicies.ts    건물·공간별 이용 제한·주의·야간 안내 정책
│  ├─ lib/communityStore.ts   커뮤니티 제보·일정 저장소 (Supabase / 로컬 API / localStorage)
│  ├─ lib/myTimetable.ts      내 시간표 저장과 공강 계산
│  ├─ lib/roomPolicy.ts       공간 이용 정책 평가
│  ├─ lib/timetableImageImport.ts  캡처 인식 결과 ↔ 학교 강의 매칭
│  └─ types/timetable.ts      데이터 타입 계약
├─ api/parse-timetable-image.ts  Vercel 서버리스 함수: 시간표 캡처 → Gemini → 수업 블록 JSON
├─ scripts/                   Python 수집기·파서·상태 점검과 테스트 (표준 라이브러리만 사용)
├─ public/
│  ├─ data/ajou-timetable.json  정규 시간표 산출물
│  ├─ data/ajou-events.json     공지·시험기간 산출물
│  └─ campus-map-official-3d.webp  3D 캠퍼스 지도 이미지
├─ supabase/schema.sql        운영용 테이블, 권한(RLS), RPC 함수
├─ vite.config.ts             Vite 설정 + 개발용 로컬 커뮤니티 API
└─ .github/workflows/         CI, 시간표·공지 자동 동기화, 일일 상태 점검
```

## 데이터 파이프라인

### 정규 시간표

`scripts/collect_ajou_timetable.py`가 아주대 학사 시스템(`mhaksa.ajou.ac.kr`)의 공개 시간표를 가져오고, `scripts/parser.py`가 강의실·시간 단위로 정리해 `public/data/ajou-timetable.json`을 만듭니다.

```powershell
npm run collect
```

```powershell
python scripts/collect_ajou_timetable.py --year 2026 --semester 2
```

- `--semester`: `1`, `summer`, `2`, `winter`
- `--from-raw <파일>`: 네트워크 요청 없이 저장해 둔 원본 JSON(`data/raw/`)을 다시 파싱

### 공지·시험기간

`scripts/collect_ajou_notices.py`가 학교 공지 게시판과 학사일정에서 강의실 사용 행사와 시험기간을 찾아 `public/data/ajou-events.json`을 만듭니다. GitHub Actions(`sync-notices.yml`)가 **매일 오전 8시(KST)** 자동으로 실행하고, 바뀐 내용이 있으면 커밋합니다.

```powershell
python scripts/collect_ajou_notices.py --lookback-days 45 --pages 3
```

- `--use-gemini`: 포스터형·비정형 공지를 Gemini로 해석합니다. `GEMINI_API_KEY`가 필요합니다.

### 데이터 갱신 후 확인

```powershell
npm run test:py
```

```powershell
python .agents/skills/update-ajou-data/scripts/verify_datasets.py
```

강의실 수가 0이 되거나 30% 넘게 줄었다면 학교 사이트 점검 중이거나 페이지 구조가 바뀐 것일 수 있습니다. 커밋하지 말고 원인부터 확인하세요.

## 커뮤니티 데이터 저장 방식

현장 제보(`LiveReport`)와 커뮤니티 일정(`CommunitySchedule`)은 환경에 따라 아래 순서로 저장소를 고릅니다.

| 순서 | 모드 | 조건 | 저장 위치 |
|---|---|---|---|
| 1 | Supabase | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` 설정됨 | Supabase 테이블 (운영) |
| 2 | 로컬 API | `npm run dev` 실행 중 | `data/community-local.json` (git에 올라가지 않음) |
| 3 | localStorage | 위 둘 다 없음 (예: 정적 배포) | 각 사용자 브라우저 |

로그인은 없습니다. 브라우저마다 만든 소유자 토큰으로 "내가 올린 것"을 구분하며, 이 토큰 원문은 다른 사용자에게 노출되지 않습니다.

### Supabase 연결하기

1. Supabase 대시보드의 **SQL Editor**에서 [`supabase/schema.sql`](supabase/schema.sql)을 실행합니다. 여러 번 실행해도 안전합니다.
2. `.env.example`을 복사해 `.env.local`을 만들고 값을 채웁니다.

```powershell
Copy-Item .env.example .env.local
```

| 변수 | 필수 | 설명 |
|---|---|---|
| `VITE_SUPABASE_URL` | 선택 | Supabase 프로젝트 URL |
| `VITE_SUPABASE_ANON_KEY` | 선택 | Supabase anon 키 (브라우저에 공개되는 키) |
| `GEMINI_API_KEY` | 선택 | 공지 수집의 `--use-gemini`, 시간표 캡처 인식(`/api/parse-timetable-image`)에 필요 |

`.env`, `.env.local`은 절대 커밋하지 마세요. 새 환경 변수를 추가하면 `.env.example`에도 설명과 함께 적어 주세요.

## 개발 규칙

자세한 내용은 [`AGENTS.md`](AGENTS.md)에 있습니다. 특히 아래는 꼭 지켜 주세요.

- **시각 표현**: 모든 시각은 자정 기준 분 단위 정수입니다 (`09:00` = `540`, `10:15` = `615`).
- **데이터 계약**: `scripts/parser.py`나 `scripts/notice_parser.py`의 출력 형식을 바꾸면 `src/types/timetable.ts`와 해당 Python 테스트를 함께 고칩니다.
- **커뮤니티 기능 3곳 동기화**: 제보·일정의 구조나 API를 바꾸면 `src/lib/communityStore.ts`, `vite.config.ts`, `supabase/schema.sql`을 함께 고칩니다.
- **강의실 약칭과 건물 코드**: `팔409`, `다B106` 같은 약칭과 건물 코드는 `scripts/parser.py`와 `src/data/campusMapNodes.ts`가 서로 맞아야 합니다.
- **지도 좌표**: `campusMapNodes.ts`를 고치면 `src/data/campusMapNodes.test.ts`가 공식 캠퍼스맵 위치와 비교합니다. 알려진 불일치를 고쳤다면 테스트 파일의 `KNOWN_ISSUES`에서 해당 항목을 지워 주세요.
- **사용자에게 보이는 문구**는 자연스러운 한국어로 씁니다.
- **커밋 메시지**는 Conventional Commits 형식(`feat:`, `fix:`, `chore:` …)을 따르고, 커밋 전에 `npm run check`를 통과시킵니다.

## 배포 (Vercel)

정적 사이트라 Vercel에 그대로 올릴 수 있습니다. 설정은 [`vercel.json`](vercel.json)에 들어 있습니다.

1. [vercel.com](https://vercel.com)에서 GitHub 저장소를 Import 합니다. 프레임워크(Vite)와 빌드 명령은 자동으로 잡힙니다.
2. **Settings → Environment Variables**에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`를 넣습니다. 넣지 않으면 커뮤니티 제보는 각 사용자 브라우저(localStorage)에만 저장됩니다. 시간표 캡처 인식을 쓰려면 `GEMINI_API_KEY`도 넣습니다(서버 함수에서만 쓰이며 브라우저에 노출되지 않습니다).
3. 이후 `main`에 push될 때마다 자동으로 재배포됩니다.

`public/data/*.json`은 캐시하지 않도록 설정해 두어, 데이터가 갱신되면 바로 반영됩니다.

### 데이터 자동 갱신 (GitHub Actions)

| 워크플로 | 주기 | 하는 일 |
|---|---|---|
| `sync-notices.yml` | 매일 08:00 KST | 공지·시험기간 수집 → `ajou-events.json` 커밋 |
| `sync-timetable.yml` | 매주 월 07:00 KST | 정규 시간표 수집 → `ajou-timetable.json` 커밋 |
| `daily-health.yml` | 매일 08:30 KST | 사이트·데이터 신선도·공지 구조·Supabase 점검, 실패 시 이슈 생성 |

두 워크플로 모두 파서 테스트와 데이터셋 무결성 검사를 통과해야 커밋하며, 커밋이 push되면 Vercel이 자동으로 재배포합니다. 새 학기가 시작되면 Actions 탭에서 `Sync Ajou Timetable`을 수동 실행(`year`, `semester` 입력)하면 됩니다.

- 저장소 **Settings → Actions → General → Workflow permissions**를 *Read and write*로 설정해야 봇이 커밋할 수 있습니다.
- 공지 수집에 Gemini를 쓰려면 저장소 Secrets에 `GEMINI_API_KEY`를 추가합니다(선택).

## CI

`main`에 push하거나 PR을 열면 GitHub Actions(`ci.yml`)가 `npm ci` → `npm run check` → 데이터셋 무결성 검사를 실행합니다.

## AI 코딩 도구 설정

- `AGENTS.md`: 프로젝트 규칙과 자동 커밋 정책
- `.agents/`: Antigravity용 안전 훅과 데이터 갱신 스킬
- `.claude/`: Claude Code용 안전 훅
- `.codex/`, `.grok/`, `.cursor/`: Codex / Grok Build / Cursor용 안전 훅
- 공통 가드: `tools/pre_tool_guard.py` (엔트리 `tools/run_pre_tool_guard.py`). `.env` 수정이나 `git reset --hard`, `git push --force`, `git clean -f` 실행 전에 확인을 요청합니다. 훅 실행 폴더가 프로젝트 루트가 아니어도 가드를 찾도록 되어 있습니다.

## 데이터 출처

- 정규 시간표: 아주대학교 학사 시스템 공개 시간표
- 공지·시험기간: 아주대학교 홈페이지 공지사항, 학사일정
- 건물 위치 기준: [아주대학교 캠퍼스맵](https://www.ajou.ac.kr/kr/intro/way01.do)

이 프로젝트는 아주대학교의 공식 서비스가 아닙니다. 실제 강의실 사용 여부는 현장 상황과 다를 수 있습니다.

## 라이선스

소스 코드는 [MIT License](LICENSE)로 배포됩니다. 시간표·공지 데이터와 캠퍼스 지도 이미지(`public/campus-map-official-3d.webp`)의 권리는 아주대학교에 있으며 MIT 라이선스 적용 대상이 아닙니다.
