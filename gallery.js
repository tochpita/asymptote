// Asymptote's gallery: common JavaScript patterns that are slower than they look, each with its fix.
// `expect` is what the measurement should find in a modern engine (V8); the tests check the fast/slow pairs.
self.ASYMPTOTE_GALLERY = [
  {
    id: "spread-reduce", title: "Spread inside reduce", gen: "ints", fresh: false, expect: "n2",
    note: "Each step copies the whole accumulator, so building an n-element array costs 1 + 2 + … + n.",
    code: `// Collect values with spread: looks functional, copies on every step
function run(arr) {
  return arr.reduce((acc, x) => [...acc, x * 2], []);
}`,
    fix: { expect: "n", code: `function run(arr) {
  return arr.reduce((acc, x) => { acc.push(x * 2); return acc; }, []);
}` },
  },
  {
    id: "indexof-dedupe", title: "Dedupe with indexOf", gen: "ints", fresh: false, expect: "n2",
    note: "indexOf scans from the start for every element. A classic Stack Overflow answer.",
    code: `function run(arr) {
  return arr.filter((x, i) => arr.indexOf(x) === i);
}`,
    fix: { expect: "n", code: `function run(arr) {
  return [...new Set(arr)];
}` },
  },
  {
    id: "includes-intersect", title: "includes() inside filter", gen: "ints", fresh: false, expect: "n2",
    note: "Intersecting two lists with includes scans the second list once per element of the first.",
    code: `function run(arr) {
  const other = arr.slice(0, arr.length >> 1);
  return arr.filter((x) => other.includes(x));
}`,
    fix: { expect: "n", code: `function run(arr) {
  const other = new Set(arr.slice(0, arr.length >> 1));
  return arr.filter((x) => other.has(x));
}` },
  },
  {
    id: "object-keys-count", title: "Object.keys(...).length in a loop", gen: "words", fresh: false, expect: "n2",
    note: "Object.keys builds a fresh array of every key, so counting keys inside the loop is O(n) per step.",
    code: `function run(words) {
  const seen = {};
  for (const w of words) {
    if (Object.keys(seen).length > 1e9) break; // "just a check"
    seen[w] = true;
  }
  return seen;
}`,
    fix: { expect: "n", code: `function run(words) {
  const seen = {};
  let count = 0;
  for (const w of words) {
    if (count > 1e9) break;
    if (!(w in seen)) { seen[w] = true; count++; }
  }
  return seen;
}` },
  },
  {
    id: "splice-remove", title: "splice() while iterating", gen: "ints", fresh: true, expect: "n2",
    note: "Every splice shifts the rest of the array down by one.",
    code: `// Remove the odd numbers in place
function run(arr) {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i] % 2) arr.splice(i, 1);
  }
  return arr;
}`,
    fix: { expect: "n", code: `function run(arr) {
  let w = 0;
  for (let i = 0; i < arr.length; i++) if (arr[i] % 2 === 0) arr[w++] = arr[i];
  arr.length = w;
  return arr;
}` },
  },
  {
    id: "string-concat", title: "String += in a loop", gen: "ints", fresh: false, expect: "n",
    note: "Often called quadratic, but modern engines build strings as ropes, so this is linear in V8, SpiderMonkey and JavaScriptCore.",
    code: `function run(arr) {
  let s = "";
  for (const x of arr) s += x + ",";
  return s;
}`,
  },
  {
    id: "sort", title: "Array.prototype.sort", gen: "ints", fresh: true, expect: "nlogn",
    note: "TimSort in V8: n log n comparisons on random data.",
    code: `function run(arr) {
  return arr.sort((a, b) => a - b);
}`,
  },
  {
    id: "binary-search", title: "Binary search", gen: "sorted", fresh: false, expect: "logn",
    note: "32 lookups into a sorted array. Doubling n adds one step per lookup.",
    code: `function run(a) {
  let found = 0;
  for (let k = 0; k < 32; k++) {
    const target = Math.floor((a.length * (k + 0.5)) / 32);
    let lo = 0, hi = a.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid] < target) lo = mid + 1;
      else if (a[mid] > target) hi = mid - 1;
      else { found++; break; }
    }
  }
  return found;
}`,
  },
  {
    id: "fib", title: "Naive Fibonacci", gen: "number", fresh: false, expect: "exp",
    note: "Two recursive calls per level: about φⁿ ≈ 1.618ⁿ calls.",
    code: `function fib(n) {
  return n < 2 ? n : fib(n - 1) + fib(n - 2);
}`,
    fix: { expect: "n", code: `function fib(n) {
  let a = 0, b = 1;
  for (let i = 0; i < n; i++) [a, b] = [b, (a + b) % 1000000007];
  return a;
}` },
  },
  {
    id: "matmul", title: "Matrix multiplication", gen: "matrix", fresh: false, expect: "n3",
    note: "Three nested loops over an n × n matrix.",
    code: `function run(m) {
  const n = m.length, out = [];
  for (let i = 0; i < n; i++) {
    const row = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const a = m[i][k], mk = m[k];
      for (let j = 0; j < n; j++) row[j] += a * mk[j];
    }
    out.push(row);
  }
  return out;
}`,
  },
];
