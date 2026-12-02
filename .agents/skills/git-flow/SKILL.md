---
name: git-flow
description: ajou-empty-classroom 프로젝트의 작업 브랜치 생성, 검증, 커밋, push, 머지 위험 신호 판정(npm run risk), main 반영 및 최종 보고 절차. 코드·설정·데이터 수정 작업을 마무리하거나 커밋·push·머지할 때 반드시 사용합니다.
---

# Git Workflow (`ajou-empty-classroom`)

사용자가 "커밋하지 마", "분석만" 등으로 요청한 경우가 아니라면, 하나의 작업 단위를 마칠 때 아래 절차를 따릅니다.

> 이 파일은 `.claude/skills/git-flow/SKILL.md`, `.agents/skills/git-flow/SKILL.md`, `.grok/skills/git-flow/SKILL.md` 세 곳에 같은 내용으로 있습니다. 한쪽을 고치면 다른 곳도 똑같이 고칩니다.

## 1. 작업 시작 및 브랜치 생성
1. `git status`로 상태를 확인합니다. 이미 남아 있던 미커밋 변경은 건드리지도, 커밋하지도 말고 사용자에게 보고만 합니다.
2. 미커밋 변경이 없을 때만 `main`을 최신화(`git pull --ff-only`)한 뒤 작업 브랜치를 만듭니다. 미커밋 변경이 있으면 브랜치를 전환하지 말고 보고 후 지시를 기다립니다.
3. 브랜치 이름은 `<에이전트>/<타입>-<짧은-요약>` 형식입니다.
   - 예: `claude/feat-building-sort`, `antigravity/fix-parser-gap`, `grok/chore-docs-sync`
   - 다른 에이전트 접두사의 브랜치에는 커밋·push하지 않습니다.
4. 여러 에이전트가 동시에 작업할 때는 같은 폴더에서 브랜치를 바꾸지 말고 `git worktree add`로 별도 폴더에서 작업합니다.

## 2. 검증 및 커밋
- **커밋 조건**: `npm run check`(문서만 바꾼 경우 생략 가능)가 테스트 삭제·우회 없이 통과해야 합니다. 실패하면 커밋하지 말고 실패 원인을 쉬운 말로 보고합니다.
- **화면 확인 (화면이 바뀐 작업만)**: `npm run check` 통과 후, 커밋 전에 `npm run dev`로 화면을 띄워 모바일 폭·PC 폭 스크린샷을 사용자에게 보여줍니다(콘솔 에러 확인 포함). 자세한 규칙은 `AGENTS.md`의 "3-1. 화면 변경 작업 규칙"을 따릅니다. 화면을 띄울 수 없으면 최종 보고에 이유를 적습니다.
- **스테이징**: `git add -A` / `git add .` 금지. 이번 작업에서 수정한 파일만 경로로 지정해 `git add`합니다.
- **금지 파일**: `.env`, `.env.local`, `data/raw/`, `data/community-local.json` 등 비밀·임시 파일은 절대 추가하지 않습니다.
- **커밋 단위**: 작업 하나당 커밋 하나. 무관한 변경은 분리합니다.
- **메시지 형식**: Conventional Commits (`feat:`, `fix:`, `refactor:`, `style:`, `test:`, `docs:`, `chore:`), 제목은 한국어로 간결하게 (예: `feat: 강의실 필터에 건물별 정렬 추가`).
- **작성자 트레일러**: 메시지 끝에 해당 트레일러를 붙입니다.
  - Claude: `Co-Authored-By: Claude <noreply@anthropic.com>`
  - Antigravity: `Co-Authored-By: Antigravity <noreply@google.com>`
  - Grok Build: `Co-Authored-By: Grok <noreply@x.ai>`

## 3. Push → 위험 신호 판정 → main 반영
1. 작업 브랜치를 push합니다: `git push -u origin <브랜치>`
2. **`npm run risk`를 실행**하고 출력의 판정을 따릅니다. 여기에 에이전트 판단을 더합니다:
   - 사용자가 요청하지 않은 파일·기능을 고쳤다면 → 🔴로 취급
   - 판정이 애매하면 → 🔴로 취급 (안전한 쪽)
3. **🔴가 하나도 없으면 → 자동 머지** (fast-forward만):
   ```bash
   git switch main
   git pull --ff-only
   git merge --ff-only <브랜치>
   git push origin main
   git branch -d <브랜치>
   git push origin --delete <브랜치>
   ```
   - fast-forward가 불가능하면 작업 브랜치에서 `git rebase main` 후 `npm run check`를 재통과시키고 다시 시도합니다. 리베이스 충돌이 나면 `git rebase --abort`로 원복하고 즉시 보고합니다.
   - **worktree 예외**: 메인 폴더가 이미 `main`을 체크아웃 중이면 worktree에서 `git switch main`이 실패합니다. 이때는 머지하지 말고 "메인 폴더에서 머지 필요"라고 보고합니다.
4. **🔴가 하나라도 있으면 → push까지만 하고 멈춥니다.** 아래 5번 "승인 대기 보고"를 하고, 사용자가 "머지해"라고 답할 때만 3번 명령을 실행합니다. 사용자가 "보류/취소"라고 하면 브랜치는 그대로 둡니다.

## 4. 절대 금지
- `git push --force`, `--force-with-lease`, `--no-verify`, 다른 에이전트 커밋 `--amend`
- 검증 실패 상태로 커밋·push
- 🔴 판정인데 승인 없이 main 머지
- 충돌을 임의로 해결해 다른 에이전트 변경 덮어쓰기

## 5. 최종 보고 양식
사용자는 코드를 깊게 알지 못합니다. 전문용어 대신 화면 기준의 쉬운 말로, 아래 순서 그대로 보고합니다.

### 5-1. 자동 머지했을 때 (🟢/🟡)
```
✅ 반영 완료: (무엇이 바뀌었는지 쉬운 말 1~2줄)
🔍 확인해 볼 것: (어느 화면에서 무엇을 눌러보면 되는지 1~2개)
🚦 위험 신호: 🟢 (또는 🟡 항목 이름만)
🧪 자동 검사: npm run check 통과
📸 화면 확인: 모바일·PC 스크린샷 확인함 (화면 변경이 없으면 줄 생략)
🌿 브랜치: <브랜치> → main 반영·삭제 완료 (커밋 <짧은 해시>)
```

### 5-2. 승인 대기일 때 (🔴) — 반드시 아래 형식
```
⏸️ 승인 대기: main에 아직 반영하지 않았어요.

✅ 무엇이 바뀌었나: (쉬운 말 1~2줄)

🚦 위험 신호 (npm run risk 결과)
🔴 <빨간불 항목> → 예
     ↳ <쉬운 설명> · <파일>
🟡 <노란불 항목> → 예   (있을 때만)
🟢 나머지 항목 → 아니오

❓ 빨간불인 이유: (왜 이 파일을 고쳐야 했는지, 잘못되면 사용자 화면에서 무슨 일이 생기는지 1~2줄)
🔍 직접 확인할 것: (어느 화면에서 무엇을 눌러보면 되는지 1~2개, `npm run dev` 기준)
🧪 자동 검사: npm run check 통과/실패
👉 에이전트 추천: 머지 OK / 화면 확인 후 머지 / 보류 — (한 줄 이유)

답변: "머지해" / "보류" / "설명 더 해줘"
```
- 위험 신호 표는 `npm run risk` 출력의 신호 부분을 **그대로 붙여 넣습니다** (임의로 요약하거나 빨간불을 빼지 않습니다).
- 커밋 해시·파일 전체 목록은 보고 맨 아래에 접어서(짧게) 덧붙입니다.
