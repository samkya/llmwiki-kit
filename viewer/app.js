/* Research Wiki viewer — offline SPA. Reads /viewer/manifest.json, renders
   markdown with the vendored `marked`, resolves [[wikilinks]] to in-app routes,
   groups the sidebar by page type, and filters client-side. No network calls. */

// Keys match the singular frontmatter `type:` values emitted into manifest.json.
const TYPE_ORDER = ["entity", "concept", "project", "decision",
                    "pattern", "synthesis", "comparison",
                    "meta", "index", "log", "memory", "context"];
const TYPE_LABEL = {
  entity: "Entities", concept: "Concepts", project: "Projects",
  decision: "Decisions", pattern: "Patterns", synthesis: "Synthesis",
  comparison: "Comparisons", meta: "Meta", index: "Meta", log: "Meta",
  memory: "Meta", context: "Meta",
};

let PAGES = [];
const bySlug = new Map();   // slug -> page (first wins)
const byTitle = new Map();  // slugified title -> page

const $ = (s) => document.querySelector(s);
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const slugify = (s) => s.trim().toLowerCase().replace(/[^\w\s-]/g, "").replace(/[\s_]+/g, "-").replace(/^-+|-+$/g, "");
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- boot -----------------------------------------------------------------
async function boot() {
  try {
    const res = await fetch("manifest.json", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    PAGES = (await res.json()).pages;
  } catch (e) {
    $("#content").innerHTML =
      `<div class="err"><h2>Could not load manifest.json</h2>
       <p>Run the viewer through the <code>serve</code> script (it builds the manifest and
       starts a local server). Opening <code>index.html</code> directly via <code>file://</code>
       won't work — browsers block local fetches.</p>
       <p><code>./serve</code> from the vault root, then open the printed URL.</p></div>`;
    return;
  }

  for (const p of PAGES) {
    if (!bySlug.has(p.slug)) bySlug.set(p.slug, p);
    const t = slugify(p.title);
    if (t && !byTitle.has(t)) byTitle.set(t, p);
  }

  buildNav();
  $("#stats").textContent = `${PAGES.length} pages`;
  window.addEventListener("hashchange", route);
  route();
}

// ---- sidebar --------------------------------------------------------------
function buildNav() {
  const groups = {};
  for (const p of PAGES) {
    const label = TYPE_LABEL[p.type] || p.type;
    (groups[label] ||= []).push(p);
  }
  const order = [...new Set(TYPE_ORDER.map((t) => TYPE_LABEL[t] || t))];
  const nav = $("#nav");
  nav.innerHTML = "";
  for (const label of order) {
    const items = groups[label];
    if (!items) continue;
    const sec = el("div", "nav-group");
    sec.appendChild(el("div", "nav-title", `${esc(label)} <span class="count">${items.length}</span>`));
    for (const p of items) {
      const a = el("a", "nav-link", esc(p.title));
      a.href = "#" + p.path;
      a.dataset.path = p.path;
      sec.appendChild(a);
    }
    nav.appendChild(sec);
  }
}

function markActive() {
  const path = location.hash.slice(1);
  document.querySelectorAll(".nav-link").forEach((a) =>
    a.classList.toggle("active", a.dataset.path === path));
}

// ---- wikilink resolution --------------------------------------------------
// Convert [[target]] / [[target|alias]] / [[#anchor]] to app routes, skipping code.
function resolveWikilinks(md) {
  const stash = [];
  md = md.replace(/```[\s\S]*?```/g, (m) => `\x00${stash.push(m) - 1}\x00`)
         .replace(/`[^`\n]*`/g, (m) => `\x00${stash.push(m) - 1}\x00`);

  md = md.replace(/\[\[([^\]]+)\]\]/g, (whole, raw) => {
    let [target, alias] = raw.split("|");
    target = target.trim();
    let anchor = null;
    if (target.startsWith("#")) return `[${(alias || target.slice(1)).trim()}](#${slugify(target.slice(1))})`;
    if (target.includes("#")) { [target, anchor] = target.split("#"); }
    const page = bySlug.get(target.trim()) || byTitle.get(slugify(target));
    if (!page) return `<span class="dead" title="unresolved wikilink">${esc(alias ? alias.trim() : target)}</span>`;
    const href = "#" + page.path + (anchor ? "#" + slugify(anchor) : "");
    return `[${(alias ? alias.trim() : page.title)}](${href})`;
  });

  return md.replace(/\x00(\d+)\x00/g, (_, i) => stash[+i]);
}

function frontmatterSplit(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return [{}, text];
  const fm = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) fm[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return [fm, m[2]];
}

// ---- router ---------------------------------------------------------------
async function route() {
  const path = location.hash.slice(1);
  if (!path) { location.hash = "index.md"; return; }

  // in-page anchor on current doc
  if (path.startsWith("#")) { document.getElementById(path.slice(1))?.scrollIntoView(); return; }

  markActive();
  const content = $("#content");
  content.innerHTML = `<div class="loading">Loading ${esc(path)}…</div>`;
  try {
    // Absolute from the serve root (the vault root), independent of how deep
    // the engine viewer is mounted (e.g. /engine/viewer/).
    const res = await fetch("/" + path, { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    const raw = await res.text();
    const [fm, body] = frontmatterSplit(raw);
    const html = marked.parse(resolveWikilinks(body));
    content.innerHTML = "";
    content.appendChild(renderMeta(path, fm));
    const art = el("div", "doc", html);
    rewriteLinks(art, path);
    content.appendChild(art);
    content.scrollTop = 0;
    $("#main").scrollTop = 0;
    setCrumb(path, fm);
  } catch (e) {
    content.innerHTML = `<div class="err"><h2>404 — ${esc(path)}</h2><p>Page not found.</p></div>`;
  }
}

function renderMeta(path, fm) {
  const wrap = el("div", "meta");
  const bits = [];
  if (fm.type) bits.push(`<span class="pill">${esc(fm.type)}</span>`);
  if (fm.updated) bits.push(`<span class="dim">updated ${esc(fm.updated)}</span>`);
  if (fm.tags) bits.push(`<span class="dim">${esc(fm.tags.replace(/[\[\]]/g, ""))}</span>`);
  wrap.innerHTML = `<h1>${esc(fm.title || path.split("/").pop().replace(/\.md$/, ""))}</h1>
                    <div class="meta-row">${bits.join("")}</div>`;
  return wrap;
}

function setCrumb(path, fm) {
  const parts = path.split("/");
  $("#crumb").textContent = parts.length > 1 ? `${parts.slice(0, -1).join(" / ")} /` : "";
}

// Relative source citations like ../raw/foo.md should open in a new tab (not routed);
// intra-wiki links we produced are already hash routes.
function rewriteLinks(scope, curPath) {
  scope.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href");
    if (href.startsWith("#") || href.startsWith("http") || href.startsWith("mailto:")) return;
    // resolve relative-to-current-doc markdown links into hash routes when they land in the vault
    const dir = curPath.split("/").slice(0, -1).join("/");
    const resolved = normalize(dir + "/" + href);
    if (resolved.endsWith(".md")) { a.setAttribute("href", "#" + resolved); }
    else { a.setAttribute("href", "/" + resolved); a.target = "_blank"; }
  });
}

function normalize(p) {
  const out = [];
  for (const seg of p.split("/")) {
    if (seg === "." || seg === "") continue;
    if (seg === "..") out.pop(); else out.push(seg);
  }
  return out.join("/");
}

// ---- filter / search ------------------------------------------------------
const filter = $("#filter");
const results = $("#results");
filter.addEventListener("input", () => {
  const q = filter.value.trim().toLowerCase();
  if (!q) { results.hidden = true; $("#nav").hidden = false; return; }
  const hits = PAGES.map((p) => {
    let score = 0;
    if (p.title.toLowerCase().includes(q)) score += 10;
    if (p.slug.includes(q)) score += 8;
    if (p.tags.toLowerCase().includes(q)) score += 5;
    if (p.description.toLowerCase().includes(q)) score += 3;
    if (p.text.includes(q)) score += 1;
    return { p, score };
  }).filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, 40);

  results.innerHTML = hits.length
    ? hits.map(({ p }) =>
        `<a class="res" href="#${p.path}"><span class="rt">${esc(p.title)}</span>
         <span class="rtype">${esc(p.type)}</span></a>`).join("")
    : `<div class="no-res">No matches</div>`;
  results.hidden = false;
  $("#nav").hidden = true;
});

// ---- keyboard + theme -----------------------------------------------------
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== filter) { e.preventDefault(); filter.focus(); }
  if (e.key === "Escape") { filter.value = ""; filter.dispatchEvent(new Event("input")); filter.blur(); }
});

const THEME_KEY = "wiki-theme";
function applyTheme(t) { document.body.dataset.theme = t; localStorage.setItem(THEME_KEY, t); }
$("#theme").addEventListener("click", () =>
  applyTheme(document.body.dataset.theme === "light" ? "dark" : "light"));
applyTheme(localStorage.getItem(THEME_KEY) || "dark");

boot();
