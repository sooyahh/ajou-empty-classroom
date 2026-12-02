"""Cursor 프로젝트 훅 엔트리.

- beforeShellExecution: 위험한 git 명령 확인
- preToolUse / beforeReadFile: .env 비밀 파일 확인

`__file__` 기준으로 프로젝트 루트를 찾으므로 cwd와 무관하게 동작합니다.
표준 라이브러리만 사용합니다.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
os.chdir(ROOT)

from pre_tool_guard import has_destructive_git, is_protected_env  # noqa: E402

DESTRUCTIVE_GIT_MSG = (
    "이력 손실 위험이 있는 Git 명령(reset --hard / push --force / clean -f)입니다. "
    "실행 전 확인이 필요합니다."
)


def _env_msg(path: str) -> str:
    basename = os.path.basename(path.replace("\\", "/"))
    return f"환경 변수 비밀 파일({basename}) 접근·수정 전 사용자 확인이 필요합니다."


def _tool_name(payload: dict[str, Any]) -> str:
    return str(
        payload.get("tool_name")
        or payload.get("toolName")
        or payload.get("tool")
        or ""
    ).lower()


def _tool_input(payload: dict[str, Any]) -> dict[str, Any]:
    value = payload.get("tool_input") or payload.get("input") or payload.get("args") or {}
    return value if isinstance(value, dict) else {}


def check(payload: dict[str, Any]) -> str | None:
    command = str(payload.get("command") or "")
    if command and has_destructive_git(command):
        return DESTRUCTIVE_GIT_MSG

    for key in ("file_path", "filePath", "path", "notebook_path"):
        path = str(payload.get(key) or "")
        if path and is_protected_env(path):
            return _env_msg(path)

    tool = _tool_name(payload)
    tool_input = _tool_input(payload)

    if tool in {"write", "edit", "multiedit", "notebookedit", "tabwrite", "tabedit"}:
        path = str(
            tool_input.get("file_path")
            or tool_input.get("notebook_path")
            or tool_input.get("path")
            or ""
        )
        if path and is_protected_env(path):
            return _env_msg(path)

    if tool in {"shell", "bash", "powershell", "sh", "cmd"}:
        cmd = str(tool_input.get("command") or tool_input.get("cmd") or "")
        if cmd and has_destructive_git(cmd):
            return DESTRUCTIVE_GIT_MSG

    if tool in {"read", "tabread"}:
        path = str(tool_input.get("file_path") or tool_input.get("path") or "")
        if path and is_protected_env(path):
            return _env_msg(path)

    return None


def main() -> int:
    try:
        raw = sys.stdin.buffer.read()
        payload = json.loads(raw.decode("utf-8", errors="replace")) if raw else {}
        if not isinstance(payload, dict):
            payload = {}
    except Exception:
        print(json.dumps({"permission": "allow"}))
        return 0

    reason = check(payload)
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

    if reason:
        print(
            json.dumps(
                {
                    "permission": "ask",
                    "user_message": reason,
                    "agent_message": reason,
                },
                ensure_ascii=False,
            )
        )
    else:
        print(json.dumps({"permission": "allow"}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
