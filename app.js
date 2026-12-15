(() => {
  "use strict";
  const A = self.Asymptote, G = self.ASYMPTOTE_GALLERY;
  const $ = (s) => document.querySelector(s);
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const COLOR = { "1": "var(--c1)", logn: "var(--clog)", n: "var(--cn)", nlogn: "var(--cnlog)", n2: "var(--cn2)", n2logn: "var(--cn2log)", n3: "var(--cn3)", exp: "var(--cexp)", sqrtn: "var(--clog)", npoly: "var(--cexp)" };

  function fmtTime(ms) {
    if (!isFinite(ms)) return "—";
    const s = ms / 1000;
    if (ms < 1e-3) return (ms * 1e6).toFixed(ms < 1e-4 ? 1 : 0) + " ns";
    if (ms < 1) return (ms * 1e3).toFixed(ms < 0.01 ? 1 : 0) + " µs";
    if (ms < 1000) return ms.toFixed(ms < 10 ? 1 : 0) + " ms";
    if (s < 120) return s.toFixed(1) + " s";
    if (s < 7200) return (s / 60).toFixed(0) + " minutes";
    if (s < 172800) return (s / 3600).toFixed(1) + " hours";
    if (s < 3.15e7 * 2) return (s / 86400).toFixed(0) + " days";
    const y = s / 3.15e7;
    return y < 1e6 ? Math.round(y).toLocaleString("en") + " years" : y < 1e12 ? (y / 1e6).toFixed(0) + " million years" : "longer than the age of the universe";
  }
  const fmtN = (n) => (n >= 1e6 ? +(n / 1e6).toFixed(1) + "M" : n >= 1e4 ? +(n / 1e3).toFixed(0) + "k" : String(n));

  // ── measuring
  let worker = null, points = [], running = false, watchdog = null, current = null;
  const WATCHDOG_MS = 8000;

  function stop(reason) {
    if (worker) { worker.terminate(); worker = null; }
    clearTimeout(watchdog);
    running = false;
    $("#go").disabled = false; $("#stop").disabled = true;
    if (reason) render(reason);
  }

  function measure() {
    stop();
    const code = $("#code").value, gen = $("#gen").value;
    points = [];
    userPredict = false;
    current = { code, gen, genCode: $("#gencode").value, fresh: $("#fresh").checked };
    $("#notice").hidden = true;
    running = true;
    $("#go").disabled = true; $("#stop").disabled = false;
    worker = new Worker("bench.js");
    const pet = () => { clearTimeout(watchdog); watchdog = setTimeout(() => stop(`stopped: one call took longer than ${WATCHDOG_MS / 1000} s`), WATCHDOG_MS); };
    pet();
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "point") { points.push({ n: m.n, t: m.t }); pet(); render(); }
      else if (m.type === "error") { stop(); showError(m.message); }
      else if (m.type === "done") { stop(m.reason === "slow" ? "done: calls got slow, so it stopped there" : m.reason === "time" ? "done: time budget used" : "done"); markGallery(); }
    };
    worker.onerror = (e) => { e.preventDefault(); stop(); showError(e.message); };
    const perDecade = gen === "number" ? 14 : gen === "matrix" ? 10 : 6;
    worker.postMessage({ ...current, sizes: A.sizes(gen === "number" ? 4 : 8, 1e6, perDecade) });
    render("measuring…");
    saveHash();
  }

  function showError(msg) {
    const n = $("#notice");
    n.hidden = false; n.className = "notice err";
    n.textContent = "Your code threw an error: " + msg;
    render("error");
  }

  // ── rendering
  let lastResult = null;
  function render(status) {
    const v = $("#verdict");
    const r = points.length >= 4 ? A.classify(points) : null;
    lastResult = r;
    if (!r || !r.best) {
      v.innerHTML = `<div class="big dim">${points.length ? "…" : "—"}</div><div class="line status">${esc(status || (running ? "measuring…" : "Press Measure to run your function on growing inputs."))}</div>`;
      drawChart(r);
      $("#fits").innerHTML = "";
      return;
    }
    const b = r.best, id = b.cls.id;
    v.style.setProperty("--c", COLOR[id]);
    const last = r.points[r.points.length - 1];
    const doubling = Math.pow(2, r.slope);
    const altTxt = r.alt ? `<span class="alt">or ${esc(r.alt.cls.label)}: a log factor is within the noise</span>` : "";
    if (!$("#vhead")) {
      v.innerHTML = `<div class="big" id="vhead"></div><div class="line" id="vdesc"></div>
        <div class="predict">At n = <input id="predictN" inputmode="numeric"> it would take about <b id="predictT"></b><span class="dim">(extrapolated from the fit)</span></div>
        <div class="line status" id="vstatus"></div>`;
      $("#predictN").addEventListener("input", () => { userPredict = true; updPredict(); });
    }
    $("#vhead").innerHTML = `${esc(b.cls.label)} ${running ? `<span class="conf">provisional</span>` : `<span class="conf ${r.confidence}">${r.confidence} confidence</span>`}${altTxt}`;
    $("#vdesc").innerHTML = describe(r);
    $("#vstatus").textContent = `${status || (running ? "measuring…" : "")} · ${r.points.length} sizes, up to n = ${fmtN(last.n)} (${fmtTime(last.t)} per call)`;
    if (!userPredict) $("#predictN").value = defaultPredict(id, last.n);
    updPredict();
    drawChart(r);
    renderFits(r);
  }
  let userPredict = false;
  function updPredict() {
    const n = +$("#predictN").value, b = lastResult && lastResult.best;
    $("#predictT").textContent = b && n > 0 ? fmtTime(b.at(n)) : "—";
  }
  function defaultPredict(id, lastN) {
    if (id === "exp") return Math.round(lastN * 1.5);
    if (id === "n3" || id === "npoly") return 10000;
    if (id === "n2" || id === "n2logn") return 1000000;
    return 100000000;
  }
  function describe(r) {
    const id = r.best.cls.id, d = Math.pow(2, r.slope);
    if (id === "exp") return `Each +1 in n multiplies the time by about <b>×${r.best.cls.base.toFixed(2)}</b>.`;
    if (id === "1") return `The time per call doesn't grow with n.`;
    if (id === "logn") return `Doubling n adds a small constant amount of time.`;
    return `Doubling n multiplies the time by about <b>×${d.toFixed(1)}</b> (log-log slope ${r.slope.toFixed(2)} over the largest sizes).`;
  }
  function renderFits(r) {
    const shown = r.fits.filter((f, i, arr) => arr.findIndex((g) => g.cls.id === f.cls.id) === i).slice(0, 8);
    const worst = Math.max(...shown.map((f) => Math.sqrt(f.err)));
    $("#fits").innerHTML = shown.map((f) => {
      const rel = Math.sqrt(f.err);
      const isBest = f === r.best;
      return `<span class="${isBest ? "best" : ""}">${esc(f.cls.label)}</span><span class="bar"><i style="width:${Math.max(2, 100 * (1 - rel / (worst || 1)))}%;background:${COLOR[f.cls.id]}"></i></span><span class="${isBest ? "best" : ""}">±${(rel * 100).toFixed(rel < 0.1 ? 1 : 0)}%</span>`;
    }).join("");
  }

  function drawChart(r) {
    const svg = $("#chart");
    svg.innerHTML = "";
    const W = 640, H = 300, L = 62, R = 14, T = 14, B = 36;
    const pts = points.filter((p) => p.t > 0);
    const nmin = pts.length ? Math.min(...pts.map((p) => p.n)) : 8, nmax = pts.length ? Math.max(...pts.map((p) => p.n), nmin * 10) : 1e6;
    const tmin = pts.length ? Math.min(...pts.map((p) => p.t)) : 1e-4, tmax = pts.length ? Math.max(...pts.map((p) => p.t)) : 100;
    const lx0 = Math.log10(nmin) - 0.05, lx1 = Math.log10(nmax) + 0.05;
    const ly0 = Math.floor(Math.log10(tmin) - 0.3), ly1 = Math.ceil(Math.log10(tmax) + 0.3);
    const X = (n) => L + ((Math.log10(n) - lx0) / (lx1 - lx0)) * (W - L - R);
    const Y = (t) => T + (1 - (Math.log10(Math.max(t, 1e-12)) - ly0) / (ly1 - ly0)) * (H - T - B);
    for (let e = ly0; e <= ly1; e++) {
      el("line", { class: "grid", x1: L, x2: W - R, y1: Y(10 ** e), y2: Y(10 ** e) }, svg);
      const t = el("text", { x: L - 6, y: Y(10 ** e) + 3, "text-anchor": "end" }, svg);
      t.textContent = fmtTime(10 ** e);
    }
    for (let e = Math.ceil(lx0); e <= Math.floor(lx1); e++) {
      el("line", { class: "grid", x1: X(10 ** e), x2: X(10 ** e), y1: T, y2: H - B }, svg);
      const t = el("text", { x: X(10 ** e), y: H - B + 15, "text-anchor": "middle" }, svg);
      t.textContent = fmtN(10 ** e);
    }
    el("line", { class: "ax", x1: L, x2: L, y1: T, y2: H - B }, svg);
    el("line", { class: "ax", x1: L, x2: W - R, y1: H - B, y2: H - B }, svg);
    const xl = el("text", { x: (L + W) / 2, y: H - 6, "text-anchor": "middle" }, svg);
    xl.textContent = "input size n (log scale)";
    const yl = el("text", { x: 12, y: (T + H - B) / 2, transform: `rotate(-90 12 ${(T + H - B) / 2})`, "text-anchor": "middle" }, svg);
    yl.textContent = "time per call (log scale)";
    const curve = (f, cls) => {
      const d = [];
      for (let k = 0; k <= 80; k++) {
        const n = Math.pow(10, lx0 + ((lx1 - lx0) * k) / 80);
        const t = f.at(n);
        if (t > 0 && isFinite(t)) d.push([X(n), Math.max(T - 20, Math.min(H - B, Y(t)))]);
      }
      if (d.length > 1) el("path", { class: cls, d: d.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ") }, svg);
    };
    if (r && r.best) {
      const second = r.alt || r.runner;
      if (second) curve(second, "alt");
      curve(r.best, "fit");
    }
    for (const p of pts) el("circle", { class: "pt", cx: X(p.n), cy: Y(p.t), r: 3.2 }, svg);
    if (r && r.best) {
      const lg = el("g", { class: "lg" }, svg);
      const second = r.alt || r.runner;
      const items = [["pt", "measured (median of 3)"], ["fit", "best fit: " + r.best.cls.label]];
      if (second) items.push(["alt", (r.alt ? "close: " : "next best: ") + second.cls.label]);
      items.forEach(([k, txt], i) => {
        const y = T + 12 + i * 16;
        if (k === "pt") el("circle", { class: "pt", cx: L + 22, cy: y - 4, r: 3.2 }, lg);
        else el("line", { class: k, x1: L + 12, x2: L + 32, y1: y - 4, y2: y - 4 }, lg);
        const t = el("text", { x: L + 40, y }, lg);
        t.textContent = txt;
      });
    }
  }

  // ── gallery
  const results = {};
  function markGallery() {
    if (!lastResult || !lastResult.best || !current) return;
    const g = G.find((x) => x.code === current.code || (x.fix && x.fix.code === current.code));
    if (!g) return;
    const key = g.code === current.code ? g.id : g.id + ":fix";
    results[key] = lastResult.best.cls;
    renderCards();
  }
  function renderCards() {
    $("#cards").innerHTML = G.map((g) => {
      const r = results[g.id], rf = results[g.id + ":fix"];
      const tag = (cls) => `<span class="x" style="--cx:${COLOR[cls.id]}">${esc(cls.label)}</span>`;
      return `<div class="card" data-id="${g.id}"><div class="t"><span>${esc(g.title)}</span>${r ? tag(r) : `<span class="x">measure</span>`}</div>
        <div class="d">${esc(g.note)}</div>
        ${g.fix ? `<div class="fix" data-fix="${g.id}">→ load the fix${rf ? ": " + esc(rf.label) : ""}</div>` : ""}</div>`;
    }).join("");
    document.querySelectorAll(".card").forEach((c) => c.addEventListener("click", (e) => {
      const g = G.find((x) => x.id === c.dataset.id);
      const fix = e.target.closest("[data-fix]");
      load(fix ? { ...g, code: g.fix.code } : g);
      document.querySelectorAll(".card").forEach((x) => x.classList.toggle("on", x === c));
      measure();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }));
  }
  function load(x) {
    $("#code").value = x.code;
    $("#gen").value = x.gen || "ints";
    $("#fresh").checked = !!x.fresh;
    if (x.genCode) $("#gencode").value = x.genCode;
    $("#gencode").hidden = $("#gen").value !== "custom";
  }

  // ── sharing (the code travels in the URL hash; a shared link never runs by itself)
  const b64e = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const b64d = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));
  function saveHash() { history.replaceState(null, "", "#s=" + b64e(JSON.stringify({ code: $("#code").value, gen: $("#gen").value, genCode: $("#gencode").value, fresh: $("#fresh").checked }))); }

  // ── wiring
  $("#go").addEventListener("click", measure);
  $("#stop").addEventListener("click", () => stop("stopped"));
  $("#gen").addEventListener("change", () => { $("#gencode").hidden = $("#gen").value !== "custom"; });
  $("#share").addEventListener("click", () => {
    saveHash();
    const btn = $("#share"), t = btn.textContent;
    const done = () => { btn.textContent = "Copied ✓"; setTimeout(() => (btn.textContent = t), 1200); };
    navigator.clipboard ? navigator.clipboard.writeText(location.href).then(done, done) : done();
  });
  $("#code").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); measure(); }
    else if (e.key === "Tab") {
      e.preventDefault();
      const ta = e.target, s = ta.selectionStart;
      ta.setRangeText("  ", s, ta.selectionEnd, "end");
    }
  });

  renderCards();
  let shared = null;
  try { const m = /#s=([\w-]+)/.exec(location.hash); if (m) shared = JSON.parse(b64d(m[1])); } catch { shared = null; }
  if (shared && typeof shared.code === "string") {
    load(shared);
    const n = $("#notice");
    n.hidden = false; n.className = "notice";
    n.textContent = "Loaded from a link. Read the code first, then press Measure: it runs in your browser.";
    render();
  } else if (!self.ASYMPTOTE_NO_AUTORUN) {
    load(G[0]);
    document.querySelector(".card").classList.add("on");
    measure();
  }
  // Show recorded measurements (used to make the README animation from real data).
  function replay(id, fix, pts, done) {
    stop();
    const g = G.find((x) => x.id === id);
    load(fix ? { ...g, code: g.fix.code } : g);
    current = { code: $("#code").value };
    document.querySelectorAll(".card").forEach((x) => x.classList.toggle("on", x.dataset.id === id));
    points = pts.map(([n, t]) => ({ n, t }));
    userPredict = false;
    running = !done;
    render(done ? "done: calls got slow, so it stopped there" : "measuring…");
    if (done) markGallery();
    running = false;
  }
  window.asymptoteApp = { replay, measure, stop, load, get points() { return points; }, set points(p) { points = p; }, render, get result() { return lastResult; }, results, renderCards, G };
})();
