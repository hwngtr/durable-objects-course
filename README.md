# Keyed

An interactive course on Cloudflare Durable Objects: from first principles to agent infrastructure and self-hosted clusters.

Live at **https://durable.hwngtr.dev**.

## Run locally

No runtime dependencies and no network requests. The fonts are separate files, so serve over HTTP rather than `file://`.

```bash
./build.sh
python3 -m http.server 8080 -d dist
```

`index.html` is the single authoring source. `tools/build-pages.cjs` splits it into a landing page plus one page per section in `dist/`.

## Project structure

```
index.html             the whole course, one authoring source
tools/build-pages.cjs  splits it into dist/: landing page + one page per section
assets/styles.css      design system: dark only, five color primitives, marker wash, dot-grid plates
assets/app.js          interaction layer (vanilla JS, every component optional)
assets/fonts/          subset WOFF2 files (Inter, OpenMono, Paper Mono; SIL OFL 1.1)
tests/invariants.cjs   property tests for the invariants the site must hold
build.sh               production build into dist/
wrangler.example.jsonc example Cloudflare Workers static-assets config
DESIGN.md              the visual rules and why they exist
```

## Deploy

The site is static files deployed with Cloudflare Workers:

```bash
cp wrangler.example.jsonc wrangler.jsonc    # then set name and routes for your account
./build.sh
npx wrangler deploy
```

## Tests

Requires Playwright and Chromium:

```bash
npm install --no-save playwright
npx playwright install chromium
node tests/invariants.cjs        # optional run count, default 10
```

Set `CHROME_PATH` to use a specific Chromium binary. The 16 properties cover page overflow, SVG label bounds, contents links, keyboard reachability and focus rings, focus trapping, simulator behavior, duplicate ids, em and en dashes, console errors, and the five-color palette.

## Course outline

- **Orientation**: the mental model, where a DO fits, platform comparison.
- **Prerequisites**: the knowledge pipeline mapped to courses and books.
- **The ladder**: phases 0 to 7 (foundations, first contact, storage, concurrency and durability, alarms, WebSockets, architecture, internals and self-hosting).
- **Pipeline**: an end-to-end trace of one request, as a stage-by-stage list.
- **Applied**: phase 8 (AI agents and harnesses), phase 9 (capstones and niche builds), and field notes on the Code Mode turn.
- **Production**: deployment, observability, testing, security, reliability checklist.
- **Reference**: mastery checklist, glossary, resource library.

## Lecture distillation

Each phase carries a "From the lecture hall" block distilled from the actual subtitle tracks of the listed courses, not from memory. The WebVTT files were cleaned (timestamps and rolling duplicates removed) and read in full for the following lectures:

- Operating Systems: *Process vs Thread*, *Concurrency*, *Asynchronous IO*, *What really happens in a file IO*
- Backend Engineering: *Stateful vs Stateless*, *Backend Idempotency*, *WebSockets*
- Books: OSTEP §39.6 (fsync) and §42.3 (write-ahead logging), and Hoare's CSP (1978)

The Neetcode courses ship video only, with no subtitles or slides, so they are referenced as prerequisites but not quoted.

## Interactions

- **Contents command palette**: `⌘K`, `Ctrl+K`, `/`, or the masthead Contents button. Filters every section as you type, arrow keys move, Enter opens, Escape closes and returns focus, click outside closes. It opens instantly with no motion, and works on the home page and every section page.
- **Contents rail**: a persistent sidebar at 1200px and wider with scroll spy. Below 1200px it is hidden and the palette is the navigation.
- **Simulators**: a gates race simulator and a lifecycle state machine with live state labels.
- **Reading tools**: copy buttons, a small syntax highlighter, and keyboard access to scrollable code blocks, tables and figures.

## Design rules

- Dark only. Five color primitives in `:root` (graphite field, near-white ink, one acid lime accent, mute, line); every other color is a `color-mix` of them. No gradients.
- Three self-hosted subset fonts: Inter for text, OpenMono for code, Paper Mono for technical labels. All SIL OFL 1.1; see `assets/fonts/README.md`.
- Key sentences get a `<mark>` accent wash, inline key terms use the accent color at most twice per section, and figures sit on dot-grid plates with corner ticks.
- Every figure fits phone width without horizontal page overflow and stays readable at 200% text. Wide figures scroll inside their own plate.
- Motion is short and purposeful; reduced motion removes movement but keeps color and opacity changes. The page prints.

## Verification

Property tests run in headless Chromium across widths from 320 to 1440 and root text sizes from 16 to 32px. They check for no console errors, no page-level horizontal overflow, bounds-safe SVG labels, visible focus rings on every tab stop, unique ids, and the palette staying at five primitives. Content facts were checked against Cloudflare documentation (December 2026), engineering blogs, conference talks, and research papers.

## License

MIT. See [LICENSE](LICENSE). The fonts in `assets/fonts/` are under the SIL Open Font License 1.1; see `assets/fonts/OFL.txt`.
