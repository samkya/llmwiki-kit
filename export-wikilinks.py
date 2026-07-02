#!/usr/bin/env python3
"""
export-wikilinks.py — resolve Obsidian [[wikilinks]] to portable relative
markdown links, for exporting a vault to GitHub / a static viewer / anything
that isn't Obsidian.

Engine tool. Operates on the vault it belongs to (parent of the engine dir, or
$WIKI_VAULT). By default it is a dry run (report only); with --write it emits
converted *copies* into a separate output bundle so Obsidian keeps working.

Supported forms:
    [[slug]]                -> [Title](rel/path/slug.md)
    [[slug|alias text]]     -> [alias text](rel/path/slug.md)
    [[Some Page Title]]     -> resolved via frontmatter title, then slugified
    [[#anchor]]             -> [anchor](#anchor)   (same page)
    [[slug#heading]]        -> [Title](rel/path/slug.md#heading)

Code fences and inline code are skipped, so bash `[[ -f x ]]` is never touched.

Usage:
    ./engine/export-wikilinks.py                 # dry run over wiki/
    ./engine/export-wikilinks.py --write export  # write converted copies
    ./engine/export-wikilinks.py --unresolved    # list only unresolved links
"""

import os
import re
import sys

ENGINE = os.path.dirname(os.path.realpath(__file__))
VAULT = os.environ.get("WIKI_VAULT") or os.path.dirname(ENGINE)
WIKI = os.path.join(VAULT, "wiki")

_TTY = sys.stdout.isatty()
def _c(code): return code if _TTY else ""
GREEN, YELLOW, RED, DIM, BOLD, END = (
    _c("\033[92m"), _c("\033[93m"), _c("\033[91m"),
    _c("\033[2m"), _c("\033[1m"), _c("\033[0m"),
)

WIKILINK = re.compile(r"\[\[([^\]]+)\]\]")


def slugify(text):
    text = text.strip().lower()
    text = re.sub(r"[^\w\s-]", "", text)
    text = re.sub(r"[\s_]+", "-", text)
    return text.strip("-")


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def frontmatter_title(text):
    m = re.match(r"^---\r?\n(.*?)\r?\n---", text, re.DOTALL)
    if not m:
        return None
    for line in m.group(1).splitlines():
        if line.lower().startswith("title:"):
            return line.split(":", 1)[1].strip()
    return None


def build_index():
    slug_to_path, title_to_path = {}, {}
    for root, dirs, files in os.walk(WIKI):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        for f in files:
            if not f.endswith(".md"):
                continue
            path = os.path.join(root, f)
            slug_to_path.setdefault(f[:-3], path)
            title = frontmatter_title(read(path))
            if title:
                title_to_path.setdefault(slugify(title), path)
    return slug_to_path, title_to_path


def mask_code(text):
    stash = []

    def stash_sub(m):
        stash.append(m.group(0))
        return f"\x00{len(stash) - 1}\x00"

    text = re.sub(r"```.*?```", stash_sub, text, flags=re.DOTALL)
    text = re.sub(r"`[^`\n]*`", stash_sub, text)
    return text, (lambda t: re.sub(r"\x00(\d+)\x00",
                                   lambda m: stash[int(m.group(1))], t))


def resolve(target, slug_to_path, title_to_path):
    anchor = None
    if "#" in target:
        target, anchor = target.split("#", 1)
        target, anchor = target.strip(), anchor.strip()
    if target == "":
        return None, anchor
    slug = slugify(target)
    path = (slug_to_path.get(target)
            or slug_to_path.get(slug)
            or title_to_path.get(slug))
    return path, anchor


def convert(text, src_path, slug_to_path, title_to_path, unresolved):
    masked, restore = mask_code(text)

    def repl(m):
        raw = m.group(1)
        if "|" in raw:
            target, alias = raw.split("|", 1)
            alias = alias.strip()
        else:
            target, alias = raw, None
        target = target.strip()
        path, anchor = resolve(target, slug_to_path, title_to_path)
        if path is None and anchor and target.startswith("#"):
            return f"[{alias or anchor}](#{slugify(anchor)})"
        if path is None:
            unresolved.append((os.path.relpath(src_path, VAULT), raw))
            return m.group(0)
        rel = os.path.relpath(path, os.path.dirname(src_path))
        if anchor:
            rel += "#" + slugify(anchor)
        label = alias or frontmatter_title(read(path)) or target
        return f"[{label}]({rel})"

    return restore(WIKILINK.sub(repl, masked))


def main(argv):
    write_dir = None
    if "--write" in argv:
        i = argv.index("--write")
        if i + 1 >= len(argv):
            print(f"{RED}--write requires an output directory{END}", file=sys.stderr)
            return 1
        write_dir = os.path.abspath(argv[i + 1])
    only_unresolved = "--unresolved" in argv

    if not os.path.isdir(WIKI):
        print(f"{RED}No wiki/ found at {WIKI}{END}", file=sys.stderr)
        return 1

    slug_to_path, title_to_path = build_index()
    unresolved, total_links, written = [], 0, 0

    md_files = []
    for root, dirs, files in os.walk(WIKI):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        md_files += [os.path.join(root, f) for f in files if f.endswith(".md")]

    for path in md_files:
        text = read(path)
        total_links += len(WIKILINK.findall(mask_code(text)[0]))
        converted = convert(text, path, slug_to_path, title_to_path, unresolved)
        if write_dir:
            out = os.path.join(write_dir, os.path.relpath(path, VAULT))
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, "w", encoding="utf-8") as fh:
                fh.write(converted)
            written += 1

    resolved = total_links - len(unresolved)
    if not only_unresolved:
        print(f"{BOLD}Wiki pages:{END} {len(md_files)}   "
              f"{BOLD}wikilinks:{END} {total_links}   "
              f"{GREEN}resolved: {resolved}{END}   "
              f"{RED if unresolved else DIM}unresolved: {len(unresolved)}{END}")
    if unresolved:
        print(f"\n{YELLOW}Unresolved wikilinks (left untouched):{END}")
        for src, raw in sorted(set(unresolved)):
            print(f"  {DIM}{src}:{END} [[{raw}]]")
    if write_dir:
        print(f"\n{GREEN}Wrote {written} converted page(s) to "
              f"{os.path.relpath(write_dir, VAULT)}/{END}")
        print(f"{DIM}(source vault untouched; Obsidian wikilinks preserved){END}")
    elif not only_unresolved:
        print(f"\n{DIM}Dry run — no files written. Use --write <dir> to emit copies.{END}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
