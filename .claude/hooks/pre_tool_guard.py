"""Claude Code PreToolUse 안전 훅.

.agents/hooks/pre_tool_guard.py(Antigravity용)와 같은 규칙을 Claude Code 형식으로 적용합니다.
- 비밀 환경 변수 파일(.env, .env.local 등) 수정 → 사용자 확인
- 이력 손실 위험이 있는 git 명령(reset --hard, push --force/-f, clean -f) → 사용자 확인

막지는 않고 매번 사용자에게 확인(ask)을 요청합니다. 표준 라이브러리만 사용합니다.
"""

from __future__ import annotations

import json
import os
import re
import shlex
import sys

PROTECTED_ENV_RE = re.compile(r"^\.env(\.[\w-]+)*$", re.IGNORECASE)
ALLOWED_ENV_NAMES = {".env.example", ".env.sample", ".env.template"}

SEGMENT_SPLIT_RE = re.compile(r"&&|\|\||[;|\n]")
# 값을 하나 더 받는 git 전역 옵션 (예: git -C <dir> reset --hard)
GIT_GLOBAL_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"}


def _tokens(segment: str) -> list[str]:
    try:
        return shlex.split(segment, posix=True)
    except ValueError:
        return segment.split()


def _is_destructive_git(args: list[str]) -> bool:
    """git 다음 토큰들(args)을 받아 위험한 하위 명령인지 판단합니다."""
    i = 0
    while i < len(args) and args[i].startswith("-"):
        i += 2 if args[i] in GIT_GLOBAL_OPTS_WITH_VALUE else 1
    if i >= len(args):
        return False
    sub, rest = args[i].lower(), args[i + 1 :]
    flags = [a for a in rest if a.startswith("-") and not a.startswith("--")]
    if sub == "reset":
        return "--hard" in rest
    if sub == "push":
        return (
            any(a == "--force" or a.startswith("--force-with-lease") for a in rest)
            or any("f" in a[1:] for a in flags)
            or any(a.startswith("+") for a in rest)
        )
    if sub == "clean":
        return "--force" in rest or any("f" in a[1:] for a in flags)
    return False


def has_destructive_git(command: str) -> bool:
    for segment in SEGMENT_SPLIT_RE.split(command):
        tokens = _tokens(segment)
        for idx, tok in enumerate(tokens):
            name = os.path.basename(tok.replace("\\", "/")).lower()
            if name in ("git", "git.exe") and _is_destructive_git(tokens[idx + 1 :]):
                return True
    return False

FILE_TOOLS = {"Write", "Edit", "MultiEdit", "NotebookEdit"}
SHELL_TOOLS = {"Bash", "PowerShell"}


def ask(reason: str) -> None:
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "ask",
                    "permissionDecisionReason": reason,
                }
            },
            ensure_ascii=False,
        )
    )


def is_protected_env(path: str) -> bool:
    name = os.path.basename(path.replace("\\", "/")).lower()
    return name not in ALLOWED_ENV_NAMES and bool(PROTECTED_ENV_RE.match(name))


def main() -> int:
    try:
        raw = sys.stdin.buffer.read()
        payload = json.loads(raw.decode("utf-8", errors="replace")) if raw else {}
    except Exception:
        return 0  # 입력을 읽지 못하면 아무 결정도 내리지 않음(기본 권한 흐름 유지)

    tool = payload.get("tool_name", "")
    tool_input = payload.get("tool_input") or {}

    if tool in FILE_TOOLS:
        path = str(tool_input.get("file_path") or tool_input.get("notebook_path") or "")
        if path and is_protected_env(path):
            name = os.path.basename(path.replace("\\", "/"))
            ask(f"환경 변수 비밀 파일({name}) 수정 전 사용자 확인이 필요합니다.")
            return 0

    if tool in SHELL_TOOLS:
        command = str(tool_input.get("command") or "")
        if has_destructive_git(command):
            ask("이력 손실 위험이 있는 Git 명령(reset --hard / push --force / clean -f)입니다. 실행 전 확인이 필요합니다.")
            return 0

    return 0


if __name__ == "__main__":
    sys.exit(main())
