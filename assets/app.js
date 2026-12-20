/* ============================================================
   Keyed · interaction layer
   Vanilla JS. No dependencies. Every component is optional.
   ============================================================ */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  /* ---------- scroll spy ---------- */
  const tocInner = $(".toc-inner");
  const tocLinks = $$("#toc-list a");
  const linkFor = new Map();
  tocLinks.forEach((a) => {
    const id = a.getAttribute("href")?.slice(1);
    if (id) linkFor.set(id, a);
  });
  const spyTargets = [...linkFor.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  if ("IntersectionObserver" in window && spyTargets.length) {
    const spy = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          tocLinks.forEach((a) => a.classList.remove("active"));
          const link = linkFor.get(entry.target.id);
          if (link) {
            link.classList.add("active");
            if (tocInner && tocInner.getClientRects().length) {
              // Scroll the rail itself, never the page the reader is on.
              const lr = link.getBoundingClientRect();
              const ir = tocInner.getBoundingClientRect();
              if (lr.top < ir.top) tocInner.scrollTop += lr.top - ir.top - 8;
              else if (lr.bottom > ir.bottom) tocInner.scrollTop += lr.bottom - ir.bottom + 8;
            }
          }
        });
      },
      { rootMargin: "-25% 0px -65% 0px", threshold: 0 }
    );
    spyTargets.forEach((t) => spy.observe(t));
  }

  /* ---------- copy + highlight ---------- */
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const highlight = (code, lang) => {
    if (!["js", "ts", "jsonc", "json", "bash", "html"].includes(lang)) return esc(code);
    const re =
      lang === "bash"
        ? /(#[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|\b(npx|npm|wrangler|curl|node|git|cd|ls|export|cat)\b/g
        : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(const|let|var|await|async|function|return|if|else|new|class|extends|import|from|export|default|throw|try|catch|finally|for|of|in|while|switch|case|break|continue|type|interface|implements|private|public|protected|readonly|static|satisfies|as|super|this|true|false|null|undefined)\b|\b(\d[\d_.]*)\b/g;
    let out = "";
    let last = 0;
    let m;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index));
      const cls = m[1] ? "tok-com" : m[2] ? "tok-str" : m[3] ? "tok-key" : "tok-num";
      out += `<span class="${cls}">${esc(m[0])}</span>`;
      last = m.index + m[0].length;
      if (!m[0].length) re.lastIndex++;
    }
    out += esc(code.slice(last));
    return out;
  };

  $$(".code-block").forEach((block) => {
    const codeEl = $("code", block);
    const lang = block.dataset.lang || "text";
    if (codeEl && !block.dataset.raw) codeEl.innerHTML = highlight(codeEl.textContent, lang);
    const btn = $(".copy-btn", block);
    if (btn) btn.setAttribute("aria-live", "polite");
    if (btn && codeEl) {
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(codeEl.textContent);
          btn.textContent = "Copied";
          btn.classList.add("copied");
          setTimeout(() => {
            btn.textContent = "Copy";
            btn.classList.remove("copied");
          }, 1600);
        } catch {
          btn.textContent = "Select manually";
        }
      });
    }
  });

  /* ---------- gates simulator ---------- */
  const GATE_STEPS = {
    off: [
      { laneA: [["get(counter)", "wait"]], laneB: [["get(counter)", "wait"]], counter: 10, returns: "A: -  B: -", verdict: "Two requests arrive at the same time. Both start reading the counter.", cls: "" },
      { laneA: [["get(counter) → 10", "done"], ["put(counter, 11)", "wait"]], laneB: [["get(counter) → 10", "done"]], counter: 10, returns: "A: -  B: -", verdict: "Both requests read 10 before either writes. The race is now inevitable.", cls: "bad" },
      { laneA: [["get(counter) → 10", "done"], ["put(counter, 11)", "done"]], laneB: [["get(counter) → 10", "done"], ["put(counter, 11)", "wait"]], counter: 11, returns: "A: 10  B: -", verdict: "Request A writes 11 and returns 10.", cls: "" },
      { laneA: [["get(counter) → 10", "done"], ["put(counter, 11)", "done"]], laneB: [["get(counter) → 10", "done"], ["put(counter, 11)", "done"]], counter: 11, returns: "A: 10  B: 10", verdict: "Request B also returns 10. One increment was lost: a duplicate number.", cls: "bad" },
    ],
    on: [
      { laneA: [["get(counter)", "wait"]], laneB: [["request delivery blocked", "blocked"]], counter: 10, returns: "A: -  B: -", verdict: "Request A starts a storage operation. The input gate closes.", cls: "" },
      { laneA: [["get(counter) → 10", "done"], ["put(counter, 11)", "wait"]], laneB: [["request delivery blocked", "blocked"]], counter: 10, returns: "A: -  B: -", verdict: "B cannot start while A is inside storage. No interleaving happens.", cls: "" },
      { laneA: [["get(counter) → 10", "done"], ["put(counter, 11)", "done"], ["return 10", "wait"]], laneB: [["request delivery blocked", "blocked"]], counter: 11, returns: "A: pending  B: -", verdict: "A returns 10. The output gate holds the response until the write is durable.", cls: "" },
      { laneA: [["get(counter) → 10", "done"], ["put(counter, 11)", "done"], ["return 10", "done"]], laneB: [["get(counter)", "wait"]], counter: 11, returns: "A: 10  B: -", verdict: "The write is confirmed. A's response leaves. Now B is delivered.", cls: "" },
      { laneA: [["get(counter) → 10", "done"], ["put(counter, 11)", "done"], ["return 10", "done"]], laneB: [["get(counter) → 11", "done"], ["put(counter, 12)", "wait"]], counter: 11, returns: "A: 10  B: -", verdict: "B reads 11, the value A wrote. The sequence is correct.", cls: "ok" },
      { laneA: [["get(counter) → 10", "done"], ["put(counter, 11)", "done"], ["return 10", "done"]], laneB: [["get(counter) → 11", "done"], ["put(counter, 12)", "done"], ["return 11", "done"]], counter: 12, returns: "A: 10  B: 11", verdict: "Unique numbers, no lost update. The cost was some latency for B.", cls: "ok" },
    ],
  };

  $$('[data-component="gates"]').forEach((root) => {
    const lanes = $("[data-lanes]", root);
    const counterEl = $("[data-counter]", root);
    const returnsEl = $("[data-returns]", root);
    const verdictEl = $("[data-verdict]", root);
    const modeButtons = $$("[data-gate-mode]", root);
    let mode = "on";
    let step = 0;

    const renderLane = (name, ops, extra) => `
      <div class="lane">
        <div class="lane-head"><span>${name}</span><span>${extra || ""}</span></div>
        ${(ops || []).map(([text, cls]) => `<div class="op ${cls || ""}">${text}</div>`).join("")}
      </div>`;

    const render = () => {
      const steps = GATE_STEPS[mode];
      const s = steps[Math.min(step, steps.length - 1)];
      if (lanes) lanes.innerHTML = renderLane("request A", s.laneA) + renderLane("request B", s.laneB);
      if (counterEl) counterEl.textContent = String(s.counter);
      if (returnsEl) returnsEl.textContent = s.returns;
      if (verdictEl) {
        verdictEl.textContent = s.verdict;
        verdictEl.className = "sim-verdict " + (s.cls || "");
      }
      modeButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.gateMode === mode)));
    };

    const setMode = (m) => {
      mode = m;
      step = 0;
      render();
    };

    modeButtons.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.gateMode)));
    $("[data-gates-step]", root)?.addEventListener("click", () => {
      step = Math.min(step + 1, GATE_STEPS[mode].length - 1);
      render();
    });
    $("[data-gates-run]", root)?.addEventListener("click", () => {
      step = GATE_STEPS[mode].length - 1;
      render();
    });
    $("[data-gates-reset]", root)?.addEventListener("click", () => setMode(mode));
    render();

    // Reserve the tallest lane set and verdict so stepping never moves the page.
    const lanesEl = $("[data-lanes]", root);
    const verdictBox = $("[data-verdict]", root);
    const reserve = () => {
      if (!lanesEl) return;
      const prevMode = mode;
      const prevStep = step;
      lanesEl.style.minHeight = "0px";
      if (verdictBox) verdictBox.style.minHeight = "0px";
      let maxLanes = 0;
      let maxVerdict = 0;
      Object.keys(GATE_STEPS).forEach((m) => {
        mode = m;
        GATE_STEPS[m].forEach((_, i) => {
          step = i;
          render();
          maxLanes = Math.max(maxLanes, lanesEl.getBoundingClientRect().height);
          if (verdictBox) maxVerdict = Math.max(maxVerdict, verdictBox.getBoundingClientRect().height);
        });
      });
      mode = prevMode;
      step = prevStep;
      render();
      lanesEl.style.minHeight = Math.ceil(maxLanes) + "px";
      if (verdictBox) verdictBox.style.minHeight = Math.ceil(maxVerdict) + "px";
    };
    reserve();
    let rz;
    window.addEventListener("resize", () => {
      clearTimeout(rz);
      rz = setTimeout(reserve, 150);
    });
  });

  /* ---------- lifecycle simulator ---------- */
  const LIFE_TRANSITIONS = {
    request: { from: ["inactive", "hibernated", "idle-nh"], to: "active", note: "request delivered" },
    ws: { from: ["inactive", "hibernated", "idle-nh"], to: "active", note: "WebSocket message delivered" },
    alarm: { from: ["inactive", "hibernated", "idle-nh"], to: "active", note: "alarm() fires" },
  };

  $$('[data-component="lifecycle"]').forEach((root) => {
    const nodes = $$("[data-state]", root);
    const log = $("[data-life-log]", root);
    let state = "inactive";
    let timer = false;
    const paint = () => nodes.forEach((n) => n.classList.toggle("active", n.dataset.state === state));
    const write = (msg) => {
      if (!log) return;
      const row = document.createElement("div");
      const t = new Date().toLocaleTimeString([], { hour12: false });
      row.innerHTML = `<span class="t">${t}</span>${msg}`;
      log.prepend(row);
      while (log.children.length > 8) log.lastChild.remove();
    };
    const fire = (event) => {
      if (event === "timer") {
        timer = true;
        if (state === "active") state = "idle-nh";
        paint();
        write("setInterval(): object can no longer hibernate.");
        return;
      }
      if (event === "clearTimer") {
        timer = false;
        paint();
        write("Timer cleared. The object stays in memory until the next idle check.");
        return;
      }
      if (event === "idle10") {
        if (state !== "active" && state !== "idle-nh") return write("No effect: the object is not active.");
        state = timer ? "idle-nh" : "hibernated";
        paint();
        write(timer ? "10 s idle, but a timer is open: stays in memory and bills duration." : "10 s idle and hibernateable: hibernated. Memory is discarded, sockets stay open.");
        return;
      }
      if (event === "idle120") {
        if (state !== "idle-nh") return write("No effect: eviction only applies to idle, non-hibernateable objects.");
        state = "inactive";
        paint();
        write("70-140 s idle, non-hibernateable: evicted. The next event cold-starts it.");
        return;
      }
      const t = LIFE_TRANSITIONS[event];
      if (!t) return;
      if (state === "active" && (event === "request" || event === "ws" || event === "alarm")) {
        write(`${t.note} while active. Delivered with no state change.`);
        return;
      }
      if (!t.from.includes(state)) return write(`No effect from ${state}: ${t.note} requires ${t.from.join(" or ")}.`);
      state = "active";
      paint();
      write(`${t.note}. Constructor runs if the object was not in memory.`);
    };
    $$("[data-life-event]", root).forEach((b) => b.addEventListener("click", () => fire(b.dataset.lifeEvent)));
    $("[data-life-reset]", root)?.addEventListener("click", () => {
      state = "inactive";
      timer = false;
      paint();
      if (log) log.innerHTML = "";
      write("Reset. Inactive: no instance in memory.");
    });
    paint();
    write("Inactive: no instance in memory. Send an event to begin.");
  });

  /* ---------- keyboard access to scrollable regions ---------- */
  const syncScrollRegions = () => {
    $$(".code-block pre, .table-scroll, .fig-scroll").forEach((el) => {
      if (el === document.activeElement) return;
      const overflows = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      if (overflows) {
        if (el.tabIndex < 0) el.tabIndex = 0;
        if (!el.hasAttribute("role")) {
          el.setAttribute("role", "region");
          const kind = el.closest(".code-block") ? "Code sample" : el.classList.contains("table-scroll") ? "Table" : "Diagram";
          el.setAttribute("aria-label", kind + ", scrollable");
        }
      } else {
        el.removeAttribute("tabindex");
        el.removeAttribute("role");
        el.removeAttribute("aria-label");
      }
    });
  };
  syncScrollRegions();
  let scrollRegionTimer;
  window.addEventListener("resize", () => {
    clearTimeout(scrollRegionTimer);
    scrollRegionTimer = setTimeout(syncScrollRegions, 150);
  });

  /* ---------- command palette ---------- */
  const palette = $("#palette");
  const paletteInput = $("#palette-input");
  const paletteList = $("#palette-list");
  const cmdOpen = $("#cmd-open");
  let paletteOptions = [];
  let paletteIndex = 0;
  let paletteReturnFocus = null;

  // The contents rail is the source of truth, so the palette works on the
  // monolith (#phase-3) and on the split pages (phase-3.html) unchanged.
  const paletteSources = () => {
    const out = [];
    let group = "";
    for (const li of $$("#toc-list > li")) {
      if (li.classList.contains("toc-group")) {
        group = li.textContent.trim();
        continue;
      }
      const a = li.querySelector("a");
      if (a) out.push({ label: a.textContent.trim(), href: a.getAttribute("href"), group });
    }
    return out;
  };

  const paletteMatch = (item, q) => {
    if (!q) return true;
    const hay = (item.label + " " + item.group).toLowerCase();
    return q.toLowerCase().split(/\s+/).every((part) => hay.includes(part));
  };

  const renderPalette = () => {
    if (!paletteList) return;
    const q = paletteInput.value.trim();
    paletteOptions = paletteSources().filter((item) => paletteMatch(item, q));
    paletteIndex = Math.min(paletteIndex, Math.max(0, paletteOptions.length - 1));
    if (!paletteOptions.length) {
      const empty = document.createElement("li");
      empty.className = "palette-empty";
      empty.textContent = "No sections match.";
      paletteList.replaceChildren(empty);
      paletteInput.removeAttribute("aria-activedescendant");
      return;
    }
    paletteList.replaceChildren(
      ...paletteOptions.map((item, i) => {
        const li = document.createElement("li");
        li.className = "palette-item";
        li.id = "palette-opt-" + i;
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(i === paletteIndex));
        li.dataset.href = item.href;
        li.append(document.createTextNode(item.label));
        const group = document.createElement("span");
        group.className = "palette-group";
        group.textContent = item.group;
        li.append(group);
        return li;
      }),
    );
    const active = paletteList.querySelector("#palette-opt-" + paletteIndex);
    if (active) {
      paletteInput.setAttribute("aria-activedescendant", active.id);
      active.scrollIntoView({ block: "nearest" });
    }
  };

  const openPalette = () => {
    if (!palette) return;
    paletteReturnFocus = document.activeElement;
    palette.hidden = false;
    document.body.classList.add("palette-lock");
    cmdOpen?.setAttribute("aria-expanded", "true");
    paletteInput.value = "";
    paletteIndex = 0;
    renderPalette();
    paletteInput.focus({ preventScroll: true });
  };

  const closePalette = ({ restore = true } = {}) => {
    if (!palette || palette.hidden) return;
    palette.hidden = true;
    document.body.classList.remove("palette-lock");
    cmdOpen?.setAttribute("aria-expanded", "false");
    paletteInput.removeAttribute("aria-activedescendant");
    if (restore && paletteReturnFocus instanceof HTMLElement) paletteReturnFocus.focus({ preventScroll: true });
  };

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (palette?.hidden) openPalette();
      else closePalette();
      return;
    }
    const el = document.activeElement;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName || "") || el?.isContentEditable;
    if (e.key === "/" && !typing && palette?.hidden) {
      e.preventDefault();
      openPalette();
    }
  });

  cmdOpen?.addEventListener("click", openPalette);

  palette?.addEventListener("click", (e) => {
    if (e.target === palette) closePalette();
  });

  paletteInput?.addEventListener("input", () => {
    paletteIndex = 0;
    renderPalette();
  });

  paletteInput?.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      if (!paletteOptions.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      paletteIndex = (paletteIndex + step + paletteOptions.length) % paletteOptions.length;
      renderPalette();
    } else if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      const item = paletteOptions[paletteIndex];
      if (item) {
        closePalette({ restore: false });
        location.assign(item.href);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closePalette();
    } else if (e.key === "Tab") {
      e.preventDefault(); // the input is the only focusable control in the dialog
    }
  });

  paletteList?.addEventListener("click", (e) => {
    const item = e.target.closest(".palette-item");
    if (!item) return;
    closePalette({ restore: false });
    location.assign(item.dataset.href);
  });
})();
