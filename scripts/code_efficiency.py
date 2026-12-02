"""매일 한 건만 고치는 코드 정리 (표준 라이브러리만 사용).

자동으로 고치는 것
1. 화면·서버 코드에서 가져오기만 하고 쓰지 않는 import 한 파일
2. 그게 없으면, 일정 신고 2회 숨김 기준을 두 코드에서 한 이름으로 연결

자동으로 고치지 않는 것
- 수집 결과(public/data, data), 데이터베이스 표, 수집 파서
- 파일을 지우거나 화면 구조를 나누는 일
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]

THRESHOLD_FILES = {
    "src/lib/communityStore.ts": "./availability",
    "vite.config.ts": "./src/lib/availability",
}
HIDE_RULE = re.compile(
    r"status:\s*nextReports\s*>=\s*2\s*\?\s*'HIDDEN'\s*:\s*s\.status"
)
LARGE_FILE_LINES = 800
IDENT = r"[A-Za-z_][A-Za-z0-9_]*"
SPEC_RE = re.compile(rf"^(?:type\s+)?({IDENT})(?:\s+as\s+({IDENT}))?$")
EXPORT_RE = re.compile(
    rf"^export (?:async )?(?:function|const|class|type|interface|enum) ({IDENT})",
    re.M,
)


@dataclass
class PlannedFix:
    kind: str
    subject: str
    body: str
    summary: str
    files: dict[str, str] = field(default_factory=dict)


@dataclass
class ParsedImport:
    module: str
    quote: str
    semi: bool
    type_only: bool
    multiline: bool
    trailing_newline: bool
    default: str | None = None
    namespace: str | None = None
    named: list[tuple[str, str]] = field(default_factory=list)


def is_allowed_rel(rel: str) -> bool:
    rel = rel.replace("\\", "/")
    if rel.startswith(("public/", "data/", "node_modules/", "dist/", "supabase/", "scripts/")):
        return False
    if ".." in rel.split("/"):
        return False
    if rel == "vite.config.ts":
        return True
    return rel.startswith(("src/", "api/")) and rel.endswith((".ts", ".tsx"))


def read_text(path: Path) -> tuple[str, str]:
    raw = path.read_bytes()
    newline = "\r\n" if b"\r\n" in raw else "\n"
    return raw.decode("utf-8").replace("\r\n", "\n"), newline


def write_text(path: Path, text: str, newline: str) -> None:
    if newline == "\r\n":
        text = text.replace("\n", "\r\n")
    path.write_bytes(text.encode("utf-8"))


def _import_complete(text: str) -> bool:
    stripped = text.strip()
    if re.fullmatch(r"""import\s+['"][^'"]+['"]\s*;?""", stripped):
        return True
    return re.search(r"""\bfrom\s+['"][^'"]+['"]\s*;?\s*$""", stripped) is not None


def import_spans(source: str) -> list[tuple[int, int]]:
    lines = source.splitlines(keepends=True)
    spans: list[tuple[int, int]] = []
    pos = 0
    index = 0
    while index < len(lines):
        line = lines[index]
        if line.startswith("import ") or line.startswith("import\t"):
            start = pos
            block = line
            end_index = index
            while (
                not _import_complete(block)
                and end_index + 1 < len(lines)
                and end_index + 1 - index < 40
            ):
                end_index += 1
                block += lines[end_index]
            if _import_complete(block):
                spans.append((start, start + len(block)))
                pos = start + len(block)
                index = end_index + 1
                continue
        pos += len(line)
        index += 1
    return spans


def _split_specs(inner: str) -> list[tuple[str, str]] | None:
    parts: list[str] = []
    buf: list[str] = []
    depth = 0
    for ch in inner:
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
    if buf:
        parts.append("".join(buf))
    specs: list[tuple[str, str]] = []
    for part in parts:
        raw = part.strip()
        if not raw:
            continue
        matched = SPEC_RE.fullmatch(raw)
        if not matched:
            return None
        local = matched.group(2) or matched.group(1)
        specs.append((local, raw))
    return specs


def _brace_contents(text: str) -> str | None:
    if not text.startswith("{"):
        return None
    depth = 0
    for index, ch in enumerate(text):
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[1:index]
    return None


def parse_import(block: str) -> ParsedImport | None:
    trailing_newline = block.endswith("\n")
    raw = block.strip()
    semi = raw.endswith(";")
    if semi:
        raw = raw[:-1].rstrip()
    matched = re.fullmatch(
        r"""import\s+(type\s+)?(.+?)\s+from\s+(['"])([^'"]+)\3""",
        raw,
        re.S,
    )
    if not matched:
        if re.fullmatch(r"""import\s+['"][^'"]+['"]""", raw):
            return None
        return None
    clause = matched.group(2).strip()
    parsed = ParsedImport(
        module=matched.group(4),
        quote=matched.group(3),
        semi=semi,
        type_only=bool(matched.group(1)),
        multiline="\n" in raw,
        trailing_newline=trailing_newline,
    )
    if clause.startswith("*"):
        namespace = re.fullmatch(rf"\*\s+as\s+({IDENT})", clause)
        if not namespace:
            return None
        parsed.namespace = namespace.group(1)
        return parsed
    brace_at = clause.find("{")
    if brace_at == -1:
        if not re.fullmatch(IDENT, clause):
            return None
        parsed.default = clause
        return parsed
    before = clause[:brace_at].strip().rstrip(",").strip()
    if before:
        if not re.fullmatch(IDENT, before):
            return None
        parsed.default = before
    inner = _brace_contents(clause[brace_at:])
    if inner is None:
        return None
    named = _split_specs(inner)
    if named is None:
        return None
    parsed.named = named
    return parsed


def _rebuild(parsed: ParsedImport, named: list[tuple[str, str]]) -> str:
    prefix = "import type" if parsed.type_only else "import"
    specs = [exact for _, exact in named]
    parts: list[str] = []
    if parsed.default:
        parts.append(parsed.default)
    if parsed.namespace:
        parts.append(f"* as {parsed.namespace}")
    if specs:
        if parsed.multiline:
            inner = "\n".join(f"  {spec}," for spec in specs)
            parts.append("{\n" + inner + "\n}")
        else:
            parts.append("{ " + ", ".join(specs) + " }")
    semi = ";" if parsed.semi else ""
    text = f"{prefix} {', '.join(parts)} from {parsed.quote}{parsed.module}{parsed.quote}{semi}"
    if parsed.trailing_newline:
        text += "\n"
    return text


def _body_without_imports(source: str, spans: list[tuple[int, int]]) -> str:
    parts: list[str] = []
    cursor = 0
    for start, end in spans:
        parts.append(source[cursor:start])
        cursor = end
    parts.append(source[cursor:])
    return "".join(parts)


def _used(body: str, name: str) -> bool:
    return re.search(rf"\b{re.escape(name)}\b", body) is not None


def rewrite_import(block: str, body: str) -> str | None:
    """안 쓰는 이름이 있으면 고친 문장을 반환합니다. 사이드이펙트 import는 None."""
    if re.fullmatch(r"""import\s+['"][^'"]+['"]\s*;?\s*""", block.strip()):
        return None
    parsed = parse_import(block)
    if parsed is None:
        return None
    if parsed.namespace:
        if _used(body, parsed.namespace):
            return None
        return ""
    kept_default = parsed.default if parsed.default and _used(body, parsed.default) else None
    kept_named = [(local, exact) for local, exact in parsed.named if _used(body, local)]
    if kept_default == parsed.default and len(kept_named) == len(parsed.named):
        return None
    if kept_default is None and not kept_named:
        return ""
    parsed.default = kept_default
    return _rebuild(parsed, kept_named)


def fix_unused_imports(source: str) -> str | None:
    spans = import_spans(source)
    if not spans:
        return None
    body = _body_without_imports(source, spans)
    pieces: list[str] = []
    cursor = 0
    changed = False
    for start, end in spans:
        pieces.append(source[cursor:start])
        updated = rewrite_import(source[start:end], body)
        if updated is None:
            pieces.append(source[start:end])
        else:
            changed = True
            pieces.append(updated)
        cursor = end
    pieces.append(source[cursor:])
    if not changed:
        return None
    return "".join(pieces)


def ensure_named_import(source: str, module: str, name: str) -> str:
    spans = import_spans(source)
    for start, end in spans:
        parsed = parse_import(source[start:end])
        if parsed is None or parsed.module != module or parsed.type_only or parsed.namespace:
            continue
        if parsed.default == name or any(local == name for local, _ in parsed.named):
            return source
        rebuilt = _rebuild(parsed, [*parsed.named, (name, name)])
        return source[:start] + rebuilt + source[end:]
    insert_at = spans[-1][1] if spans else 0
    line = f"import {{ {name} }} from '{module}';\n"
    return source[:insert_at] + line + source[insert_at:]


def wire_hide_threshold(source: str, module: str) -> str | None:
    if not HIDE_RULE.search(source):
        return None
    updated = HIDE_RULE.sub(
        "status: nextReports >= REPORT_HIDE_THRESHOLD ? 'HIDDEN' : s.status",
        source,
    )
    updated = ensure_named_import(updated, module, "REPORT_HIDE_THRESHOLD")
    if updated == source:
        return None
    return updated


def iter_code_files(root: Path) -> list[Path]:
    found: list[Path] = []
    for folder in ("src", "api"):
        base = root / folder
        if not base.exists():
            continue
        for path in base.rglob("*"):
            if path.is_file() and path.suffix in {".ts", ".tsx"}:
                rel = path.relative_to(root).as_posix()
                if is_allowed_rel(rel):
                    found.append(path)
    vite_config = root / "vite.config.ts"
    if vite_config.exists():
        found.append(vite_config)
    return sorted(found, key=lambda path: path.relative_to(root).as_posix())


def plan_fix(root: Path) -> PlannedFix | None:
    for path in iter_code_files(root):
        text, _newline = read_text(path)
        updated = fix_unused_imports(text)
        if updated is None:
            continue
        rel = path.relative_to(root).as_posix()
        return PlannedFix(
            kind="unused-import",
            subject="chore: 안 쓰는 import를 한 파일에서 제거",
            body="화면 동작은 그대로 두고, 가져오기만 하고 쓰지 않는 이름을 뺍니다.",
            summary=f"{rel}에서 쓰지 않는 import를 뺐습니다.",
            files={rel: updated},
        )

    wired: dict[str, str] = {}
    for rel, module in THRESHOLD_FILES.items():
        path = root / rel
        if not path.exists():
            continue
        text, _newline = read_text(path)
        updated = wire_hide_threshold(text, module)
        if updated is not None:
            wired[rel] = updated
    if not wired:
        return None
    return PlannedFix(
        kind="hide-threshold",
        subject="chore: 신고 2회 숨김 기준을 한 이름으로 연결",
        body="화면 동작은 그대로 두고, 일정을 숨기는 기준 2가 두 코드에 따로 적히지 않게 합니다.",
        summary="신고가 2번 쌓이면 일정을 숨기는 기준을 한 이름으로 연결했습니다. 기준은 그대로 2번입니다.",
        files=wired,
    )


def _line_count(path: Path) -> int:
    return len(path.read_text(encoding="utf-8").splitlines())


def _unused_exports(root: Path) -> list[str]:
    files = iter_code_files(root)
    extra = list((root / "supabase").rglob("*.ts")) if (root / "supabase").exists() else []
    blob = "\n".join(read_text(path)[0] for path in [*files, *extra] if path.is_file())
    found: list[str] = []
    for path in files:
        text, _newline = read_text(path)
        for matched in EXPORT_RE.finditer(text):
            name = matched.group(1)
            if len(re.findall(rf"\b{re.escape(name)}\b", blob)) <= 1:
                found.append(f"{path.relative_to(root).as_posix()}의 {name}")
    return found


def _prompt_text(path: Path) -> str | None:
    if not path.exists():
        return None
    text, _newline = read_text(path)
    matched = re.search(r"const TIMETABLE_PROMPT = \[(.*?)\];", text, re.S)
    return matched.group(1).strip() if matched else None


def collect_confirmations(root: Path) -> list[str]:
    notes: list[str] = []
    for path in iter_code_files(root):
        if path.suffix != ".tsx" and path.name != "App.tsx":
            continue
        count = _line_count(path)
        if count >= LARGE_FILE_LINES:
            rel = path.relative_to(root).as_posix()
            notes.append(
                f"{rel} 파일이 {count}줄입니다. 나누면 화면이 바뀔 수 있어 자동으로 고치지 않습니다."
            )

    api_parser = root / "api" / "parse-timetable-image.ts"
    edge_parser = root / "supabase" / "functions" / "parse-timetable-image" / "index.ts"
    if api_parser.exists() and edge_parser.exists():
        fn_re = re.compile(r"^(?:async )?function (\w+)", re.M)
        shared = sorted(
            set(fn_re.findall(read_text(api_parser)[0]))
            & set(fn_re.findall(read_text(edge_parser)[0]))
        )
        if shared:
            notes.append(
                "시간표 사진 읽기 서버가 두 벌입니다. 같은 함수: "
                + ", ".join(shared)
                + ". 합치면 사진으로 시간표를 가져오는 결과가 달라질 수 있어 자동으로 고치지 않습니다."
            )
        api_prompt = _prompt_text(api_parser)
        edge_prompt = _prompt_text(edge_parser)
        if api_prompt and edge_prompt and api_prompt != edge_prompt:
            notes.append(
                "사진 읽기 안내문이 두 서버에서 서로 다릅니다. 문구를 맞추면 인식 결과가 바뀔 수 있어 자동으로 고치지 않습니다."
            )

    proof = root / "api" / "verify-schedule-proof.ts"
    if proof.exists() and "function formatMin(" in read_text(proof)[0]:
        notes.append(
            "일정 증빙 검사 안의 시각 표시가 화면용 시각 표시와 따로 있습니다. 자동으로 합치지 않습니다."
        )

    schema = root / "supabase" / "schema.sql"
    if schema.exists() and "report_count + 1 >= 2" in read_text(schema)[0]:
        notes.append(
            "데이터베이스의 숨김 기준도 2회입니다. 표 구조는 자동으로 고치지 않습니다."
        )

    unused = _unused_exports(root)
    for item in unused[:8]:
        notes.append(f"선언만 된 이름: {item}. 자동으로 지우지 않습니다.")
    if len(unused) > 8:
        notes.append(f"이 밖에 선언만 된 이름이 {len(unused) - 8}개 더 있습니다.")
    return notes


def render_report(planned: PlannedFix | None, confirms: list[str], applied: bool) -> str:
    lines = ["## 오늘 자동으로 고친 것", ""]
    if applied and planned is not None:
        lines.append(f"- {planned.summary}")
        lines.append("- 화면에서 달라지는 점은 없습니다.")
        lines.append("- 고친 파일: " + ", ".join(planned.files))
    else:
        lines.append("- 없습니다.")
        if planned is not None:
            lines.append(f"- 다음으로 고칠 후보: {planned.summary}")
    lines.extend(["", "## 오늘 고치지 않은 후보", ""])
    if confirms:
        lines.extend(f"{index}. {note}" for index, note in enumerate(confirms, 1))
    else:
        lines.append("- 없습니다.")
    lines.extend(
        [
            "",
            "수집된 시간표·공지 파일과 데이터베이스 표는 자동으로 수정하지 않습니다.",
            "",
        ]
    )
    return "\n".join(lines)


def result_payload(planned: PlannedFix | None, report: str, applied: bool) -> dict[str, object]:
    return {
        "changed": applied,
        "kind": planned.kind if applied and planned else "",
        "subject": planned.subject if applied and planned else "",
        "body": planned.body if applied and planned else "",
        "files": list(planned.files) if applied and planned else [],
        "report": report,
    }


def git_changed_files(root: Path) -> list[str]:
    out = subprocess.check_output(
        ["git", "diff", "--name-only"],
        cwd=root,
        text=True,
        encoding="utf-8",
    )
    return [line.replace("\\", "/") for line in out.splitlines() if line.strip()]


def check_result_matches_diff(root: Path, result_path: Path) -> None:
    payload = json.loads(result_path.read_text(encoding="utf-8"))
    files = [str(item).replace("\\", "/") for item in payload.get("files", [])]
    for rel in files:
        if not is_allowed_rel(rel):
            raise SystemExit(f"허용되지 않은 파일입니다: {rel}")
    diff = git_changed_files(root)
    if sorted(diff) != sorted(files):
        raise SystemExit(
            "고친 파일 목록이 예상과 다릅니다. 올리지 않습니다.\n"
            f"예상: {files}\n실제: {diff}"
        )


def run(root: Path, apply_one: bool, report_path: Path | None, result_path: Path | None) -> int:
    planned = plan_fix(root)
    applied = False
    if apply_one and planned is not None:
        for rel, text in planned.files.items():
            if not is_allowed_rel(rel):
                raise SystemExit(f"허용되지 않은 파일입니다: {rel}")
            path = root / rel
            _old, newline = read_text(path)
            write_text(path, text, newline)
        applied = True
    confirms = collect_confirmations(root)
    report = render_report(planned, confirms, applied)
    payload = result_payload(planned if applied else None, report, applied)
    if report_path is not None:
        report_path.write_text(report, encoding="utf-8", newline="\n")
    if result_path is not None:
        result_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8", newline="\n")
    sys.stdout.write(report)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="안전한 코드 정리 한 건")
    parser.add_argument("--root", type=Path, default=PROJECT_ROOT)
    parser.add_argument("--apply-one", action="store_true")
    parser.add_argument("--report", type=Path)
    parser.add_argument("--result", type=Path)
    parser.add_argument("--check-result", type=Path)
    args = parser.parse_args(argv)
    root = args.root.resolve()
    if args.check_result is not None:
        check_result_matches_diff(root, args.check_result.resolve())
        return 0
    return run(root, args.apply_one, args.report, args.result)


if __name__ == "__main__":
    sys.exit(main())
