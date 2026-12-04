# 개발 가이드

> 서비스 소개는 [README](../README.md)를 보세요.

## 빠르게 시작하기

필요한 것: **Node.js 22 이상**, **Python 3.11 이상**(데이터 수집과 파서 테스트용, 외부 패키지 없음)

```powershell
npm install
```

```powershell
npm run dev
```

브라우저에서 `http://localhost:5173`을 열면 됩니다. 시간표 데이터(`public/data/*.json`)는 저장소에 포함되어 있어서 따로 수집하지 않아도 바로 동작합니다.

Supabase를 설정하지 않으면 커뮤니티 제보·일정은 개발 서버의 로컬 API(`data/community-local.json`)에 저장되고, 아주대 메일 인증도 실제 메일 없이 로컬 모의 인증으로 동작합니다. 자세한 내용은 [커뮤니티 데이터 저장 방식](#커뮤니티-데이터-저장-방식)을 보세요.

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
| `npm run risk` | 현재 브랜치가 `main` 대비 위험한 곳(DB 구조, 수집 파서, 공개 데이터, 배포 설정 등)을 건드렸는지 🔴/🟡/🟢 표로 출력 |

## 프로젝트 구조

```
├─ src/
│  ├─ App.tsx                 화면 전체 배치 (상태·계산은 hooks/와 lib/로 분리)
│  ├─ components/             화면 조각: 지도(CampusMapStage), 시간 바(HeaderTimeBar), 필터 칩, 강의실 목록·행·타임라인,
│  │                          강의실 상세(RoomDetailModal + RoomDetailCards), 내 시간표, 공지·제보 서랍, 일정 등록, 아주대 인증 상자 등
│  ├─ hooks/                  화면 상태 묶음: 데이터 불러오기, 조회 시각, 건물·층 선택, 목록 정렬, 즐겨찾기,
│  │                          내 시간표, 공강 추천, 커뮤니티 동작, 모바일 시트, Esc 닫기 등
│  ├─ data/
│  │  ├─ campusMapNodes.ts    지도 위 건물·랜드마크 좌표 (+ 공식 캠퍼스맵 기준 회귀 테스트)
│  │  ├─ roomPolicies.ts      건물·공간별 이용 제한·주의·야간 안내 정책
│  │  └─ roomReservationGuides.ts  건물·강의실별 대관 담당 부서와 신청 안내
│  ├─ lib/
│  │  ├─ availability.ts      빈 강의실 계산 (시각은 자정 기준 분 단위 정수, 시험기간·출입 통제·학생 일정 반영)
│  │  ├─ communityStore.ts    커뮤니티 제보·일정 저장소 (Supabase / 로컬 API / localStorage)
│  │  ├─ ajouAuth.ts          @ajou.ac.kr 메일 OTP 인증 (Supabase Auth, 미설정 시 로컬 모의 인증)
│  │  ├─ roomFilters.ts / roomListSort.ts  필터와 목록 정렬 (실습실 후순위 등)
│  │  ├─ roomPolicy.ts / roomReservation.ts  공간 이용 정책 평가, 대관 안내 고르기
│  │  ├─ myTimetable.ts / timetableGrid.ts  내 시간표 저장·공강 계산, 시간표 격자 배치
│  │  ├─ timetableImageImport.ts  캡처 인식 결과 ↔ 학교 강의 매칭
│  │  └─ mapGesture.ts / mobileSheet.ts  지도 확대·이동 제스처, 모바일 바텀시트 높이 계산
│  └─ types/timetable.ts      데이터 타입 계약
├─ api/                       Vercel 서버리스 함수 (Gemini API 키를 브라우저에 숨김)
│  ├─ parse-timetable-image.ts   시간표 캡처 → Gemini → 수업 블록 JSON
│  └─ verify-schedule-proof.ts   일정 증빙 캡처 → Gemini 검수 → 15분짜리 HMAC 서명 토큰
├─ supabase/
│  ├─ schema.sql              운영용 테이블, 권한(RLS), RPC 함수, 증빙 서명 검증
│  └─ functions/parse-timetable-image/  Vercel 함수가 없거나 키가 없을 때 쓰는 Edge Function 대체 경로
├─ scripts/                   Python 수집기·파서·상태 점검·코드 정리 도구와 테스트 (표준 라이브러리만 사용)
├─ tools/                     머지 위험 신호(merge_risk.py), AI 코딩 도구 공통 안전 가드
├─ public/
│  ├─ data/ajou-timetable.json  정규 시간표 산출물 (강의실 기준)
│  ├─ data/ajou-courses.json    정규 시간표 산출물 (과목 기준, 내 시간표 등록용)
│  ├─ data/ajou-events.json     공지·시험기간·건물 출입 통제 산출물
│  └─ campus-map-official-3d.webp  3D 캠퍼스 지도 이미지
├─ docs/images/               README용 이미지
├─ vite.config.ts             Vite 설정 + 개발용 로컬 커뮤니티 API·서버 함수 연결
└─ .github/workflows/         CI, 시간표·공지 자동 동기화, 일일 상태 점검, 일일 코드 정리
```

## 데이터 파이프라인

### 정규 시간표

`scripts/collect_ajou_timetable.py`가 아주대 학사 시스템(`mhaksa.ajou.ac.kr`)의 공개 시간표를 가져오고, `scripts/parser.py`가 강의실·시간 단위로 정리해 `public/data/ajou-timetable.json`(강의실 기준)과 `public/data/ajou-courses.json`(과목 기준)을 만듭니다.

```powershell
npm run collect
```

```powershell
python scripts/collect_ajou_timetable.py --year 2026 --semester 2
```

- `--semester`: `1`, `summer`, `2`, `winter`
- `--from-raw <파일>`: 네트워크 요청 없이 저장해 둔 원본 JSON(`data/raw/`)을 다시 파싱

### 공지·시험기간

`scripts/collect_ajou_notices.py`가 학교 공지 게시판과 학사일정에서 강의실 사용 행사, 시험기간, 건물 출입 통제(논술고사 고사건물 등)를 찾아 `public/data/ajou-events.json`을 만듭니다. GitHub Actions(`sync-notices.yml`)가 **매일 오전 8시(KST)** 자동으로 실행하고, 바뀐 내용이 있으면 커밋합니다.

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

### 누가 무엇을 할 수 있나

| 기능 | 필요한 것 |
|---|---|
| 현장 제보 올리기·추천·내 제보 삭제 | 없음 (로그인 없음). 브라우저마다 만든 소유자 토큰으로 "내가 올린 것"을 구분하며, 토큰 원문은 다른 사용자에게 노출되지 않습니다. |
| 학생 일정(동아리·보강·대관) 등록·확인·신고 | `@ajou.ac.kr` 메일 OTP 인증 (8자리 숫자 코드) |
| 일정을 등록 즉시 반영 | 위 인증 + 증빙 캡처의 AI 검수 통과 (`/api/verify-schedule-proof`가 서명 토큰 발급, 하루 5회 제한) |
| 증빙 없이 등록한 일정의 반영 | 다른 인증 학생 2명 확인 (정기 일정은 3명) |
| 허위 일정 숨김 | 신고 2회 (`REPORT_HIDE_THRESHOLD`, `src/lib/availability.ts`) |

Supabase가 없는 로컬 개발에서는 메일이 실제로 가지 않습니다. `@ajou.ac.kr` 형식의 아무 주소와 아무 8자리 숫자로 모의 인증됩니다. AI 증빙 검수와 시간표 캡처 인식은 개발 서버에서도 `api/` 함수를 그대로 연결하므로 `GEMINI_API_KEY`만 있으면 로컬에서 시험할 수 있습니다.

### Supabase 연결하기

1. Supabase 대시보드의 **SQL Editor**에서 [`supabase/schema.sql`](../supabase/schema.sql)을 실행합니다. 여러 번 실행해도 안전합니다.
2. 증빙 서명 비밀키를 정합니다(예: `openssl rand -hex 32`). 같은 값을 SQL Editor에서 한 번만 넣습니다. 이 값은 파일에 적지 마세요.

```sql
insert into public.app_secrets (name, value)
values ('proof_signing_secret', '<PROOF_SIGNING_SECRET과 같은 값>')
on conflict (name) do update set value = excluded.value;
```

3. **Authentication**에서 이메일 OTP를 켜고, 메일 템플릿이 8자리 숫자 코드를 보내도록 설정합니다. 운영에서는 Supabase 기본 메일 발송 한도가 낮으므로 사용자 지정 SMTP(예: Resend)를 연결하세요.
4. `.env.example`을 복사해 `.env.local`을 만들고 값을 채웁니다.

```powershell
Copy-Item .env.example .env.local
```

| 변수 | 필수 | 설명 |
|---|---|---|
| `VITE_SUPABASE_URL` | 선택 | Supabase 프로젝트 URL |
| `VITE_SUPABASE_ANON_KEY` | 선택 | Supabase anon 키 (브라우저에 공개되는 키) |
| `GEMINI_API_KEY` | 선택 | 공지 수집의 `--use-gemini`, 시간표 캡처 인식(`/api/parse-timetable-image`), 일정 증빙 검수(`/api/verify-schedule-proof`)에 필요 |
| `PROOF_SIGNING_SECRET` | Supabase 운영 시 필수 | AI 증빙 검수 통과 토큰의 서명 비밀키. Supabase `app_secrets`의 값과 같아야 합니다. 로컬 개발(Supabase 미설정)에서는 비워 둬도 됩니다. |

`.env`, `.env.local`은 절대 커밋하지 마세요. 새 환경 변수를 추가하면 `.env.example`에도 설명과 함께 적어 주세요.

## 개발 규칙

자세한 내용은 [`AGENTS.md`](../AGENTS.md)에 있습니다. 특히 아래는 꼭 지켜 주세요.

- **시각 표현**: 모든 시각은 자정 기준 분 단위 정수입니다 (`09:00` = `540`, `10:15` = `615`).
- **데이터 계약**: `scripts/parser.py`나 `scripts/notice_parser.py`의 출력 형식을 바꾸면 `src/types/timetable.ts`와 해당 Python 테스트를 함께 고칩니다.
- **커뮤니티 기능 3곳 동기화**: 제보·일정의 구조나 API를 바꾸면 `src/lib/communityStore.ts`, `vite.config.ts`, `supabase/schema.sql`을 함께 고칩니다.
- **강의실 약칭과 건물 코드**: `팔409`, `다B106` 같은 약칭과 건물 코드는 `scripts/parser.py`와 `src/data/campusMapNodes.ts`가 서로 맞아야 합니다.
- **지도 좌표**: `campusMapNodes.ts`를 고치면 `src/data/campusMapNodes.test.ts`가 공식 캠퍼스맵 위치와 비교합니다. 알려진 불일치를 고쳤다면 테스트 파일의 `KNOWN_ISSUES`에서 해당 항목을 지워 주세요.
- **증빙 서명 규칙 2곳 동기화**: `api/verify-schedule-proof.ts`의 서명 문자열 구성은 `supabase/schema.sql`의 `submit_community_schedule` 안 `v_canon`과 같아야 합니다.
- **사용자에게 보이는 문구**는 자연스러운 한국어로 씁니다.
- **화면 변경**: 큰 디자인 변경은 시안 2~3개를 먼저 보여 주고 고른 안만 구현합니다. 화면이 바뀌면 커밋 전에 모바일 폭(약 375px)과 PC 폭 스크린샷으로 확인합니다.
- **커밋 메시지**는 Conventional Commits 형식(`feat:`, `fix:`, `chore:` …)을 따르고, 커밋 전에 `npm run check`를 통과시킵니다.
- **브랜치와 머지**: 작업 브랜치 → `npm run check` → 커밋 → push → `npm run risk` 순서로 진행하고, 🔴가 없을 때만 `main`에 fast-forward로 반영합니다 (`git-flow` 스킬).

## 배포 (Vercel)

정적 사이트라 Vercel에 그대로 올릴 수 있습니다. 설정은 [`vercel.json`](../vercel.json)에 들어 있습니다.

1. [vercel.com](https://vercel.com)에서 GitHub 저장소를 Import 합니다. 프레임워크(Vite)와 빌드 명령은 자동으로 잡힙니다.
2. **Settings → Environment Variables**에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`를 넣습니다. 넣지 않으면 커뮤니티 제보는 각 사용자 브라우저(localStorage)에만 저장됩니다. 시간표 캡처 인식과 일정 증빙 검수를 쓰려면 `GEMINI_API_KEY`도 넣고, Supabase를 쓴다면 `PROOF_SIGNING_SECRET`도 넣습니다(둘 다 서버 함수에서만 쓰이며 브라우저에 노출되지 않습니다). 방문 통계는 Vercel Web Analytics(`@vercel/analytics`)로 수집되며, 대시보드의 **Analytics** 탭에서 켜면 됩니다.
3. 이후 `main`에 push될 때마다 자동으로 재배포됩니다.

`public/data/*.json`은 캐시하지 않도록 설정해 두어, 데이터가 갱신되면 바로 반영됩니다.

### 데이터 자동 갱신 (GitHub Actions)

| 워크플로 | 주기 | 하는 일 |
|---|---|---|
| `sync-notices.yml` | 매일 08:00 KST | 공지·시험기간 수집 → `ajou-events.json` 커밋 |
| `sync-timetable.yml` | 매주 월 07:00 KST | 정규 시간표 수집 → `ajou-timetable.json` 커밋 |
| `daily-health.yml` | 매일 08:30 KST | 사이트·데이터 신선도·공지 구조·Supabase 점검, 실패 시 이슈 생성 |
| `daily-code-efficiency.yml` | 매일 09:00 KST | 안전한 코드 정리 한 건(쓰지 않는 import 등)을 `npm run check` 통과 시 `main`에 반영, 막히면 PR 생성, 결과는 이슈에 기록 |

아주대 사이트가 GitHub의 리눅스·윈도우 실행기에서는 접속 시간 초과로 막혀서, 수집·점검 워크플로 3종은 접속이 되는 macOS 실행기(`macos-latest`)에서 돕니다. 데이터 동기화 두 워크플로는 파서 테스트와 데이터셋 무결성 검사를 통과해야 커밋하며, 커밋이 push되면 Vercel이 자동으로 재배포합니다. 새 학기가 시작되면 Actions 탭에서 `Sync Ajou Timetable`을 수동 실행(`year`, `semester` 입력)하면 됩니다.

- 저장소 **Settings → Actions → General → Workflow permissions**를 *Read and write*로 설정해야 봇이 커밋할 수 있습니다.
- 공지 수집에 Gemini를 쓰려면 저장소 Secrets에 `GEMINI_API_KEY`를 추가합니다(선택).

## CI

`main`에 push하거나 PR을 열면 GitHub Actions(`ci.yml`)가 `npm ci` → `npm run check` → 데이터셋 무결성 검사를 실행합니다.

## AI 코딩 도구 설정

- `AGENTS.md`: 프로젝트 규칙과 자동 커밋 정책 (`CLAUDE.md`는 이 파일을 불러옵니다)
- `.agents/`: Antigravity용 안전 훅과 스킬 (`git-flow`, `update-ajou-data`)
- `.claude/`: Claude Code용 안전 훅(`settings.json`)과 같은 스킬 2종
- `tools/merge_risk.py`: `npm run risk`의 머지 위험 신호 판정
- `.codex/`, `.grok/`, `.cursor/`: Codex / Grok Build / Cursor용 안전 훅
- 공통 가드: `tools/pre_tool_guard.py` (엔트리 `tools/run_pre_tool_guard.py`). `.env` 수정이나 `git reset --hard`, `git push --force`, `git clean -f` 실행 전에 확인을 요청합니다. 훅 실행 폴더가 프로젝트 루트가 아니어도 가드를 찾도록 되어 있습니다.
- `HANDOFF.md`: 세션이 길어지거나 다른 도구로 이어서 작업할 때 루트에 남기는 10줄 이내 인수인계 메모 (git에 올라가지 않음)
