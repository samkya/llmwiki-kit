# llmwiki-kit

The reusable engine behind a [Karpathy-style](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f),
LLM-maintained knowledge wiki: an offline browser viewer, a search CLI, a
portable-link exporter, and a bootstrap that stamps out new wiki instances.
Content lives in each wiki repo; this kit holds only the tooling and conventions,
so improvements propagate to every wiki via a submodule bump.

Zero runtime dependencies — everything is Python stdlib plus a single vendored,
offline JavaScript markdown parser. No build step, no CDN, no network calls.

## Layout

```
search               # stdlib CLI: search a vault's wiki/ (filename/title/tags/body)
serve                # build manifest + serve the offline viewer locally
export-wikilinks.py  # resolve [[wikilinks]] -> portable [text](path.md) copies (+ lint)
new-wiki             # bootstrap a new wiki instance that consumes this engine
viewer/              # offline SPA reader (vendored marked, no CDN/network)
  index.html  app.js  style.css  build-manifest.py  vendor/marked.min.js
templates/           # seed pages for `new-wiki`
  CLAUDE.md  index.md  log.md  memory.md  context.md  page/*.md
```

## How a wiki uses the engine

Each wiki repo mounts the engine at `engine/` (a git submodule) and invokes:

```
./engine/serve              # read the wiki in a browser, fully offline
./engine/search <query>     # fast discovery across the wiki
./engine/export-wikilinks.py --write export   # portable export / dangling-link lint
```

Tools resolve the vault as the **parent of the engine directory** (override with
`$WIKI_VAULT`). So the same engine works for any wiki that mounts it at `engine/`.

## Create a new wiki

```
./new-wiki ~/dev/my-wiki --name "My Knowledge Wiki" \
  --engine https://github.com/samkya/llmwiki-kit.git
cd ~/dev/my-wiki
./engine/serve
```

Without `--engine`, `new-wiki` derives the URL from this kit's `origin` remote;
if there is none it copies the kit in and tells you how to convert it to a
submodule later.

## Update the engine everywhere

```
git submodule update --remote engine     # in any wiki, pull the latest engine
```

## The wiki schema

The canonical page schema and agent operating conventions live in
[`templates/CLAUDE.md`](templates/CLAUDE.md) — every new wiki is seeded with a
copy. See it for frontmatter, linking, naming, and the ingest/query/lint/log
workflows.

## Design notes

- **Offline by default.** The viewer vendors its markdown parser and makes no
  network calls — safe for private, offline vaults.
- **Content/engine separation.** Content commits stay in the wiki repo; tooling
  commits stay here. A wiki can be read three ways: Obsidian, the browser viewer,
  or an exported portable-markdown bundle.

## Credits

- Design pattern: [Andrej Karpathy's LLM Wiki](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f).
- Markdown rendering: [marked](https://github.com/markedjs/marked) (MIT), vendored
  offline in `viewer/vendor/`.

## License

MIT — see [LICENSE](LICENSE).
