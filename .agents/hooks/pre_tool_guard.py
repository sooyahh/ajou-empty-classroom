"""PreToolUse safety hook: require explicit user confirmation on secrets or destructive git commands."""

from __future__ import annotations

import json
import os
import re
import sys

PROTECTED_ENV_NAMES = {".env", ".env.local", ".env.production", ".env.development"}
DESTRUCTIVE_CMD_RE = re.compile(
    r"\bgit\s+(?:reset\s+--hard|push\s+(?:--force|-f)\b|clean\s+-[a-zA-Z]*f)",
    re.IGNORECASE,
)


def main() -> int:
    try:
        raw_bytes = sys.stdin.buffer.read()
        payload = json.loads(raw_bytes.decode("utf-8", errors="replace")) if raw_bytes else {}
    except Exception:
        print(json.dumps({"decision": "allow"}))
        return 0

    tool_call = payload.get("toolCall") or {}
    name = tool_call.get("name", "")
    args = tool_call.get("args") or {}

    if name in ("write_file", "edit_file"):
        target_path = str(args.get("Path", ""))
        basename = os.path.basename(target_path.replace("\\", "/")).lower()
        if basename in PROTECTED_ENV_NAMES:
            print(
                json.dumps(
                    {
                        "decision": "force_ask",
                        "reason": f"환경 변수 비밀 파일({basename}) 수정 전 사용자 확인이 필요합니다.",
                    }
                )
            )
            return 0

    if name == "run_command":
        cmd = str(args.get("CommandLine", ""))
        if DESTRUCTIVE_CMD_RE.search(cmd):
            print(
                json.dumps(
                    {
                        "decision": "force_ask",
                        "reason": "이력 손실 위험이 있는 Git 명령(reset --hard / push --force / clean -f)입니다.",
                    }
                )
            )
            return 0

    print(json.dumps({"decision": "allow"}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
