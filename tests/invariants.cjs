// Property tests for the invariants this site must hold.
// Each property encodes a class of bug that was found and fixed in this project,
// so a regression produces a counterexample instead of a silent visual defect.
//
// Run:  node tests/invariants.cjs [runs]
// Needs Playwright (`npm i playwright && npx playwright install chromium`).
// Set CHROME_PATH to point at a specific Chromium binary.

const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");
const http = require("http");

// Serve the project over HTTP. The fonts are separate files, and file:// blocks them.
const root = path.resolve(__dirname, "..");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  const file = path.join(root, rel === "/" ? "index.html" : rel);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
let SITE_URL;
const RUNS = Number(process.argv[2] || 10);
const CHROME = process.env.CHROME_PATH || "";

// Deterministic PRNG so every failure is reproducible from the run count alone.
let seed = 1337;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296), seed / 4294967296);
const int = (min, max) => min + Math.floor(rand() * (max - min + 1));
const pick = (list) => list[Math.floor(rand() * list.length)];

const results = [];
const prop = async (name, fn) => {
  try {
    const r = await fn();
    results.push(`${r === true || r === undefined ? "PASS" : "FAIL"}  ${name}${r && r !== true ? "  :: counterexample: " + r : ""}`);
  } catch (e) {
    results.push(`FAIL  ${name}  :: ${e.message.split("\n")[0]}`);
  }
};

const WORST_STRINGS = [
  "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
  "Aleksandra Wiśniewska-Kowalczyk",
  "🧭🧪🧵🧨🧿",
  "قسم التحقق من صحة البيانات",
  "登録済みのセクション",
  "ตรวจสอบส่วน",
  "Jo",
  "https://internal.northwind.example.com/events/reconciliation/status?id=018f3c2a-9b4e-7c1d-8a2f-3e4b5c6d7e8f",
];

(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  SITE_URL = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await chromium.launch({ ...(CHROME ? { executablePath: CHROME } : {}), args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1024, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(SITE_URL, { waitUntil: "load" });

  /* ---------- P1: no page overflow at any width or text size ---------- */
  await prop(`P1  no horizontal page overflow (${RUNS} random widths, text sizes 16-32px)`, async () => {
    for (let i = 0; i < RUNS; i++) {
      const w = int(320, 1600);
      const fs = pick([16, 17, 20, 24, 28, 32]);
      await page.setViewportSize({ width: w, height: 900 });
      await page.evaluate((size) => (document.documentElement.style.fontSize = size + "px"), fs);
      await page.waitForTimeout(30);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) return `width=${w} font=${fs}px overflow=${over}px`;
    }
    await page.evaluate(() => (document.documentElement.style.fontSize = ""));
    await page.setViewportSize({ width: 1024, height: 900 });
    return true;
  });

  /* ---------- P2: SVG labels stay inside their box and never overlap ---------- */
  // Shared by P2 and P15: label bounds against the viewBox and host rects.
  const svgLabelProblems = () =>
    page.evaluate(() => {
      const out = [];
      for (const svg of document.querySelectorAll("svg")) {
        if (svg.closest(".brand-mark")) continue;
        const vb = svg.viewBox.baseVal;
        if (!vb || !vb.width) continue;
        const labels = [...svg.querySelectorAll("text")].map((t) => ({ t, b: t.getBBox(), txt: (t.textContent || "").trim() }));
        for (const { b, txt } of labels) {
          if (!b.width) continue;
          if (b.x < vb.x - 1 || b.y < vb.y - 1 || b.x + b.width > vb.x + vb.width + 1 || b.y + b.height > vb.y + vb.height + 1) out.push(`viewBox: ${txt}`);
          const g = svg.querySelector("g");
          const rects = [...(labels.find((l) => l.txt === txt)?.t.closest("g")?.querySelectorAll("rect") || [])].map((r) => r.getBBox());
          const cy = b.y + b.height / 2, cx = b.x + b.width / 2;
          const host = rects.filter((r) => r.y <= cy && cy <= r.y + r.height && r.x <= cx && cx <= r.x + r.width).sort((a, c) => a.width * a.height - c.width * c.height)[0];
          if (host && (b.x < host.x + 2 || b.x + b.width > host.x + host.width - 2)) out.push(`rect: ${txt}`);
        }
        for (let i = 0; i < labels.length; i++)
          for (let j = i + 1; j < labels.length; j++) {
            const a = labels[i].b, c = labels[j].b;
            if (Math.min(a.x + a.width, c.x + c.width) - Math.max(a.x, c.x) > 2 && Math.min(a.y + a.height, c.y + c.height) - Math.max(a.y, c.y) > 2)
              out.push(`overlap: ${labels[i].txt} / ${labels[j].txt}`);
          }
      }
      return out;
    });

  await prop("P2  every SVG label is inside its viewBox and host rect, with no overlaps", async () => {
    const bad = await svgLabelProblems();
    return bad.length ? bad.slice(0, 3).join(" | ") : true;
  });

  /* ---------- P3: contents links all resolve, groups are never empty ---------- */
  await prop("P3  every contents link resolves to a section, and no group is empty", async () => {
    const bad = await page.evaluate(() => {
      const out = [];
      const groups = [...document.querySelectorAll("#toc-list li.toc-group")];
      for (const g of groups) {
        let any = false;
        for (let n = g.nextElementSibling; n && !n.classList.contains("toc-group"); n = n.nextElementSibling) any = true;
        if (!any) out.push("empty group: " + g.textContent);
      }
      for (const a of document.querySelectorAll("#toc-list a")) {
        const id = a.getAttribute("href")?.slice(1);
        if (!id || !document.getElementById(id)) out.push("dangling: " + a.textContent);
      }
      return out;
    });
    return bad.length ? bad.join(" | ") : true;
  });

  /* ---------- P4: a closed contents rail is not in the tab order ---------- */
  await prop("P4  the hidden contents rail is not focusable (laptop and phone widths)", async () => {
    for (const width of [1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.reload({ waitUntil: "load" });
      await page.evaluate(() => document.activeElement?.blur());
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("Tab");
        const inside = await page.evaluate(() => Boolean(document.activeElement?.closest?.("#toc")));
        if (inside) return `width=${width}: tab ${i + 1} landed inside the closed rail`;
      }
    }
    return true;
  });

  /* ---------- P5: every keyboard stop has a visible focus ring ---------- */
  await prop("P5  every tab stop has a visible focus ring and is on screen", async () => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.reload({ waitUntil: "load" });
    await page.evaluate(() => document.activeElement?.blur());
    for (let i = 0; i < 45; i++) {
      await page.keyboard.press("Tab");
      const d = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { name: el.id || el.tagName, ring: cs.outlineStyle !== "none" && cs.outlineWidth !== "0px", onscreen: r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0 };
      });
      if (!d) break;
      if (!d.ring) return `no ring on ${d.name}`;
      if (!d.onscreen) return `offscreen stop ${d.name}`;
    }
    return true;
  });

  /* ---------- P6: Contents opens the palette, which traps Tab and Escape returns focus ---------- */
  await prop("P6  Contents opens the palette on phone, traps Tab and Escape returns focus", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "load" });
    await page.focus("#cmd-open");
    await page.keyboard.press("Enter");
    if (!(await page.isVisible("#palette"))) return "palette did not open from Contents";
    if ((await page.evaluate(() => document.activeElement?.id)) !== "palette-input") return "input was not focused";
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      if (!(await page.evaluate(() => Boolean(document.activeElement?.closest?.("#palette"))))) return `Tab escaped after ${i + 1} presses`;
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    if (await page.isVisible("#palette")) return "Escape did not close the palette";
    if ((await page.evaluate(() => document.activeElement?.id)) !== "cmd-open") return "Escape did not return focus to Contents";
    return true;
  });

  /* ---------- P7: the gates simulator teaches the right lesson ---------- */
  await prop("P7  gates off ends in a duplicate number, gates on ends unique", async () => {
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.click('[data-gate-mode="off"]');
    for (let i = 0; i < 10; i++) await page.click("[data-gates-step]");
    const off = await page.textContent("[data-returns]");
    const offVerdict = await page.textContent("[data-verdict]");
    if (!/A: 10\s+B: 10/.test(off.replace(/\s+/g, " "))) return `gates off returned ${off}`;
    if (!/duplicate|lost/i.test(offVerdict)) return "gates off verdict does not name the lost update";
    await page.click('[data-gate-mode="on"]');
    for (let i = 0; i < 10; i++) await page.click("[data-gates-step]");
    const on = await page.textContent("[data-returns]");
    if (!/A: 10\s+B: 11/.test(on.replace(/\s+/g, " "))) return `gates on returned ${on}`;
    return true;
  });

  /* ---------- P8: lifecycle transitions are legal ---------- */
  await prop("P8  lifecycle: timers block hibernation, eviction only from idle-nh, wake reruns", async () => {
    const active = () => page.evaluate(() => document.querySelector(".state-node.active")?.dataset.state);
    const click = async (ev) => { await page.click(`[data-life-event="${ev}"]`); await page.waitForTimeout(60); return active(); };
    await page.click("[data-life-reset]");
    if ((await click("idle10")) !== "inactive") return "idle from inactive changed state";
    if ((await click("request")) !== "active") return "request did not activate";
    if ((await click("timer")) !== "idle-nh") return "timer did not pin the object";
    if ((await click("idle10")) !== "idle-nh") return "pinned object hibernated";
    if ((await click("clearTimer")) !== "idle-nh") return "clearing a timer should not wake or evict the object";
    if ((await click("idle10")) !== "hibernated") return "hibernateable object did not hibernate after idle";
    if ((await click("request")) !== "active") return "wake did not reactivate";
    return true;
  });

  /* ---------- P9: the Copy button does not resize ---------- */
  await prop("P9  the Copy button keeps its width through Copy -> Copied", async () => {
    const w1 = await page.evaluate(() => document.querySelector(".copy-btn").getBoundingClientRect().width);
    await page.click(".copy-btn");
    await page.waitForTimeout(80);
    const w2 = await page.evaluate(() => document.querySelector(".copy-btn").getBoundingClientRect().width);
    return Math.abs(w1 - w2) < 0.6 ? true : `${w1} -> ${w2}`;
  });

  /* ---------- P10: worst-case strings do not overflow their surface ---------- */
  await prop("P10 plausible worst-case strings never overflow the page or the rail", async () => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.reload({ waitUntil: "load" });
      await page.evaluate((strs) => {
        document.querySelector("#toc-list a").textContent = strs[0];
        const entry = document.querySelector(".entry p");
        if (entry) entry.textContent += " " + strs[7];
        const code = document.querySelector("p code");
        if (code) code.textContent = "/srv/library/Books/" + strs[0];
      }, WORST_STRINGS);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) return `width=${width} overflow=${over}px`;
    }
    return true;
  });

  /* ---------- P11: ids are unique ---------- */
  await prop("P11 every element id is unique", async () => {
    const dupes = await page.evaluate(() => {
      const seen = new Map();
      for (const el of document.querySelectorAll("[id]")) seen.set(el.id, (seen.get(el.id) || 0) + 1);
      return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
    });
    return dupes.length ? dupes.join(",") : true;
  });

  /* ---------- P12: no em or en dashes in rendered text ---------- */
  await prop("P12 no em or en dashes in rendered prose", async () => {
    const hits = await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const out = [];
      while (walker.nextNode()) {
        const t = walker.currentNode.textContent;
        if (/[\u2014\u2013]/.test(t)) out.push(t.trim().slice(0, 60));
      }
      return out;
    });
    return hits.length ? hits.slice(0, 3).join(" | ") : true;
  });

  /* ---------- P13: the production inline build preserves every $$ ---------- */
  await prop("P13 inlining for publishing preserves $$ helpers (the publish-mangling bug)", async () => {
    const html = fs.readFileSync(path.resolve(__dirname, "../index.html"), "utf8");
    const css = fs.readFileSync(path.resolve(__dirname, "../assets/styles.css"), "utf8");
    const app = fs.readFileSync(path.resolve(__dirname, "../assets/app.js"), "utf8");
    const built = html
      .replace(/<link rel="stylesheet" href="assets\/styles.css">/, () => "<style>\n" + css + "\n</style>")
      .replace(/<script src="assets\/app.js" defer><\/script>/, () => "<script>\n" + app + "\n</script>");
    const count = (s, needle) => s.split(needle).length - 1;
    if (count(app, "$$(") === 0) return "source has no $$ helpers, property is vacuous";
    if (count(built, "$$(") !== count(app, "$$(")) return `source ${count(app, "$$(")} vs built ${count(built, "$$(")}`;
    if (count(built, "const $ =") !== 1) return `built has ${count(built, "const $ =")} declarations of $`;
    return true;
  });

  /* ---------- P14: no runtime errors during the whole run ---------- */
  await prop("P14 no console or page errors while exercising the page", async () => (errors.length ? errors.slice(0, 2).join(" | ") : true));

  /* ---------- P15: SVG labels survive 200% text ---------- */
  await prop("P15 SVG labels stay inside their viewBox at 200% text", async () => {
    await page.evaluate(() => (document.documentElement.style.fontSize = "32px"));
    const bad = await svgLabelProblems();
    await page.evaluate(() => (document.documentElement.style.fontSize = ""));
    return bad.length ? bad.slice(0, 3).join(" | ") : true;
  });

  /* ---------- P16: the palette stays at five primitives ---------- */
  await prop("P16 the palette stays at five primitive colors", async () => {
    const css = fs.readFileSync(path.resolve(__dirname, "../assets/styles.css"), "utf8");
    const root = css.match(/:root\s*\{([\s\S]*?)\n\}/);
    if (!root) return "no :root block";
    const hex = [...root[1].matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})/g)].map((m) => m[1]);
    const want = ["bg", "ink", "mute", "line", "accent"];
    return hex.length === 5 && want.every((n) => hex.includes(n)) ? true : `found ${hex.length}: ${hex.join(", ")}`;
  });

  await browser.close();
  server.close();
  console.log(results.join("\n"));
  process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
})();
