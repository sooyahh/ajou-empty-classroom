"""머지 위험 신호 리포트 (`npm run risk`).

작업 브랜치가 main 대비 무엇을 바꿨는지 보고, 코드를 몰라도 읽을 수 있는
신호등 표(🔴/🟡/🟢)로 출력합니다. 표준 라이브러리만 사용합니다.

사용법:
    npm run risk                    # 현재 브랜치 vs main
    npm run risk -- <브랜치>        # 특정 브랜치 vs main
    npm run risk -- <브랜치> --base origin/main
"""

from __future__ import annotations

import argparse
import fnmatch
import subprocess
import sys

try:  # Windows 콘솔에서 한글/이모지가 깨지지 않도록
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

# (레벨, 제목, 쉬운 설명, 파일 패턴들)
# 🔴 = 하나라도 해당하면 main 자동 머지 금지 → 사용자 승인 대기
# 🟡 = 자동 머지는 가능하지만 보고서에 표시
RULES = [
    ("red", "DB 구조 (Supabase)", "실제 서비스 데이터베이스의 표·권한이 바뀜",
     ["supabase/schema.sql", "supabase/migrations/*"]),
    ("red", "데이터 수집·파서", "강의실·시간표·공지 데이터 전체가 달라질 수 있음",
     ["scripts/parser.py", "scripts/notice_parser.py", "scripts/collect_*.py"]),
    ("red", "공개 데이터 파일", "사이트에 보이는 시간표/행사 데이터 자체가 바뀜",
     ["public/data/*"]),
    ("red", "환경변수·배포 설정", "Vercel/Supabase 설정도 함께 바꿔야 할 수 있음",
     [".env*", "vercel.json"]),
    ("red", "에이전트 규칙·안전장치", "AI가 따르는 규칙이나 안전 훅이 바뀜",
     ["AGENTS.md", "CLAUDE.md", ".claude/*", ".agents/*", ".codex/*", ".grok/*", ".cursor/*", ".grokignore", ".github/*", "tools/pre_tool_guard.py", "tools/run_pre_tool_guard.py", "tools/merge_risk.py"]),
    ("yellow", "서버 함수 (api/, supabase/functions/)", "시간표 이미지 분석 등 서버 쪽 기능이 바뀜",
     ["api/*", "supabase/functions/*"]),
    ("yellow", "제보·일정 저장 로직", "제보/일정이 저장·표시되는 방식이 바뀜",
     ["src/lib/communityStore.ts", "vite.config.ts"]),
    ("yellow", "라이브러리 추가·변경", "설치되는 패키지가 바뀜",
     ["package.json", "package-lock.json"]),
]

TEST_PATTERNS = ["src/*.test.ts", "src/*.test.tsx", "scripts/test_*.py"]
BIG_CHANGE_LINES = 400
ICON = {"red": "🔴", "yellow": "🟡", "green": "🟢"}


def git(*args: str) -> str:
    out = subprocess.run(
        ["git", "-c", "core.quotepath=off", *args],
        capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if out.returncode != 0:
        raise SystemExit(f"git {' '.join(args)} 실패: {out.stderr.strip()}")
    return out.stdout


def match(path: str, patterns: list[str]) -> bool:
    return any(fnmatch.fnmatch(path, p) for p in patterns)


def main() -> int:
    ap = argparse.ArgumentParser(description="머지 위험 신호 리포트")
    ap.add_argument("branch", nargs="?", default="HEAD")
    ap.add_argument("--base", default="main")
    a = ap.parse_args()

    name = git("rev-parse", "--abbrev-ref", a.branch).strip() if a.branch == "HEAD" else a.branch
    rng = f"{a.base}...{a.branch}"
    commits = [c for c in git("log", "--oneline", f"{a.base}..{a.branch}").splitlines() if c]

    files: dict[str, tuple[int, int]] = {}
    for line in git("diff", "--numstat", "--no-renames", rng).splitlines():
        add, dele, path = line.split("\t", 2)
        files[path] = (int(add) if add.isdigit() else 0, int(dele) if dele.isdigit() else 0)
    deleted = set(git("diff", "--name-only", "--diff-filter=D", "--no-renames", rng).split("\n")) - {""}

    total_add = sum(v[0] for v in files.values())
    total_del = sum(v[1] for v in files.values())

    print(f"🚦 머지 위험 신호 — `{name}` (기준: {a.base})")
    print(f"   커밋 {len(commits)}개 · 파일 {len(files)}개 · +{total_add} / −{total_del}줄\n")

    if not files:
        print("🟢 main과 차이가 없습니다. 머지할 내용이 없어요.")
        return 0

    rows: list[tuple[str, str, str, list[str]]] = []
    for level, title, desc, pats in RULES:
        hit = sorted(p for p in files if match(p, pats))
        rows.append((level if hit else "green", title, desc, hit))

    # 테스트를 지우거나 줄였는지 (검증 우회 신호)
    test_hits = sorted(p for p in files if match(p, TEST_PATTERNS)
                       and (p in deleted or files[p][1] > files[p][0]))
    rows.append(("red" if test_hits else "green", "테스트 삭제·축소",
                 "검사를 통과하려고 테스트를 지웠을 수 있음", test_hits))

    big = total_add + total_del >= BIG_CHANGE_LINES
    rows.append(("yellow" if big else "green", "큰 변경",
                 f"{BIG_CHANGE_LINES}줄 이상 바뀌면 직접 화면 확인 권장",
                 [f"총 {total_add + total_del}줄"] if big else []))

    for level, title, desc, hit in rows:
        status = "예" if hit else "아니오"
        print(f"{ICON[level]} {title} → {status}")
        if hit:
            print(f"     ↳ {desc}")
            for h in hit[:6]:
                print(f"       · {h}")
            if len(hit) > 6:
                print(f"       · 외 {len(hit) - 6}개")

    reds = sum(1 for r in rows if r[0] == "red")
    yellows = sum(1 for r in rows if r[0] == "yellow")
    print()
    if reds:
        print(f"👉 판정: 🔴 승인 필요 (빨간불 {reds}개) — 보고서의 '직접 확인할 것'을 해 보고 머지 여부를 정해 주세요.")
    elif yellows:
        print(f"👉 판정: 🟡 자동 머지 가능 (노란불 {yellows}개는 참고용)")
    else:
        print("👉 판정: 🟢 자동 머지 가능")
    print("   ※ '요청 범위 밖 수정'과 'npm run check 결과'는 에이전트 보고서에서 함께 확인하세요.")

    print("\n📄 바뀐 파일 전체")
    for p in sorted(files):
        mark = " (삭제)" if p in deleted else ""
        print(f"   · {p}  +{files[p][0]}/−{files[p][1]}{mark}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
