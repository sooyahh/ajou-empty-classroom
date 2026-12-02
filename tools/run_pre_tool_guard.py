"""훅 cwd와 무관하게 tools/pre_tool_guard.py를 찾아 실행합니다.

Claude / Codex / Grok / Cursor 훅 엔트리로 씁니다.
표준 라이브러리만 사용합니다.
"""

from __future__ import annotations

import os
import runpy
import sys
from pathlib import Path


def find_guard() -> Path | None:
    # 1) 이 파일이 레포 안에 있으면 __file__ 기준
    here = Path(__file__).resolve()
    if here.name == "run_pre_tool_guard.py":
        candidate = here.parent / "pre_tool_guard.py"
        if candidate.is_file():
            return candidate

    roots: list[Path] = [Path.cwd(), *Path.cwd().resolve().parents]

    # 2) 이 머신에서 흔한 프로젝트 위치 (Windows 개인 개발 경로)
    desktop = Path.home() / "Desktop"
    ajou = desktop / "아주대"
    roots.append(desktop / "아주대" / "시간표사이트개발")
    if ajou.is_dir():
        roots.extend(p for p in ajou.iterdir() if p.is_dir())

    for root in roots:
        guard = root / "tools" / "pre_tool_guard.py"
        if guard.is_file() and (root / "AGENTS.md").is_file():
            return guard
    return None


def main() -> int:
    guard = find_guard()
    if guard is None:
        # 가드를 못 찾으면 작업을 막지 않음
        return 0
    root = guard.parent.parent
    os.chdir(root)
    sys.argv = [str(guard), *sys.argv[1:]]
    runpy.run_path(str(guard), run_name="__main__")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
