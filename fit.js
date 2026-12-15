/*
 * Asymptote: complexity fitting.
 *
 * Given measurements (n, t) where t is the median time of one call at input size n, decide which growth class
 * explains them: O(1), O(log n), O(n), O(n log n), O(n²), O(n² log n), O(n³), O(2ⁿ).
 *
 * Two steps. The growth degree comes from the log-log slope over the largest 40% of the sizes, which is what
 * "asymptotic" means and is robust to fixed overheads at small n. Then, inside that family (1 vs log n, n vs
 * n log n, n² vs n² log n, polynomial vs exponential), curves t ≈ a·f(n) + c·g(n) + b are fitted with
 * a, c, b ≥ 0 by least squares on the *relative* error (weights 1/t²), g being the usual lower-order term.
 * A log factor is only claimed when the fit without it is clearly worse; otherwise it is named as "close".
 * Zero dependencies; browsers and Node.
 */
function AsymptoteFactory() {
  "use strict";
  const lg = (n) => Math.log2(Math.max(2, n));
  const CLASSES = [
    { id: "1", label: "O(1)", f: () => 1, rank: 0 },
    { id: "logn", label: "O(log n)", f: (n) => lg(n), rank: 1 },
    { id: "n", label: "O(n)", f: (n) => n, rank: 2 },
    { id: "nlogn", label: "O(n log n)", f: (n) => n * lg(n), rank: 3 },
    { id: "n2", label: "O(n²)", f: (n) => n * n, rank: 4 },
    { id: "n2logn", label: "O(n² log n)", f: (n) => n * n * lg(n), rank: 5 },
    { id: "n3", label: "O(n³)", f: (n) => n * n * n, rank: 6 },
  ];
  const SUPS = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", ".": "·" };
  // Exponential class with a fitted base c: t ≈ a·cⁿ + b, c searched on a grid.
  function expClass(c) {
    const label = Math.abs(c - 2) < 0.04 ? "O(2ⁿ)" : `O(${c.toFixed(2)}ⁿ)`;
    return { id: "exp", label, f: (n) => Math.pow(c, Math.min(n, 2000)), rank: 7, base: c };
  }
  function fitExp(points) {
    if (points[points.length - 1].n > 3000) return null;
    let best = null;
    for (let c = 1.05; c <= 4.0001; c += 0.01) {
      const f = fitOne(points, expClass(c));
      if (!best || f.err < best.err) best = f;
    }
    return best;
  }

  // Lower-order term that accompanies each class in practice (allocation, copying, loop overhead).
  const LOWER = { nlogn: (n) => n, n2: (n) => n, n2logn: (n) => n * n, n3: (n) => n * n, exp: (n) => n };

  // Solve a small weighted least-squares system by Gaussian elimination.
  function solve(M, v) {
    const k = v.length, A = M.map((row, i) => [...row, v[i]]);
    for (let c = 0; c < k; c++) {
      let p = c;
      for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-300) return null;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= k; j++) A[r][j] -= f * A[c][j]; }
    }
    return A.map((row, i) => row[k] / row[i]);
  }

  // Fit t ≈ a·f(n) + c·g(n) + b with a, c, b ≥ 0, minimising the relative squared error (weights 1/t²).
  // Non-negativity by enumerating active sets: 2³ − 1 small systems.
  function fitOne(points, cls) {
    const g = LOWER[cls.id];
    const basis = [(n) => cls.f(n)];
    if (g) basis.push(g);
    basis.push(() => 1);
    // Scale each basis column to keep the normal equations well conditioned.
    const cols = basis.map((h) => points.map((p) => h(p.n)));
    const scale = cols.map((col) => Math.max(...col.map(Math.abs)) || 1);
    const ts = points.map((p) => p.t), ws = ts.map((t) => 1 / Math.max(t, 1e-12) ** 2);
    const err = (coef) => {
      let e = 0;
      for (let i = 0; i < ts.length; i++) {
        let y = 0;
        for (let j = 0; j < coef.length; j++) y += coef[j] * cols[j][i];
        const r = (y - ts[i]) / ts[i];
        e += r * r;
      }
      return e / ts.length;
    };
    let best = null;
    const K = basis.length;
    for (let mask = 1; mask < 1 << K; mask++) {
      const idx = [];
      for (let j = 0; j < K; j++) if (mask & (1 << j)) idx.push(j);
      const M = idx.map(() => idx.map(() => 0)), v = idx.map(() => 0);
      for (let i = 0; i < ts.length; i++) {
        const w = ws[i];
        for (let x = 0; x < idx.length; x++) {
          const cx = cols[idx[x]][i] / scale[idx[x]];
          v[x] += w * cx * ts[i];
          for (let y = 0; y < idx.length; y++) M[x][y] += w * cx * (cols[idx[y]][i] / scale[idx[y]]);
        }
      }
      const sol = solve(M, v);
      if (!sol || sol.some((x) => !(x >= 0) || !isFinite(x))) continue;
      const coef = new Array(K).fill(0);
      idx.forEach((j, x) => (coef[j] = sol[x] / scale[j]));
      const e = err(coef);
      if (!best || e < best.e) best = { coef, e };
    }
    if (!best) best = { coef: new Array(K).fill(0), e: Infinity };
    const a = best.coef[0], c = g ? best.coef[1] : 0, b = best.coef[K - 1];
    const nmax = points[points.length - 1].n;
    const lead = a * cls.f(nmax), total = lead + (g ? c * g(nmax) : 0) + b;
    return { cls, a, b, c, lower: g || null, err: best.e, share: total > 0 ? lead / total : 0, at: (n) => a * cls.f(n) + (g ? c * g(n) : 0) + b };
  }

  // Log-log slope over the largest 40% of sizes (at least 4 points), as a Theil–Sen estimate: the median of
  // all pairwise slopes. JIT tier-ups, GC pauses and engine slow-path cliffs move a point or two a lot;
  // a median ignores them where least squares would not.
  function slope(points) {
    const p = points.slice(Math.min(Math.floor(points.length * 0.6), Math.max(0, points.length - 4)));
    if (p.length < 2) return NaN;
    const s = [];
    for (let i = 0; i < p.length; i++)
      for (let j = i + 1; j < p.length; j++)
        s.push(Math.log(Math.max(p[j].t, 1e-12) / Math.max(p[i].t, 1e-12)) / Math.log(p[j].n / p[i].n));
    s.sort((x, y) => x - y);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  // Fit without the lower-order term: t ≈ a·f(n) + b. Used to compare classes inside one family.
  function fitSimple(points, cls) {
    const saved = LOWER[cls.id];
    delete LOWER[cls.id];
    try { return fitOne(points, cls); } finally { if (saved) LOWER[cls.id] = saved; }
  }

  const byId = (id) => CLASSES.find((c) => c.id === id);
  const powClass = (k) => ({ id: "npoly", label: `O(n^${k.toFixed(1)})`, f: (n) => Math.pow(n, k), rank: 6.5 });
  const SQRT = { id: "sqrtn", label: "O(√n)", f: (n) => Math.sqrt(n), rank: 1.5 };

  // The degree comes from the log-log slope over the largest sizes: that is what "asymptotic" means, and it is
  // robust to constant overheads at small n and to lower-order terms. Fits then decide inside a family
  // (1 vs log n, n vs n log n, n² vs n² log n) and give the curve used for drawing and extrapolating.
  function classify(points, opts = {}) {
    const pts = points.filter((p) => p.t > 0 && isFinite(p.t)).sort((a, b) => a.n - b.n);
    if (pts.length < 4) return { best: null, reason: "not enough measurements" };
    const sl = slope(pts);
    const ex = fitExp(pts);
    // For the table and the runner-up: plain a·f(n) + b fits, comparable across classes (a fit with a
    // lower-order term could always imitate the class below it).
    const all = CLASSES.map((c) => fitSimple(pts, c));
    if (ex) all.push(ex);
    const simple = (id) => fitSimple(pts, id === "sqrtn" ? SQRT : byId(id));
    let family, best, alt = null, margin;
    const B = [0.2, 0.75, 1.5, 2.5, 3.5];
    margin = Math.min(...B.map((x) => Math.abs(sl - x)));
    if (sl < 0.2) {
      family = ["1", "logn"];
      const f1 = simple("1"), fl = simple("logn");
      best = fl.err * 1.5 < f1.err && fl.share > 0.3 ? fl : f1;
      // If even the best log curve barely grows over the measured range, O(1) is unambiguous.
      const growth = fl.at(pts[pts.length - 1].n) / Math.max(fl.at(pts[0].n), 1e-12);
      margin = best === f1 && growth < 1.25 ? 0.5 : Math.min(0.5, Math.abs(Math.log(Math.max(fl.err, 1e-9) / Math.max(f1.err, 1e-9))) / 4);
    } else if (sl < 0.75) {
      family = ["sqrtn"];
      best = fitOne(pts, SQRT);
    } else if (sl < 2.5) {
      const [lo, hi] = sl < 1.5 ? ["n", "nlogn"] : ["n2", "n2logn"];
      family = [lo, hi];
      const fl = simple(lo), fh = simple(hi);
      // A log factor is the hardest thing to see in timings (caches and GC add slowly growing factors too):
      // claim it only when the fit without it is clearly (4×) worse.
      if (fl.err <= fh.err * 4) { best = fitOne(pts, byId(lo)); if (fh.err <= fl.err * 1.5 || fl.err > fh.err) alt = fitOne(pts, byId(hi)); }
      else best = fitOne(pts, byId(hi));
    } else if (sl < 3.5) {
      family = ["n3"];
      best = fitOne(pts, byId("n3"));
    } else {
      const poly = fitOne(pts, powClass(Math.round(sl * 2) / 2));
      if (ex && ex.err < poly.err) { family = ["exp"]; best = ex; margin = Math.min(0.5, Math.log(poly.err / Math.max(ex.err, 1e-9)) / 4); }
      else { family = ["npoly"]; best = poly; }
    }
    let confidence = margin >= 0.3 && best.err < 0.1 ? "high" : margin >= 0.12 ? "medium" : "low";
    if (alt && confidence === "high") confidence = "medium";
    if (pts.length < 10) confidence = "low"; // too few sizes for the largest-sizes slope to mean much
    const fits = all.filter((f) => f.cls.id !== best.cls.id).concat([best]).sort((x, y) => x.err - y.err);
    const runner = fits.find((f) => f.cls.id !== best.cls.id && (!alt || f.cls.id !== alt.cls.id));
    return { best, alt, runner, fits, slope: sl, family, confidence, margin, points: pts };
  }

  // Sizes to try: geometric, ~6 per decade, starting at lo.
  function sizes(lo = 8, hi = 1e6, perDecade = 6) {
    const out = [];
    for (let k = 0; ; k++) { const n = Math.round(lo * Math.pow(10, k / perDecade)); if (n > hi) break; if (!out.length || n !== out[out.length - 1]) out.push(n); }
    return out;
  }

  return { CLASSES, classify, fitOne, fitSimple, fitExp, expClass, slope, sizes };
}
if (typeof module !== "undefined" && module.exports) module.exports = AsymptoteFactory();
else if (typeof self !== "undefined") self.Asymptote = AsymptoteFactory();
