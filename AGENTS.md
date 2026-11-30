# Project Agent Guidelines

## Automatic Git Commit Policy

When you complete a distinct unit of work (such as a feature, bug fix, refactoring, or configuration update) in this repository, automatically stage and commit the changes before finishing your response.

### When to Commit
- **Commit** once the requested task is complete and verified.
- **Do NOT commit** if:
  - The user explicitly asked not to commit or only asked for analysis/questions.
  - The build (`npm run build`) or relevant tests (`npm test` / Python tests) fail.
  - Only untracked temporary/secret files exist (never force-add `.env`, `.env.local`, `data/raw/`, etc.).

### Pre-Commit Checklist
1. If TypeScript/React source files (`src/`, `index.html`, `vite.config.ts`, `tsconfig.json`) were modified, run `npm run build` (and `npm test` if logic/tests were touched) to confirm there are no errors.
2. If Python scripts (`scripts/`) were modified, run the relevant test scripts (e.g., `python scripts/test_parser.py` / `python scripts/test_notice_parser.py`).
3. Run `git status` to verify only intended files are staged.

### Commit Format
- Use **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `style:`, `test:`, `docs:`, `chore:`).
- Keep the subject line concise and descriptive of *what* and *why* (e.g., `feat: 강의실 필터에 건물별 정렬 추가`, `fix: 시간표 파서 공강 계산 오류 수정`).
- Report the created commit hash and message in your final response.
