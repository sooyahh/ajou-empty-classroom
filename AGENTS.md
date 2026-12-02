# Project Agent Guidelines (`ajou-empty-classroom`)

아주대학교 캠퍼스 빈 강의실 실시간 탐색 및 비정기 행사/현장 제보 통합 웹 서비스입니다.
이 문서는 Claude Code, Antigravity, Codex, Grok Build 등 모든 에이전트에 적용됩니다.

## 1. Architecture & Data Contracts

### Tech Stack
- **Frontend**: React 19, TypeScript (strict), Tailwind CSS v4 (`@tailwindcss/vite`), Vite 6, Lucide Icons
- **Server**: Vercel 서버리스 함수(`api/`, 설정 `vercel.json`), Supabase(`supabase/schema.sql`, Edge Functions `supabase/functions/`)
- **Testing**: Vitest (`src/**/*.test.ts`), Python `unittest` (`scripts/test_*.py`)
- **Data Collectors**: Python 3 표준 라이브러리 기반 스크립트 (`scripts/`) — 외부 pip 패키지 의존성 없이 유지

### Core Data Flow & Sync Invariants
1. **정규 시간표 파이프라인**
   - 수집 `scripts/collect_ajou_timetable.py` → 파싱 `scripts/parser.py` → 산출물 `public/data/ajou-timetable.json`, `public/data/ajou-courses.json`
   - 타입 계약: `src/types/timetable.ts` (`TimetableDataset`, `Classroom`, `LectureSession`, `RoomMeta`, `CoursesDataset`, `CourseSection`, `CourseSlot`)
   - **불변식**: `scripts/parser.py` 출력 JSON 필드를 바꾸면 `src/types/timetable.ts`와 `scripts/test_parser.py`를 함께 갱신합니다.
2. **비정기 공지/시험기간 파이프라인**
   - 수집 `scripts/collect_ajou_notices.py` → 파싱 `scripts/notice_parser.py` → 산출물 `public/data/ajou-events.json`
   - 타입 계약: `src/types/timetable.ts` (`NoticeEventsDataset`, `NoticeEvent`, `ExamPeriod`)
   - **불변식**: 공지 파싱 스키마를 바꾸면 `src/types/timetable.ts`와 `scripts/test_notice_parser.py`를 함께 갱신합니다.
3. **커뮤니티 제보 & 일정 3중 스토리지 동기화 (`LiveReport`, `CommunitySchedule`)**
   - 운영 모드(Supabase) → 로컬 개발 서버 미들웨어(`/api/community`) → 정적 폴백(`localStorage`) 순으로 동작합니다.
   - **불변식**: 제보/일정 데이터 구조나 API 동작을 수정할 때는 아래 3곳을 동시에 반영합니다.
     1. `src/lib/communityStore.ts` (클라이언트 API / snake_case ↔ camelCase 매핑 / localStorage 폴백)
     2. `vite.config.ts` (`localCommunityApiPlugin` 개발용 로컬 JSON DB 미들웨어)
     3. `supabase/schema.sql` (`live_reports`, `community_schedules` 테이블 및 RLS 정책)
4. **생성 산출물 보호**
   - `public/data/*.json`은 스크립트 생성 결과물이므로 **직접 수동 편집 금지**. 데이터 오류는 `scripts/` 수집·파서 코드를 고치고 다시 실행해 갱신합니다.
   - 데이터 수집·갱신 작업은 `update-ajou-data` 스킬 절차를 따릅니다.
   - **대용량 파일 통째 열람 금지**: `public/data/*.json`, `package-lock.json`, `data/raw/` 등 대용량 파일은 통째로 읽지 않습니다. 구조나 검증은 `scripts/` 파서·`src/types/timetable.ts`·`verify_datasets.py` 또는 필요한 일부만 검색·열람합니다.

## 2. Domain & Coding Conventions
- **시간 표현 (`startMin` / `endMin`)**: 모든 시각은 자정 기준 분 단위 정수(`0`~`1440`, 예: `09:00`=`540`, `10:15`=`615`)로 계산·비교합니다 (`src/lib/availability.ts` 참고).
- **강의실 정규화**: 약칭(`팔409`, `다B106`, `산811`, 숫자만 표기된 홍재관 `102` 등)과 건물 코드 매핑은 `scripts/parser.py`(`parse_room_info`) 및 `src/data/campusMapNodes.ts`의 `buildingCode`와 일관성을 유지합니다.
- **언어**: UI 텍스트·에러 메시지·사용자 답변은 자연스러운 한국어로 작성합니다. 코드, 명령어, 파일 경로, 커밋 접두사(`feat:` 등)는 원문을 유지합니다.
- **사용자 눈높이**: 사용자는 코드를 깊게 알지 못합니다. 보고·질문은 "무엇이 바뀌고 화면에서 어떻게 보이는지" 위주의 쉬운 말로 합니다.
- **환경 변수**: `.env`, `.env.local`은 절대 커밋하지 않으며, 새 환경 변수는 `.env.example`에 플레이스홀더와 설명을 기록합니다.

## 3. Verification & Dev Commands
- **개발 서버**: `npm run dev` (기본 `http://localhost:5173` — 브라우저 UI 검증 시 사용)
- **통합 검증 (커밋 전 필수)**: `npm run check` (TS 타입체크 + ESLint + Vitest + Python 파서 테스트 + Vite 빌드)
- **머지 위험 신호**: `npm run risk` (현재 브랜치가 main 대비 위험한 곳을 건드렸는지 🔴/🟡/🟢 표로 출력)
- **개별 실행**: `npm run test:run` / `npm run test:py` / `npm run lint` / `npm run format` / `npm run build`

## 4. Git Workflow Summary
- 코드·설정·데이터 변경을 마치면 **`git-flow` 스킬** 절차를 따릅니다: 작업 브랜치 → `npm run check` 통과 → 커밋 → push → `npm run risk` → 🔴 없으면 main 자동 머지 / 🔴 있으면 **승인 대기**. ("커밋하지 마", "분석만" 요청 시 제외)
- **절대 금지**: `git add -A`/`git add .`, `--force`/`--force-with-lease`, `--no-verify`, 검증 실패 상태의 커밋·push, 다른 에이전트 브랜치 커밋·`--amend`, 충돌을 임의로 해결해 남의 변경 덮어쓰기.
- **세션 인수인계 (`HANDOFF.md`)**: 세션이 길어지거나 다른 에이전트로 이어서 작업할 때는 루트에 10줄 이내로 `HANDOFF.md`를 작성합니다(현재 브랜치·완료 항목·남은 항목·주의점). `HANDOFF.md`는 `.gitignore`에 포함되어 있으므로 커밋하지 않습니다.
- 작업이 끝나면 git-flow 스킬의 **최종 보고 양식**으로 보고합니다.
