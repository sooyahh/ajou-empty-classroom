# 아주 빈강의실

아주대학교 캠퍼스의 빈 강의실을 실시간으로 찾고, 시험·행사 같은 비정기 일정과 현장 제보를 함께 보여 주는 웹 서비스입니다.

- **지금 비어 있는 강의실**: 정규 시간표를 기준으로 강의실마다 지금 비었는지, 다음 수업이 언제 시작하는지, 앞 수업이 언제 끝나는지 보여 줍니다.
- **3D 캠퍼스 지도**: 건물을 눌러 그 건물의 강의실만 볼 수 있습니다.
- **비정기 일정 반영**: 학교 공지와 학사일정에서 모은 행사·시험기간을 강의실 상태에 반영하고, 시험기간에는 배너로 알려 줍니다.
- **커뮤니티 제보·일정**: 시간표상 비어 있지만 실제로는 "사용 중"이거나 "잠겨 있음"인 강의실을 제보하고, 동아리·보강·대관 일정을 등록할 수 있습니다. 로그인 없이 쓰고, 본인이 올린 것만 지울 수 있습니다.
- **즐겨찾기·검색·필터**: 자주 쓰는 강의실을 저장하고, `팔409`처럼 약칭으로 검색할 수 있습니다.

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
│  ├─ lib/communityStore.ts   커뮤니티 제보·일정 저장소 (Supabase / 로컬 API / localStorage)
│  └─ types/timetable.ts      데이터 타입 계약
├─ scripts/                   Python 수집기·파서와 테스트 (표준 라이브러리만 사용)
├─ public/
│  ├─ data/ajou-timetable.json  정규 시간표 산출물
│  ├─ data/ajou-events.json     공지·시험기간 산출물
│  └─ campus-map-official-3d.webp  3D 캠퍼스 지도 이미지
├─ supabase/schema.sql        운영용 테이블, 권한(RLS), RPC 함수
├─ vite.config.ts             Vite 설정 + 개발용 로컬 커뮤니티 API
└─ .github/workflows/         CI, 공지 자동 동기화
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
| `GEMINI_API_KEY` | 선택 | 공지 수집 시 `--use-gemini`를 쓸 때만 필요 |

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
2. **Settings → Environment Variables**에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`를 넣습니다. 넣지 않으면 커뮤니티 제보는 각 사용자 브라우저(localStorage)에만 저장됩니다.
3. 이후 `main`에 push될 때마다 자동으로 재배포됩니다.

`public/data/*.json`은 캐시하지 않도록 설정해 두어, 데이터가 갱신되면 바로 반영됩니다.

### 데이터 자동 갱신 (GitHub Actions)

| 워크플로 | 주기 | 하는 일 |
|---|---|---|
| `sync-notices.yml` | 매일 08:00 KST | 공지·시험기간 수집 → `ajou-events.json` 커밋 |
| `sync-timetable.yml` | 매주 월 07:00 KST | 정규 시간표 수집 → `ajou-timetable.json` 커밋 |

두 워크플로 모두 파서 테스트와 데이터셋 무결성 검사를 통과해야 커밋하며, 커밋이 push되면 Vercel이 자동으로 재배포합니다. 새 학기가 시작되면 Actions 탭에서 `Sync Ajou Timetable`을 수동 실행(`year`, `semester` 입력)하면 됩니다.

- 저장소 **Settings → Actions → General → Workflow permissions**를 *Read and write*로 설정해야 봇이 커밋할 수 있습니다.
- 공지 수집에 Gemini를 쓰려면 저장소 Secrets에 `GEMINI_API_KEY`를 추가합니다(선택).

## CI

`main`에 push하거나 PR을 열면 GitHub Actions(`ci.yml`)가 `npm ci` → `npm run check` → 데이터셋 무결성 검사를 실행합니다.

## AI 코딩 도구 설정

- `AGENTS.md`: 프로젝트 규칙과 자동 커밋 정책
- `.agents/`: Antigravity용 안전 훅과 데이터 갱신 스킬
- `.claude/`: Claude Code용 안전 훅. `.env` 파일 수정이나 `git reset --hard`, `git push --force`, `git clean -f` 실행 전에 확인을 요청합니다.

## 데이터 출처

- 정규 시간표: 아주대학교 학사 시스템 공개 시간표
- 공지·시험기간: 아주대학교 홈페이지 공지사항, 학사일정
- 건물 위치 기준: [아주대학교 캠퍼스맵](https://www.ajou.ac.kr/kr/intro/way01.do)

이 프로젝트는 아주대학교의 공식 서비스가 아닙니다. 실제 강의실 사용 여부는 현장 상황과 다를 수 있습니다.

## 라이선스

소스 코드는 [MIT License](LICENSE)로 배포됩니다. 시간표·공지 데이터와 캠퍼스 지도 이미지(`public/campus-map-official-3d.webp`)의 권리는 아주대학교에 있으며 MIT 라이선스 적용 대상이 아닙니다.
