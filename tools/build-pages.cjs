// Splits the single-page source into a multi-page course site.
// Usage: node tools/build-pages.cjs <outDir>
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outDir = path.resolve(root, process.argv[2] || "dist");
const src = fs.readFileSync(path.join(root, "index.html"), "utf8");

// ---------- pull the document apart ----------
const head = src.slice(src.indexOf("<head>"), src.indexOf("</head>") + 7);
const masthead = src.match(/<header class="masthead"[\s\S]*?<\/header>/)[0];
const palette = src.match(/<!-- palette -->([\s\S]*?)<!-- \/palette -->/)[1];
const toc = src.match(/<nav class="toc"[\s\S]*?<\/nav>/)[0];
const article = src.match(/<article id="top">([\s\S]*?)<\/article>/)[1];
const colophon = article.match(/<footer class="colophon">[\s\S]*?<\/footer>/)[0];
const hero = article.match(/<header class="hero"[\s\S]*?<\/header>/)[0];

const sections = [];
const re = /<section id="([^"]+)"[^>]*>/g;
let m;
while ((m = re.exec(article))) {
  const start = m.index;
  const end = article.indexOf("</section>", start) + 10;
  sections.push({ id: m[1], html: article.slice(start, end) });
}
const byId = new Map(sections.map((s) => [s.id, s]));

// contents order, taken from the rail itself
const tocOrder = [...toc.matchAll(/<a href="#([^"]+)"/g)].map((x) => x[1]);

const stripTags = (html) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const titleOf = (id) => {
  const h = byId.get(id)?.html.match(/<h2>([\s\S]*?)<\/h2>/);
  return h ? stripTags(h[1]) : id;
};

// every in-page link becomes a page link
const toPages = (html) => html.replace(/href="#([^"]+)"/g, (all, id) => (byId.has(id) ? `href="${id}.html"` : all));

const tocFor = (currentId) => {
  let out = toPages(toc);
  if (currentId) out = out.replace(new RegExp(`<a href="${currentId}\\.html"`), `<a href="${currentId}.html" aria-current="page"`);
  return out;
};

const withTitle = (title) => head.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`);

const pageNav = (id) => {
  const i = tocOrder.indexOf(id);
  const prev = i > 0 ? tocOrder[i - 1] : null;
  const next = i >= 0 && i < tocOrder.length - 1 ? tocOrder[i + 1] : null;
  const link = (target, dir) =>
    target
      ? `<a class="page-nav-link ${dir}" href="${target}.html"><span>${dir === "prev" ? "Previous" : "Next"}</span><strong>${titleOf(target)}</strong></a>`
      : `<span class="page-nav-link ${dir} is-empty"></span>`;
  return `<nav class="page-nav" aria-label="Course pages">${link(prev, "prev")}${link(next, "next")}</nav>`;
};

const shell = (title, main, currentId) => `<!doctype html>
<html lang="en" data-theme="dark">
${withTitle(title)}
<body>
<a class="skip-link" href="#main">Skip to content</a>
${masthead}
${palette}
<div class="shell" id="shell">
${tocFor(currentId)}
<main id="main" class="prose-col" tabindex="-1">
<article id="top">
${main}
${colophon}
</article>
</main>
</div>
<script src="assets/app.js" defer></script>
</body>
</html>
`;

// ---------- write ----------
fs.mkdirSync(outDir, { recursive: true });

// landing page: hero plus the course map
const map = [];
let group = null;
for (const line of toc.split("\n")) {
  const g = line.match(/<li class="toc-group">([^<]+)<\/li>/);
  const a = line.match(/<li><a href="#([^"]+)">([^<]+)<\/a><\/li>/);
  if (g) {
    group = { name: g[1].replace(/&amp;/g, "&"), items: [] };
    map.push(group);
  } else if (a && group) {
    group.items.push({ id: a[1], label: a[2].replace(/&amp;/g, "&") });
  }
}
const mapHtml = `<section class="section course-map">
<header class="section-head"><h2>Course map</h2></header>
${map
  .map(
    (g) => `<div class="map-group">
<h3>${g.name}</h3>
<ol class="map-list">
${g.items.map((it) => `<li><a href="${it.id}.html">${it.label}</a></li>`).join("\n")}
</ol>
</div>`,
  )
  .join("\n")}
</section>`;

fs.writeFileSync(path.join(outDir, "index.html"), shell("Keyed · Durable Objects, from first principles to agent infrastructure", toPages(hero) + mapHtml, null));

for (const s of sections) {
  const title = `${titleOf(s.id)} · Keyed`;
  fs.writeFileSync(path.join(outDir, `${s.id}.html`), shell(title, toPages(s.html) + pageNav(s.id), s.id));
}

console.log(`wrote ${sections.length + 1} pages to ${outDir}`);
