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
   - 수집: `scripts/collect_ajou_timetable.py` → 파싱: `scripts/parser.py` → 산출물: `public/data/ajou-timetable.json`, `public/data/ajou-courses.json`
   - 타입 계약: `src/types/timetable.ts` (`TimetableDataset`, `Classroom`, `LectureSession`, `RoomMeta`, `CoursesDataset`, `CourseSection`, `CourseSlot`)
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

## 4. Automatic Git Workflow (Commit · Branch · Push)

모든 에이전트(Claude Code, Antigravity 등)는 사용자가 따로 지시하지 않아도, 하나의 작업 단위(기능, 버그 수정, 리팩터링, 데이터·설정 갱신)를 마치면 아래 흐름을 **자동으로** 수행합니다.

### 4.1 작업 시작
1. `git status`로 상태를 확인합니다. 이미 남아 있던 미커밋 변경은 건드리지도, 커밋하지도 말고 사용자에게 보고만 합니다.
2. 미커밋 변경이 없을 때만 `main`을 최신화(`git pull --ff-only`)한 뒤 작업 브랜치를 만듭니다. 미커밋 변경이 있으면 브랜치를 전환하지 말고 보고 후 지시를 기다립니다.
3. 브랜치 이름은 `<에이전트>/<타입>-<짧은-요약>` 형식입니다.
   - 예: `claude/feat-building-sort`, `antigravity/fix-parser-gap`
   - `<에이전트>`: `claude`, `antigravity` 등 자기 이름. 다른 에이전트 접두사의 브랜치에는 커밋·push하지 않습니다.
4. 여러 에이전트가 동시에 작업할 때는 같은 폴더에서 브랜치를 바꾸지 말고 `git worktree add`로 별도 폴더에서 작업합니다.

### 4.2 커밋
- **커밋 조건**: 작업이 끝나고 `npm run check`(문서만 바꿨다면 생략 가능)가 오류 없이 통과해야 합니다. 실패하면 커밋하지 말고 실패 내용을 보고합니다.
- **스테이징**: `git add -A` / `git add .` 금지. 이번 작업에서 수정한 파일만 경로로 지정해 `git add`합니다.
- **금지 파일**: `.env`, `.env.local`, `data/raw/`, `data/community-local.json` 등 비밀·임시 파일은 절대 강제 추가하지 않습니다.
- **커밋 단위**: 작업 하나당 커밋 하나. 서로 무관한 변경은 나눠서 커밋합니다.
- **형식**: Conventional Commits (`feat:`, `fix:`, `refactor:`, `style:`, `test:`, `docs:`, `chore:`), 제목은 한국어로 *무엇을·왜* 간결하게 씁니다 (예: `feat: 강의실 필터에 건물별 정렬 추가`).
- **작성자 표시**: 메시지 끝에 트레일러를 붙여 어느 에이전트의 커밋인지 구분합니다.
  - Claude: `Co-Authored-By: Claude <noreply@anthropic.com>`
  - Antigravity: `Co-Authored-By: Antigravity <noreply@google.com>`
- `--no-verify`, 다른 사람(에이전트) 커밋에 대한 `--amend`는 사용하지 않습니다.

### 4.3 Push 및 main 반영
1. 커밋 후 작업 브랜치를 push합니다: `git push -u origin <브랜치>`
2. `main`에 반영합니다 (fast-forward만 허용):
   ```
   git switch main
   git pull --ff-only
   git merge --ff-only <브랜치>
   git push origin main
   ```
3. fast-forward가 불가능하면(다른 에이전트가 먼저 `main`을 갱신한 경우) 작업 브랜치를 `git rebase main`으로 갱신하고 `npm run check`를 다시 통과시킨 뒤 2단계를 반복합니다. 리베이스 충돌이 나면 `git rebase --abort` 후 멈추고 보고합니다.
4. `main`에 반영된 작업 브랜치는 로컬·원격에서 삭제합니다 (`git branch -d`, `git push origin --delete`).

### 4.4 절대 금지
- `git push --force` / `--force-with-lease` (`main`과 다른 에이전트 브랜치 모두)
- 검증 실패 상태로 커밋·push
- 충돌을 임의로 해결해 다른 에이전트의 변경을 덮어쓰기
- 사용자가 "커밋하지 마", "분석만" 등으로 요청한 경우의 커밋·push

### 4.5 최종 보고
응답 마지막에 다음을 보고합니다: 브랜치명, 커밋 해시와 메시지, 커밋한 파일 목록, 커밋하지 않고 남긴 파일 목록, push 및 `main` 반영 결과.
