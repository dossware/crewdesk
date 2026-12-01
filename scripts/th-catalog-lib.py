#!/usr/bin/env python3
"""Parse and emit @openbot/i18n message modules."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MESSAGES = ROOT / "packages/i18n/src/messages"
AGGREGATORS = {"index.ts", "mobile.ts", "source.ts", "shared.ts"}


def string_end(text: str, start: int) -> int:
    quote = text[start]
    i = start + 1
    while i < len(text):
        if text[i] == "\\":
            i += 2
            continue
        if text[i] == quote:
            return i + 1
        i += 1
    raise ValueError("unterminated string")


def parse_string(text: str, start: int) -> tuple[str, int]:
    end = string_end(text, start)
    return decode_js_string(text[start:end]), end


def decode_js_string(literal: str) -> str:
    if len(literal) < 2 or literal[0] not in "'\"`" or literal[-1] != literal[0]:
        raise ValueError(f"not a string literal: {literal[:60]!r}")
    body = literal[1:-1]
    out: list[str] = []
    i = 0
    simple = {"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}
    while i < len(body):
        ch = body[i]
        if ch != "\\":
            out.append(ch)
            i += 1
            continue
        if i + 1 >= len(body):
            out.append("\\")
            break
        nxt = body[i + 1]
        if nxt in simple:
            out.append(simple[nxt])
            i += 2
        elif nxt in "'\"`\\":
            out.append(nxt)
            i += 2
        elif nxt == "x" and i + 3 < len(body):
            out.append(chr(int(body[i + 2 : i + 4], 16)))
            i += 4
        elif nxt == "u" and i + 5 < len(body):
            out.append(chr(int(body[i + 2 : i + 6], 16)))
            i += 6
        else:
            out.append(nxt)
            i += 2
    return "".join(out)


def skip_ws_and_comments(text: str, i: int) -> int:
    n = len(text)
    while i < n:
        if text[i] in " \t\r\n":
            i += 1
            continue
        if text.startswith("//", i):
            nl = text.find("\n", i)
            i = n if nl < 0 else nl + 1
            continue
        return i
    return i


def parse_value(text: str, i: int):
    i = skip_ws_and_comments(text, i)
    if text[i] in "\"'`":
        value, end = parse_string(text, i)
        return value, end
    if text[i] != "{":
        raise ValueError(f"expected value at {i}: {text[i:i+40]!r}")
    i += 1
    obj: dict[str, str] = {}
    while True:
        i = skip_ws_and_comments(text, i)
        if text[i] == "}":
            return obj, i + 1
        m = re.match(r"([A-Za-z_][A-Za-z0-9_]*)\s*:", text[i:])
        if not m:
            raise ValueError(f"expected plural field at {i}: {text[i:i+40]!r}")
        field = m.group(1)
        i += m.end()
        i = skip_ws_and_comments(text, i)
        value, i = parse_string(text, i)
        obj[field] = value
        i = skip_ws_and_comments(text, i)
        if text[i] == ",":
            i += 1
            continue
        if text[i] == "}":
            return obj, i + 1
        raise ValueError(f"expected comma or end in plural at {i}")


def parse_object_body(text: str, body_start: int) -> tuple[list[tuple[str, object]], int]:
    entries: list[tuple[str, object]] = []
    i = body_start
    while True:
        i = skip_ws_and_comments(text, i)
        if text[i] == "}":
            return entries, i
        if text[i] not in "\"'":
            raise ValueError(f"expected key at {i}: {text[i:i+40]!r}")
        key, i = parse_string(text, i)
        i = skip_ws_and_comments(text, i)
        if text[i] != ":":
            raise ValueError(f"expected colon after {key}")
        i += 1
        value, i = parse_value(text, i)
        entries.append((key, value))
        i = skip_ws_and_comments(text, i)
        if text[i] == ",":
            i += 1


def parse_module(path: Path) -> dict:
    text = path.read_text()
    define = re.search(r"export const messages = defineMessages\((['\"])([^'\"]+)\1,\s*\{", text)
    raw = re.search(r"export const messages = \{", text)
    if define:
        kind = "define"
        prefix = define.group(2)
        body_start = define.end()
        header = text[: define.start()]
    elif raw:
        kind = "raw"
        prefix = None
        body_start = raw.end()
        header = text[: raw.start()]
    else:
        return {"kind": "other", "path": str(path), "header": text, "entries": []}
    entries, _ = parse_object_body(text, body_start)
    rel = re.search(r'from "(\.\./)+message"', header)
    return {
        "kind": kind,
        "prefix": prefix,
        "header": header,
        "entries": entries,
        "path": str(path),
    }


def js_string(value: str) -> str:
    return json.dumps(value, ensure_ascii=False)


def emit_value(value: object, indent: int) -> str:
    pad = " " * indent
    if isinstance(value, str):
        rendered = js_string(value)
        if len(rendered) > 100 and " " in value:
            # keep as one string; long lines are fine enough
            return rendered
        return rendered
    assert isinstance(value, dict)
    inner = ",\n".join(f"{pad}  {k}: {js_string(v)}" for k, v in value.items())
    return "{\n" + inner + f",\n{pad}}}"


def message_module_import(rel: str) -> str:
    depth = len(Path(rel).parts)
    return "/".join([".."] * (depth + 1)) + "/message"


def en_type_import(rel: str) -> str:
    depth = len(Path(rel).parts)
    return "/".join([".."] * depth) + "/en/" + Path(rel).with_suffix("").as_posix()


def emit_module(en_mod: dict, translations: dict[str, object], rel: str) -> str:
    lines: list[str] = []
    message_import = message_module_import(rel)
    if en_mod["kind"] == "define":
        lines.append(f'import {{ defineMessages }} from "{message_import}";')
        lines.append("")
        lines.append(f'export const messages = defineMessages("{en_mod["prefix"]}", {{')
    elif en_mod["kind"] == "raw":
        lines.append(f'import type {{ PartialTranslation }} from "{message_import}";')
        lines.append(f'import type {{ messages as source }} from "{en_type_import(rel)}";')
        lines.append("")
        lines.append("export const messages = {")
    else:
        raise ValueError(f"cannot emit {rel} of kind {en_mod['kind']}")
    for key, source_value in en_mod["entries"]:
        value = translations[key] if key in translations else source_value
        lines.append(f"  {js_string(key)}: {emit_value(value, 2)},")
    if en_mod["kind"] == "define":
        if en_mod["entries"]:
            lines.append("});")
        else:
            # empty defineMessages("x", {}); already opened with {{
            lines[-1] = f'export const messages = defineMessages("{en_mod["prefix"]}", {{}});'
        lines.append("")
        return "\n".join(lines)
    lines.append("} as const satisfies PartialTranslation<typeof source>;")
    lines.append("")
    return "\n".join(lines)


def existing_th_map(rel: str) -> dict[str, object]:
    path = MESSAGES / "th" / rel
    if not path.exists():
        return {}
    mod = parse_module(path)
    if mod["kind"] == "other":
        return {}
    return dict(mod["entries"])


def write_th_module(rel: str, translations: dict[str, object]) -> None:
    en_mod = parse_module(MESSAGES / "en" / rel)
    if en_mod["kind"] == "other":
        raise ValueError(f"{rel} is not a message module")
    merged = existing_th_map(rel)
    merged.update(translations)
    missing = [key for key, _ in en_mod["entries"] if key not in merged]
    if missing:
        raise ValueError(f"{rel} is missing {len(missing)} translations, first {missing[0]}")
    path = MESSAGES / "th" / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(emit_module(en_mod, merged, rel))


def iter_en_modules() -> list[Path]:
    return [path for path in sorted((MESSAGES / "en").rglob("*.ts")) if path.name not in AGGREGATORS]


def relative_to_en(path: Path) -> str:
    return str(path.relative_to(MESSAGES / "en"))
