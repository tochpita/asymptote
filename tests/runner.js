// Shared test runner for the browser (tests/index.html) and Node (`node tests/node.js`).
// Part 1 checks the fitting on synthetic timings; part 2 measures real code (every gallery pattern and its fix).
async function runAsymptoteTests(A, B, G, opts = {}) {
  const results = [];
  const test = async (name, fn) => {
    try { const d = await fn(); results.push({ name, ok: d === true || d === undefined, detail: d === true || d === undefined ? "" : String(d) }); }
    catch (e) { results.push({ name, ok: false, detail: "threw: " + e.message }); }
    if (opts.onResult) await opts.onResult(results[results.length - 1]);
  };
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());

  await test("sizes are geometric, distinct and bounded", () => {
    const s = A.sizes(8, 1e6, 6);
    return (s[0] === 8 && s[s.length - 1] <= 1e6 && s.every((x, i) => i === 0 || x > s[i - 1]) && s.length >= 30) || s.join(",");
  });

  // ── fitting on synthetic data: t = a·c(n) + b, with 8% multiplicative noise
  const synth = (f, a, b, ns, noise = 0.08) => ns.map((n) => ({ n, t: (a * f(n) + b) * Math.exp(noise * gauss()) }));
  const CASES = [
    ["1", (n) => 1, 1e-4, 0, A.sizes(8, 1e6)],
    ["logn", (n) => Math.log2(n), 2e-5, 1e-5, A.sizes(8, 1e6)],
    ["n", (n) => n, 1e-6, 2e-5, A.sizes(8, 1e6)],
    ["nlogn", (n) => n * Math.log2(n), 3e-6, 1e-5, A.sizes(8, 1e6)],
    ["n2", (n) => n * n, 1e-6, 1e-4, A.sizes(8, 2e4)],
    ["n3", (n) => n * n * n, 1e-6, 1e-4, A.sizes(8, 600, 10)],
  ];
  for (const [id, f, a, b, ns] of CASES) {
    await test(`synthetic ${id}: recovered in ≥ 28 of 30 noisy trials`, () => {
      let ok = 0, wrong = {};
      for (let k = 0; k < 30; k++) {
        const r = A.classify(synth(f, a, b, ns));
        if (r.best.cls.id === id) ok++; else wrong[r.best.cls.id] = (wrong[r.best.cls.id] || 0) + 1;
      }
      return ok >= 28 || `${ok}/30, got ${JSON.stringify(wrong)}`;
    });
  }
  await test("exponential: the base is recovered (φ = 1.618 and 2)", () => {
    for (const c of [1.618, 2]) {
      const ns = []; for (let n = 4; n <= 40; n += 2) ns.push(n);
      const r = A.classify(synth((n) => Math.pow(c, n), 1e-7, 1e-4, ns, 0.05));
      if (r.best.cls.id !== "exp" || Math.abs(r.best.cls.base - c) > 0.03) return `c=${c}: ${r.best.cls.label}`;
    }
  });
  await test("a constant with noise is O(1) with high confidence", () => {
    const r = A.classify(synth(() => 1, 3e-4, 0, A.sizes(8, 1e6), 0.1));
    return (r.best.cls.id === "1" && r.confidence === "high") || `${r.best.cls.label} ${r.confidence}`;
  });
  await test("a cache-like drift (n^1.08) is reported as O(n), naming n log n as close", () => {
    const r = A.classify(synth((n) => Math.pow(n, 1.08), 1e-6, 1e-5, A.sizes(8, 1e6), 0.04));
    return (r.best.cls.id === "n" && r.alt && r.alt.cls.id === "nlogn") || `${r.best.cls.label}, alt ${r.alt && r.alt.cls.label}`;
  });
  await test("entry point: prefers run, else the last function defined", () => {
    const e = B.entryName;
    const cases = [["function helper(){}\nfunction run(a){}", "run"], ["function fib(n){ return fib(n-1) }", "fib"], ["const go = (a) => a.length", "go"], ["function a(){}\nconst b = function(){}", "b"]];
    for (const [code, want] of cases) if (e(code) !== want) return `${JSON.stringify(code)} → ${e(code)}`;
  });

  // ── real measurements (synchronous, on this thread, with a smaller budget than the app)
  if (opts.skipReal) return results;
  const real = (code, gen, fresh, hi = 2e5) => {
    const pts = [];
    let error = null;
    B.measure({ code, gen, fresh, sizes: A.sizes(gen === "number" ? 4 : 8, hi, gen === "number" ? 14 : gen === "matrix" ? 10 : 6), targetMs: 15, maxCallMs: 120, maxTotalMs: 7000, perSizeMs: 1200 },
      (m) => { if (m.type === "point") pts.push({ n: m.n, t: m.t }); if (m.type === "error") error = m.message; });
    if (error) throw new Error(error);
    return A.classify(pts);
  };
  const matches = (r, expect) => r.best && (r.best.cls.id === expect || (r.alt && r.alt.cls.id === expect));
  // Timings are noisy (GC, other tabs, thermal throttling): a measured test gets one retry before it fails.
  const retry = (fn) => () => { const first = fn(); if (first === undefined || first === true) return first; const second = fn(); return second === undefined || second === true ? second : `${second} (and on the first try: ${first})`; };
  for (const g of G) {
    await test(`measured: ${g.title} → ${A.CLASSES.find((c) => c.id === g.expect)?.label || "exponential"}`, retry(() => {
      const r = real(g.code, g.gen, g.fresh);
      if (!matches(r, g.expect)) return `got ${r.best && r.best.cls.label} (${r.confidence}), slope ${r.slope && r.slope.toFixed(2)}`;
      if (g.expect === "exp" && Math.abs(r.best.cls.base - 1.618) > 0.08) return `base ${r.best.cls.base}`;
    }));
    if (g.fix) await test(`measured: ${g.title}, fixed → ${A.CLASSES.find((c) => c.id === g.fix.expect).label}`, retry(() => {
      const r = real(g.fix.code, g.gen, g.fresh, g.gen === "number" ? 1e5 : 2e5);
      if (!matches(r, g.fix.expect)) return `got ${r.best && r.best.cls.label} (${r.confidence}), slope ${r.slope && r.slope.toFixed(2)}`;
    }));
  }
  await test("errors in user code are reported, not thrown", () => {
    let msg = null;
    B.measure({ code: "function run(a) { return a.nope.x; }", gen: "ints", fresh: false, sizes: [8, 16] }, (m) => { if (m.type === "error") msg = m.message; });
    return !!msg || "no error message";
  });
  return results;
}
if (typeof module !== "undefined" && module.exports) module.exports = runAsymptoteTests;
