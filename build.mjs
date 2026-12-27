// Builds the site into dist/: the landing page, the installer synced from
// Haxo-Agent main, and the docs pages rendered from Haxo-Agent's docs/ — so
// both can never drift from the source of truth.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { marked } from "marked";

const RAW = "https://raw.githubusercontent.com/Haxford/Haxo-Agent/main";
const LATEST = "https://api.github.com/repos/Haxford/Haxo-Agent/releases/latest";

const GROUPS = [
  ["Get started", [
    ["quickstart", "Quickstart"],
  ]],
  ["Using haxo", [
    ["usage", "CLI and keyboard"],
    ["commands", "Commands"],
    ["sessions", "Sessions"],
    ["troubleshooting", "Troubleshooting"],
  ]],
  ["Setting up a project", [
    ["providers", "Providers"],
    ["configuration", "Configuration"],
    ["environment-variables", "Environment variables"],
    ["tools", "Tools"],
    ["extending", "Skills and extensions"],
    ["permissions", "Permissions"],
    ["security", "Security and network access"],
  ]],
  ["Internals", [
    ["architecture", "Architecture"],
    ["session-format", "Session format"],
    ["development/testing", "Testing"],
    ["development/security-audit", "Security audit"],
  ]],
];
const ALL = GROUPS.flatMap(([, pages]) => pages);

async function fetchText(url, tries = 4) {
  for (let i = 1; i <= tries; i++) {
    const res = await fetch(url, { headers: { "user-agent": "haxo-site build" } });
    if (res.ok) return res.text();
    if (i === tries) throw new Error(`${res.status} ${url}`);
    // raw.githubusercontent throws transient 404s after pushes and occasional
    // 5xx; wait it out instead of failing the deploy.
    await new Promise((r) => setTimeout(r, i * 5000));
  }
  throw new Error("unreachable");
}

const GITHUB = "https://github.com/Haxford/Haxo-Agent";
const DOCS_ROOTS = new Set(ALL.map(([s]) => s.split("/")[0]));

// Rewrite relative markdown links: pages under docs/ become /docs/ URLs,
// repo files fall back to GitHub so no link ever 404s.
function relink(slug, html) {
  return html.replace(/\]\(([^)#\s]+)(#[^)\s]*)?\)/g, (m, href, hash = "") => {
    if (/^(https?:|mailto:|\/|#)/.test(href)) return m;
    const base = slug ? `file:///docs/${slug}` : "file:///docs/";
    let p = decodeURIComponent(new URL(href, base).pathname).replace(/^\//, "");
    if (p.startsWith("docs/")) p = p.slice(5);
    if (p === "README.md") {
      // Anchors into the old README land on their new homes.
      if (hash === "#first-run") return "](/docs/quickstart/)";
      if (hash === "#documentation") return "](/docs/)";
      return `](/${hash})`;
    }
    const clean = p.replace(/\.md$/, "");
    if (p.endsWith(".md") && DOCS_ROOTS.has(clean.split("/")[0])) return `](/docs/${clean}/${hash})`;
    if (/\.(svg|png|jpg|gif)$/.test(p)) return `](${RAW}/docs/${p})`;
    return `](${GITHUB}/blob/main/${p}${hash})`;
  });
}

function page(slug, title, body) {
  const nav = GROUPS.map(([group, pages]) => `
    <p class="group">${group}</p>
    ${pages.map(([s, label]) => `<a ${s === slug ? 'class="here" href="#"' : `href="/docs/${s}/"`}>${label}</a>`).join("\n")}
  `).join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · haxo docs</title>
  <link rel="icon" type="image/svg+xml" href="/logo.svg">
  <script>
    (function () {
      var t = localStorage.getItem("haxo-theme")
        || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
      document.documentElement.dataset.theme = t;
    })();
  </script>
  <link rel="apple-touch-icon" href="/logo.svg">
  <style>
    :root { --bg:#0d1117; --fg:#e6edf3; --muted:#8b949e; --border:#30363d; --accent:#7ee787; --card:#161b22; }
    :root[data-theme="light"] { --bg:#ffffff; --fg:#1f2328; --muted:#59636e; --border:#d1d9e0; --accent:#0f5c2e; --card:#f6f8fa; }
    @keyframes blink { 50% { opacity: 0; } }
    .brand .bar-cursor { animation: blink 1.1s steps(1) infinite; }
    @media (prefers-reduced-motion: reduce) { .brand .bar-cursor { animation: none; } }
    a, button { transition: color .18s ease, border-color .18s ease; }
    .theme { background:transparent; border:1px solid var(--border); border-radius:6px; width:30px; height:26px; cursor:pointer; color:var(--muted); display:inline-flex; align-items:center; justify-content:center; padding:0; margin-left:22px; }
    .theme:hover { color:var(--fg); border-color:var(--muted); }
    .theme svg { width:14px; height:14px; }
    :root[data-theme="dark"] .sun { display:none; }
    :root[data-theme="light"] .moon { display:none; }
    * { box-sizing: border-box; }
    body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; }
    a { color: var(--accent); }
    nav.top { display:flex; justify-content:space-between; align-items:center; max-width:1000px; margin:0 auto; padding:18px 24px; font:14px/1.5 ui-monospace,"SF Mono",Menlo,monospace; }
    nav.top .brand { color:var(--fg); font-weight:600; text-decoration:none; display:inline-flex; align-items:center; gap:8px; }
    nav.top .links a { color:var(--muted); text-decoration:none; margin-left:20px; }
    nav.top .links a:hover { color:var(--fg); }
    .ver { border:1px solid var(--border); border-radius:99px; padding:1px 9px; font-size:12px; }
    .ver:hover { color:var(--fg) !important; }
    .wrap { max-width:1000px; margin:0 auto; padding:24px; display:grid; grid-template-columns:220px 1fr; gap:40px; }
    aside { font:13px/1.5 ui-monospace,"SF Mono",Menlo,monospace; position:sticky; top:24px; align-self:start; }
    aside .group { color:var(--muted); text-transform:uppercase; letter-spacing:.08em; font-size:11px; margin:18px 0 6px; }
    aside a { display:block; color:var(--muted); text-decoration:none; padding:3px 0; }
    aside a:hover { color:var(--fg); }
    aside a.here { color:var(--accent); }
    article { min-width:0; }
    article h1 { font-size:1.9rem; letter-spacing:-0.02em; margin-top:0; }
    article h2 { border-bottom:1px solid var(--border); padding-bottom:6px; margin-top:2.2em; }
    article table { border-collapse:collapse; width:100%; margin:1em 0; }
    article th, article td { border:1px solid var(--border); padding:6px 12px; text-align:left; font-size:0.92em; }
    article th { background:var(--card); }
    article code { background:var(--card); border:1px solid var(--border); border-radius:4px; padding:1px 6px; font-size:0.9em; font-family:ui-monospace,"SF Mono",Menlo,monospace; }
    article pre { background:var(--card); border:1px solid var(--border); border-radius:8px; padding:14px 16px; overflow-x:auto; }
    article pre code { border:none; padding:0; background:none; }
    article blockquote { border-left:3px solid var(--accent); margin:1em 0; padding:2px 18px; color:var(--muted); }
    footer { max-width:1000px; margin:40px auto 0; padding:24px; border-top:1px solid var(--border); color:var(--muted); font-size:0.85rem; }
    @media (max-width: 760px) { .wrap { grid-template-columns:1fr; } aside { position:static; } }
    @media (max-width: 640px) {
      .wrap { padding: 16px 18px; }
      nav.top { padding: 14px 18px; }
      article h1 { font-size: 1.5rem; }
      article table { display: block; overflow-x: auto; }
      .ver { display: none; }
    }
  </style>
</head>
<body>
  <nav class="top">
    <a class="brand" href="/" aria-label="haxo home" style="font-size:16px"><svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#0d1117"/><rect x="1.5" y="1.5" width="61" height="61" rx="12.5" fill="none" stroke="#30363d" stroke-width="2"/><polyline points="20,19 34,32 20,45" fill="none" stroke="#7ee787" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><rect x="41" y="26" width="9" height="13" fill="#e6edf3"/></svg> haxo<span class="bar-cursor" style="color:var(--accent)">▌</span></a> <a class="ver" href="https://github.com/Haxford/Haxo-Agent/releases/latest">__VERSION__</a>
    <div class="links">
      <a href="/docs/">Docs</a>
      <a href="https://github.com/Haxford/Haxo-Agent">GitHub</a>
      <button class="theme" id="theme" type="button" aria-label="Toggle color theme">
        <svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>
        <svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
      </button>
    </div>
    <script>
      document.getElementById("theme").addEventListener("click", function () {
        var next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
        document.documentElement.dataset.theme = next;
        localStorage.setItem("haxo-theme", next);
      });
    </script>
  </nav>
  <div class="wrap">
    <aside>${nav}</aside>
    <article>
    ${body}
    </article>
  </div>
  <footer>Haxo is free software under the MIT license. <a href="https://github.com/Haxford/Haxo-Agent">Source on GitHub</a>.</footer>
</body>
</html>`;
}

const dist = "dist";
// Stale files from previous builds must not ship: a page deleted from the
// source repo would otherwise live forever in the artifact.
await rm(dist, { recursive: true, force: true });
await mkdir(`${dist}/docs`, { recursive: true });

// Version badge: the latest release tag, baked in at build time.
let version = "v0.2.0";
try {
  version = JSON.parse(await fetchText(LATEST)).tag_name;
} catch (e) {
  console.warn(`version fetch failed (${e.message}); falling back to ${version}`);
}

// Docs index: grouped, like the README's documentation table.
const groupsHtml = `
  <h2>Find what you need</h2>
  <table>
    <tr><th>You want to</th><th>Start with</th></tr>
    <tr><td>Install, connect a model, finish a first task</td><td><a href="/docs/quickstart/">Quickstart</a></td></tr>
    <tr><td>Drive turns, switch modes, read the keyboard map</td><td><a href="/docs/usage/">Using haxo</a> · <a href="/docs/commands/">Commands</a></td></tr>
    <tr><td>Resume, fork, or compact a conversation</td><td><a href="/docs/sessions/">Sessions</a> · <a href="/docs/session-format/">Session format</a></td></tr>
    <tr><td>Connect providers, run local models, tune config</td><td><a href="/docs/providers/">Providers</a> · <a href="/docs/configuration/">Configuration</a> · <a href="/docs/environment-variables/">Environment variables</a></td></tr>
    <tr><td>Understand what runs and what asks first</td><td><a href="/docs/permissions/">Permissions</a> · <a href="/docs/tools/">Tools</a> · <a href="/docs/security/">Security</a></td></tr>
    <tr><td>Teach it skills, agents, and themes</td><td><a href="/docs/extending/">Extending</a></td></tr>
    <tr><td>Read how it fits together</td><td><a href="/docs/architecture/">Architecture</a> · <a href="/docs/development/testing/">Testing</a></td></tr>
    <tr><td>Fix a problem</td><td><a href="/docs/troubleshooting/">Troubleshooting</a></td></tr>
  </table>
  <h2>Every page</h2>
  ${GROUPS.map(([group, pages]) => `
  <h3>${group}</h3>
  <ul>${pages.map(([s, label]) => `<li><a href="/docs/${s}/">${label}</a></li>`).join("")}</ul>
`).join("")}`;

// Landing page: bake the version badge in.
const index = await readFile("index.html", "utf8");
await writeFile(`${dist}/index.html`, index.replaceAll("__VERSION__", version));

for (const [slug] of ALL) {
  const src = await fetchText(`${RAW}/docs/${slug}.md`);
  const title = (src.match(/^# (.+)$/m) ?? [, slug])[1].trim();
  const body = marked.parse(relink(slug, src), { gfm: true });
  const out = `${dist}/docs/${slug}`;
  await mkdir(out, { recursive: true });
  await writeFile(`${out}/index.html`, page(slug, title, body));
  console.log(`docs/${slug}`);
}

await writeFile(`${dist}/docs/index.html`, page("", "Docs", `<h1>Docs</h1>
<p>Everything about installing, using, and extending haxo. The same pages live in the repo under <code>docs/</code> — these are rebuilt from <code>main</code> on every deploy of this site.</p>
${groupsHtml}`));

// The installer and static assets, straight from the source of truth.
await writeFile(`${dist}/install.sh`, await fetchText(`${RAW}/install.sh`));
for (const file of ["logo.svg", "terminal.svg", "CNAME", ".nojekyll"]) {
  try { await writeFile(`${dist}/${file}`, await readFile(file)); } catch {}
}
console.log(`built with ${version}`);
