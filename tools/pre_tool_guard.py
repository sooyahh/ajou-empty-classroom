"""통합 PreToolUse 안전 가드 (Antigravity / Claude Code / Codex / Grok Build 공용).

- 비밀 환경 변수 파일(.env, .env.local 등, .env.example 제외) 수정 → 사용자 확인
- 이력 손실 위험이 있는 git 명령(reset --hard, push --force/-f/+refspec, clean -f) → 사용자 확인

표준 라이브러리만 사용합니다.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shlex
import sys
from typing import Any

PROTECTED_ENV_RE = re.compile(r"^\.env(\.[\w-]+)*$", re.IGNORECASE)
ALLOWED_ENV_NAMES = {".env.example", ".env.sample", ".env.template"}

SEGMENT_SPLIT_RE = re.compile(r"&&|\|\||[;|\n]")
# 값을 하나 더 받는 git 전역 옵션 (예: git -C <dir> reset --hard)
GIT_GLOBAL_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"}

ANTIGRAVITY_FILE_TOOLS = {"write_file", "edit_file"}
ANTIGRAVITY_SHELL_TOOLS = {"run_command"}

CLAUDE_FILE_TOOLS = {"write", "edit", "multiedit", "notebookedit"}
CLAUDE_SHELL_TOOLS = {"bash", "powershell", "shell", "sh", "cmd"}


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


def is_protected_env(path: str) -> bool:
    name = os.path.basename(path.replace("\\", "/")).lower()
    return name not in ALLOWED_ENV_NAMES and bool(PROTECTED_ENV_RE.match(name))


def check_antigravity(payload: dict[str, Any]) -> str | None:
    tool_call = payload.get("toolCall") or {}
    name = str(tool_call.get("name", ""))
    args = tool_call.get("args") or {}

    if name in ANTIGRAVITY_FILE_TOOLS:
        target_path = str(args.get("Path") or "")
        if target_path and is_protected_env(target_path):
            basename = os.path.basename(target_path.replace("\\", "/"))
            return f"환경 변수 비밀 파일({basename}) 수정 전 사용자 확인이 필요합니다."

    if name in ANTIGRAVITY_SHELL_TOOLS:
        cmd = str(args.get("CommandLine") or "")
        if cmd and has_destructive_git(cmd):
            return "이력 손실 위험이 있는 Git 명령(reset --hard / push --force / clean -f)입니다."

    return None


def check_claude(payload: dict[str, Any]) -> str | None:
    tool = str(payload.get("tool_name") or "").lower()
    tool_input = payload.get("tool_input") or {}

    if tool in CLAUDE_FILE_TOOLS:
        path = str(
            tool_input.get("file_path")
            or tool_input.get("notebook_path")
            or tool_input.get("path")
            or ""
        )
        if path and is_protected_env(path):
            basename = os.path.basename(path.replace("\\", "/"))
            return f"환경 변수 비밀 파일({basename}) 수정 전 사용자 확인이 필요합니다."

    if tool in CLAUDE_SHELL_TOOLS:
        command = str(tool_input.get("command") or tool_input.get("cmd") or "")
        if command and has_destructive_git(command):
            return (
                "이력 손실 위험이 있는 Git 명령(reset --hard / push --force / clean -f)입니다. "
                "실행 전 확인이 필요합니다."
            )

    return None


def main() -> int:
    ap = argparse.ArgumentParser(description="PreToolUse safety guard")
    ap.add_argument(
        "--format",
        choices=["auto", "antigravity", "claude"],
        default="auto",
        help="Hook payload/output format",
    )
    args = ap.parse_args()

    try:
        raw = sys.stdin.buffer.read()
        payload = json.loads(raw.decode("utf-8", errors="replace")) if raw else {}
        if not isinstance(payload, dict):
            payload = {}
    except Exception:
        if args.format == "antigravity":
            print(json.dumps({"decision": "allow"}))
        return 0

    fmt = args.format
    if fmt == "auto":
        fmt = "antigravity" if "toolCall" in payload else "claude"

    if fmt == "antigravity":
        reason = check_antigravity(payload)
        if reason:
            print(json.dumps({"decision": "force_ask", "reason": reason}))
        else:
            print(json.dumps({"decision": "allow"}))
        return 0

    reason = check_claude(payload)
    if reason:
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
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
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
