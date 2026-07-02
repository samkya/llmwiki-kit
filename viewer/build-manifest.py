#!/usr/bin/env python3
"""
build-manifest.py — emit viewer/manifest.json describing every wiki page.

Engine tool at <engine>/viewer/. The vault is the parent of the engine dir
(engine = parent of this viewer dir), or $WIKI_VAULT. Walks <vault>/wiki plus
the top-level meta pages and writes path/type/title/tags/description + a capped
body snippet for client-side search.
"""

import json
import os
import re

HERE = os.path.dirname(os.path.realpath(__file__))     # <engine>/viewer
ENGINE = os.path.dirname(HERE)                          # <engine>
VAULT = os.environ.get("WIKI_VAULT") or os.path.dirname(ENGINE)
WIKI = os.path.join(VAULT, "wiki")
OUT = os.path.join(HERE, "manifest.json")

META_PAGES = ["index.md", "log.md", "memory.md", "context.md", "CLAUDE.md"]
SNIPPET_CAP = 1500


def parse(text):
    fm, body = {}, text
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n?(.*)$", text, re.DOTALL)
    if m:
        body = m.group(2)
        for line in m.group(1).splitlines():
            if ":" in line:
                k, _, v = line.partition(":")
                fm[k.strip().lower()] = v.strip()
    return fm, body


def clean_body(body):
    body = re.sub(r"```.*?```", " ", body, flags=re.DOTALL)
    body = re.sub(r"[#>*_`\[\]()|]", " ", body)
    body = re.sub(r"\s+", " ", body).strip().lower()
    return body[:SNIPPET_CAP]


def entry(path):
    rel = os.path.relpath(path, VAULT).replace(os.sep, "/")
    with open(path, encoding="utf-8") as fh:
        text = fh.read()
    fm, body = parse(text)
    ptype = fm.get("type")
    if not ptype:
        parts = rel.split("/")
        ptype = parts[1] if parts[0] == "wiki" and len(parts) > 2 else "meta"
    return {
        "path": rel,
        "slug": os.path.basename(path)[:-3],
        "type": ptype,
        "title": fm.get("title") or os.path.basename(path)[:-3],
        "description": fm.get("description", ""),
        "tags": fm.get("tags", "").strip("[]"),
        "text": clean_body(body),
    }


def main():
    pages = []
    if os.path.isdir(WIKI):
        for root, dirs, files in os.walk(WIKI):
            dirs[:] = [d for d in dirs if not d.startswith(".")]
            for f in files:
                if f.endswith(".md") and not f.startswith("."):
                    pages.append(entry(os.path.join(root, f)))
    for name in META_PAGES:
        p = os.path.join(VAULT, name)
        if os.path.isfile(p):
            pages.append(entry(p))
    pages.sort(key=lambda e: (e["type"], e["title"].lower()))
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump({"pages": pages}, fh, ensure_ascii=False)
    print(f"manifest.json: {len(pages)} pages "
          f"({len({p['type'] for p in pages})} types) from {VAULT}")


if __name__ == "__main__":
    main()
