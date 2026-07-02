# {{NAME}} — LLM Wiki Schema

This is an LLM-maintained knowledge wiki. The LLM writes and maintains all wiki
pages. The human curates sources, directs analysis, and asks the right questions.

The tooling lives in `engine/` (the shared `llmwiki-kit`, mounted as a git
submodule). Update it with `git submodule update --remote engine`.

## Architecture

```
engine/           # Shared llmwiki-kit (submodule): viewer, search, tooling
raw/              # Immutable source documents (human-managed)
  claude-desktop/ # Exported Claude Desktop conversations
  claude-code/    # Extracted Claude Code session logs
  artifacts/      # Research docs, PRDs, code artifacts
  web-clips/      # Articles, papers clipped from the web
  assets/         # Images, PDFs, other binary files
wiki/             # LLM-generated and maintained pages
  entities/       # People, products, organizations, services
  concepts/       # Technical concepts, patterns, mental models
  projects/       # Per-project knowledge summaries
  decisions/      # Architectural decisions, trade-offs, ADRs
  patterns/       # Recurring solutions, workflows, anti-patterns
  synthesis/      # Cross-cutting analysis, theses, insights
  comparisons/    # Side-by-side evaluations, trade-off tables
  .templates/     # Page templates (not wiki content)
index.md          # Master index of all wiki pages (LLM-maintained)
log.md            # Chronological activity log (append-only)
memory.md         # Durable cross-session agent knowledge (curated, prunable)
context.md        # Active session state / handoff scratchpad (overwrite freely)
CLAUDE.md         # This file — wiki schema and conventions
```

## Tooling (from the engine)

```
./engine/search <query> [--type T] [--raw|--all] [--files]   # fast discovery
./engine/serve [port]                                        # offline browser viewer
./engine/export-wikilinks.py [--write <dir>]                 # portable-link export + lint
```

## Reading the wiki

- **In Obsidian** — open this folder as a vault; `[[wikilinks]]` and graph work natively.
- **In a browser (no Obsidian)** — `./engine/serve`, open the printed URL. Fully offline.
- **Exporting elsewhere** — `./engine/export-wikilinks.py --write <dir>` emits copies with
  portable `[text](path.md)` links; the source vault keeps its `[[wikilinks]]`.

## Page Conventions

### Frontmatter
Every wiki page MUST have YAML frontmatter:

```yaml
---
title: Page Title
type: entity | concept | project | decision | pattern | synthesis | comparison
created: YYYY-MM-DD
updated: YYYY-MM-DD
sources: [raw/claude-desktop/filename.md, ...]
description: One-line hook (reused as the index.md entry).
tags: [tag1, tag2]
---
```

### Linking
- Use `[[wiki-links]]` for cross-references between wiki pages (Obsidian-local).
- Use relative paths `[text](../raw/source.md)` for source citations.
- Every claim derived from a source should cite it inline.

### Naming
- Filenames: lowercase-kebab-case.md
- One concept/entity per page — split if a page covers multiple topics

## Operations

### Session Start / End
- **Start:** read `context.md` (what's in flight) and skim `memory.md` (durable knowledge).
- **End:** update `context.md`, promote durable facts into `memory.md`, prune both.

### Ingest Workflow
When the human adds new sources to `raw/`:
1. Read the source document fully
2. Discuss key takeaways with the human
3. Create or update a summary in the appropriate wiki/ subdirectory
4. Update relevant entity and concept pages across the wiki
5. Add cross-references ([[wiki-links]]) to connected pages
6. Update `index.md` with new/modified pages
7. Append an entry to `log.md`

A single source may touch 5–15 wiki pages. Prefer updating existing pages over
creating new ones when the topic is already covered.

### Query Workflow
1. `./engine/search` (or read `index.md`) to find relevant pages
2. Read those pages and synthesize an answer
3. If the answer produces valuable new insight, file it as a new wiki page
4. Update `index.md` and `log.md` if new pages were created

### Lint Workflow
Periodically health-check the wiki: contradictions, stale claims, orphan pages,
missing concept pages, missing cross-references, dangling `[[wikilinks]]`
(`./engine/export-wikilinks.py` dry run lists them).

### Log Format
`log.md` is append-only. Every entry MUST use the machine-parseable header:

```
## [YYYY-MM-DD] operation | short description
- bullet details (pages created/updated, counts, key insight)
```

Keep `operation` a single lowercase token (`ingest`, `distill`, `research`,
`schema`, `cleanup`, `lint`, `tooling`, ...) so entries stay greppable.
