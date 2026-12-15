/*
 * Asymptote: the measuring worker. It runs the user's function on inputs of growing size and reports the median
 * time per call. Inputs are generated outside the timed region; results are folded into a sink so the JIT
 * can't drop the call. Runs in a Web Worker, so the page can kill it when a call takes too long.
 *
 * In:  { code, gen, genCode, fresh, sizes, maxCallMs, targetMs, maxTotalMs }
 * Out: { type: "point", n, t, calls } … { type: "done", reason } | { type: "error", message }
 */
"use strict";
let sink = 0;
function consume(r) {
  if (typeof r === "number") sink = (sink + r) | 0;
  else if (r && typeof r === "object") sink = (sink + (r.length | 0) + (r.size | 0)) | 0;
  else if (typeof r === "string") sink = (sink + r.length) | 0;
  else if (r) sink = (sink + 1) | 0;
}
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const GENS = {
  ints: (n, r) => { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = Math.floor(r() * n); return a; },
  sorted: (n) => { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = i; return a; },
  floats: (n, r) => { const a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = r(); return Array.from(a); },
  string: (n, r) => { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = String.fromCharCode(97 + Math.floor(r() * 26)); return a.join(""); },
  words: (n, r) => { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = "w" + Math.floor(r() * n * 4).toString(36); return a; },
  number: (n) => n,
  matrix: (n, r) => { const m = []; for (let i = 0; i < n; i++) { const row = new Array(n); for (let j = 0; j < n; j++) row[j] = r(); m.push(row); } return m; },
};

function entryName(code) {
  const names = [];
  const re = /(?:^|[\s;{}])(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g;
  for (const m of code.matchAll(re)) names.push(m[1] || m[2]);
  if (!names.length) throw new Error("define a function, e.g. function run(input) { … }");
  return names.includes("run") ? "run" : names[names.length - 1];
}
function compile(code) {
  const name = entryName(code);
  const fn = new Function(`${code}\n;return ${name};`)();
  if (typeof fn !== "function") throw new Error(`${name} is not a function`);
  return fn;
}
function compileGen(code) {
  const g = new Function(`return (${code});`)();
  if (typeof g !== "function") throw new Error("the generator must be a function of n, e.g. n => Array.from({ length: n }, (_, i) => i)");
  return (n, r) => g(n, r);
}

function measure(msg, post) {
  const { code, gen, genCode, fresh = true, sizes, maxCallMs = 250, targetMs = 40, maxTotalMs = 25000, perSizeMs = 3000 } = msg;
  let fn, mk;
  try { fn = compile(code); mk = gen === "custom" ? compileGen(genCode) : GENS[gen]; if (!mk) throw new Error("unknown input generator " + gen); }
  catch (err) { post({ type: "error", message: err.message }); return; }
  const now = () => performance.now();
  const startAll = now();
  const r = mulberry32(42);
  try {
    for (let k = 0; k < 30; k++) consume(fn(mk(Math.min(16, sizes[0]), r)));
    for (const n of sizes) {
      const startSize = now();
      const first = mk(n, r);
      let t = now();
      consume(fn(first));
      const single = now() - t;
      if (single > maxCallMs * 3) { post({ type: "point", n, t: single, calls: 1 }); post({ type: "done", reason: "slow" }); return; }
      const per = [];
      for (let round = 0; round < 3; round++) {
        let calls = 0, timed = 0;
        while (timed < targetMs && now() - startSize < perSizeMs) {
          const est = Math.max(single, 0.0005);
          const want = Math.max(1, Math.min(Math.ceil((targetMs - timed) / est), 200000));
          if (fresh) {
            const batch = Math.max(1, Math.min(want, Math.floor(3e6 / Math.max(n, 1))));
            const inputs = new Array(batch);
            for (let i = 0; i < batch; i++) inputs[i] = mk(n, r);
            const s = now();
            for (let i = 0; i < batch; i++) consume(fn(inputs[i]));
            timed += now() - s; calls += batch;
          } else {
            const s = now();
            for (let i = 0; i < want; i++) consume(fn(first));
            timed += now() - s; calls += want;
          }
        }
        if (calls) per.push(timed / calls);
      }
      per.sort((a, b) => a - b);
      const med = per[Math.floor(per.length / 2)];
      post({ type: "point", n, t: med, calls: per.length });
      if (med > maxCallMs) { post({ type: "done", reason: "slow" }); return; }
      if (now() - startAll > maxTotalMs) { post({ type: "done", reason: "time" }); return; }
    }
    post({ type: "done", reason: "sizes", sink });
  } catch (err) {
    post({ type: "error", message: (err && err.message) || String(err) });
  }
}

if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) self.onmessage = (e) => measure(e.data, (m) => self.postMessage(m));
else if (typeof module !== "undefined" && module.exports) module.exports = { measure, GENS, entryName };
else if (typeof self !== "undefined") self.AsymptoteBench = { measure, GENS, entryName };
