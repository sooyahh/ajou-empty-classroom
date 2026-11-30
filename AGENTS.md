# Project Agent Guidelines (`ajou-empty-classroom`)

아주대학교 캠퍼스 빈 강의실 실시간 탐색 및 비정기 행사/현장 제보 통합 웹 서비스입니다.

---

## 1. Architecture & Data Contracts

### Tech Stack
- **Frontend**: React 19, TypeScript (strict), Tailwind CSS v4 (`@tailwindcss/vite`), Vite 6, Lucide Icons
- **Testing**: Vitest (`src/**/*.test.ts`), Python `unittest` (`scripts/test_*.py`)
- **Data Collectors**: Python 3 표준 라이브러리 기반 스크립트 (`scripts/`) — 외부 pip 패키지 의존성 없이 유지

### Core Data Flow & Sync Invariants
1. **정규 시간표 파이프라인**
   - 수집: `scripts/collect_ajou_timetable.py` → 파싱: `scripts/parser.py` → 산출물: `public/data/ajou-timetable.json`
   - 타입 계약: `src/types/timetable.ts` (`TimetableDataset`, `Classroom`, `LectureSession`, `RoomMeta`)
   - **불변식**: `scripts/parser.py`의 출력 JSON 필드를 변경할 때는 반드시 `src/types/timetable.ts`와 `scripts/test_parser.py`를 함께 갱신합니다.

2. **비정기 공지/시험기간 파이프라인**
   - 수집: `scripts/collect_ajou_notices.py` → 파싱: `scripts/notice_parser.py` → 산출물: `public/data/ajou-events.json`
   - 타입 계약: `src/types/timetable.ts` (`NoticeEventsDataset`, `NoticeEvent`, `ExamPeriod`)
   - **불변식**: 공지 파싱 스키마 변경 시 `src/types/timetable.ts`와 `scripts/test_notice_parser.py`를 함께 갱신합니다.

3. **커뮤니티 제보 & 일정 3중 스토리지 동기화 (`LiveReport`, `CommunitySchedule`)**
   - 운영 모드(Supabase) → 로컬 개발 서버 미들웨어(`/api/community`) → 정적 폴백(`localStorage`) 순으로 동작합니다.
   - **불변식**: 제보/일정 데이터 구조나 API 동작을 수정할 때는 반드시 아래 **3곳을 동시에 반영**합니다:
     1. `src/lib/communityStore.ts` (클라이언트 API / snake_case ↔ camelCase 매핑 / localStorage 폴백)
     2. `vite.config.ts` (`localCommunityApiPlugin` 개발용 로컬 JSON DB 미들웨어)
     3. `supabase/schema.sql` (`live_reports`, `community_schedules` 테이블 및 RLS 정책)

---

## 2. Domain & Coding Conventions

- **시간 표현 (`startMin` / `endMin`)**: 모든 시각은 자정 기준 분 단위 정수(`0` ~ `1440`, 예: `09:00` = `540`, `10:15` = `615`)로 계산·비교합니다 (`src/lib/availability.ts` 참고).
- **강의실 정규화**: 약칭(`팔409`, `다B106`, `산811`, 숫자만 표기된 홍재관 `102` 등)과 건물 코드 매핑은 `scripts/parser.py`(`parse_room_info`) 및 `src/data/campusMapNodes.ts`의 건물 코드(`buildingCode`)와 일관성을 유지합니다.
- **UI & 언어**: 사용자 노출 텍스트, 안내 문구, 에러 메시지는 자연스러운 한국어로 작성합니다.
- **대화 언어**: 사용자에게 하는 모든 답변과 작업 중 진행 안내는 한국어로 작성합니다. 코드, 명령어, 파일 경로, 커밋 메시지의 타입 접두사(`feat:` 등)는 원문 그대로 둡니다.
- **환경 변수**: 비밀키(`.env`, `.env.local`)는 절대 커밋하지 않으며, 새로운 환경 변수를 도입할 경우 `.env.example`에 플레이스홀더와 설명을 추가합니다.

---

## 3. Verification Commands

- **통합 검증 (권장)**: `npm run check` (TypeScript 타입체크 + ESLint 린트 + Vitest 단위 테스트 + Python 파서 테스트 + Vite 프로덕션 빌드 일괄 실행)
- **개별 실행**:
  - 프론트엔드 테스트: `npm run test:run`
  - Python 파서 테스트: `npm run test:py`
  - 린트 / 자동 포매팅: `npm run lint` / `npm run format`
  - 프로덕션 빌드: `npm run build`

---

## 4. Automatic Git Commit Policy

When you complete a distinct unit of work (such as a feature, bug fix, refactoring, data update, or configuration update) in this repository, automatically stage and commit the changes before finishing your response.

### When to Commit
- **Commit** once the requested task is complete and verified.
- **Do NOT commit** if:
  - The user explicitly asked not to commit or only asked for analysis/questions.
  - Verification (`npm run check`, `npm run build`, or relevant tests) fails.
  - Only untracked temporary/secret files exist (never force-add `.env`, `.env.local`, `data/raw/`, `data/community-local.json`, etc.).

### Pre-Commit Checklist
1. Run `npm run check` (or the relevant subset if only docs/markdown changed) and ensure all checks pass with zero errors.
2. Run `git status` to verify only intended files are staged.

### Commit Format
- Use **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `style:`, `test:`, `docs:`, `chore:`).
- Keep the subject line concise and descriptive of *what* and *why* (e.g., `feat: 강의실 필터에 건물별 정렬 추가`, `fix: 시간표 파서 공강 계산 오류 수정`).
- Report the created commit hash and message in your final response.
