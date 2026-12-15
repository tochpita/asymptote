# Asymptote

**Paste a JavaScript function, get its Big-O. Measured, not guessed.**

### ▶ [Try it in your browser](https://tochpita.github.io/asymptote/)

![Asymptote measuring a function: points on a log-log chart, the fitted O(n²) curve, and the verdict](docs/demo.gif)

Asymptote runs your function on inputs of growing size in a Web Worker, times it carefully, and fits the timings to complexity classes: O(1), O(log n), O(√n), O(n), O(n log n), O(n²), O(n² log n), O(n³), polynomial, and exponential (with the base: naive Fibonacci comes out as **O(1.62ⁿ)**, the golden ratio). It shows the points on a log-log chart with the fitted curve, how sure it is, and how long the function would take at a size you type in.

It's for the code review question "is this accidentally quadratic?", answered with a measurement instead of an argument.

## The gallery: slower than they look

Click any card to measure it, then click **load the fix** to measure the fix. All results are from a real run in Chrome/V8 (the test suite checks each one on your machine).

| Pattern | Measured | Fix | Measured |
|---|---|---|---|
| `arr.reduce((acc, x) => [...acc, x], [])` | **O(n²)** | `acc.push(x); return acc` | O(n) |
| `arr.filter((x, i) => arr.indexOf(x) === i)` | **O(n²)** | `[...new Set(arr)]` | O(n) |
| `a.filter(x => b.includes(x))` | **O(n²)** | `const s = new Set(b); a.filter(x => s.has(x))` | O(n) |
| `Object.keys(obj).length` inside a loop | **O(n²)** | keep a counter | O(n) |
| `arr.splice(i, 1)` while iterating | **O(n²)** | two-pointer compaction | O(n) |
| `fib(n - 1) + fib(n - 2)` | **O(1.62ⁿ)** | loop | O(n) |
| `s += x` in a loop | O(n): engines use ropes, so this one is a myth | | |
| `arr.sort((a, b) => a - b)` | O(n log n) | | |
| binary search | O(log n) | | |
| matrix multiplication | O(n³) | | |

## Use it on your own code

Your function gets **one input of size n**. Pick what that input is:

- an array of n random integers, sorted integers, floats, or words
- a string of n letters
- the number n itself (for things like `fib(n)`)
- an n × n matrix
- a custom generator: any `n => ...` expression

If your function **changes its input** (sorts it in place, splices it), tick *fresh input every call* so every call gets a new copy. Generating it is never part of the timing.

The function called is `run` if you define one, otherwise the last function in the box. Helpers can sit above it.

## How it works

1. **Sizes.** n grows geometrically, about 6 sizes per decade (14 for "the number n", where exponential code blows up fast), up to 10⁶.
2. **Timing.** After a warm-up so the JIT has compiled your code, each size runs in batches long enough (≈40 ms) for the timer's resolution not to matter. Three rounds per size; the median is kept. Measuring stops once one call takes more than 250 ms or after 25 s in total, and a watchdog kills the worker if a single call hangs.
3. **Degree.** The growth degree comes from the log-log slope over the largest 40% of sizes. Asymptotic means "for large n", and small sizes are dominated by fixed overheads. The slope is a Theil–Sen estimate (median of pairwise slopes), so a JIT tier-up or a GC pause in one point doesn't move it.
4. **Class.** Within that degree, curves `t ≈ a·f(n) + c·g(n) + b` are fitted with a, c, b ≥ 0 by least squares on the *relative* error, where g is the usual lower-order term (for example n² + n). This decides O(n) vs O(n log n), O(1) vs O(log n), and polynomial vs exponential, and gives the curve for the chart and the extrapolation.
5. **Honesty about log factors.** A log factor is the hardest thing to see in timings: caches and allocation also add slowly growing factors. Asymptote only claims O(n log n) over O(n) when the fit without the log is clearly (4×) worse. Otherwise it reports O(n) and says "or O(n log n): a log factor is within the noise".

### Limits

- It measures **your machine, your engine, your input distribution**. Quicksort on sorted input, hash tables with colliding keys: the worst case only shows up if the generator produces it. Use a custom generator for that.
- Timings above ~10⁶ elements start measuring the memory hierarchy as much as the algorithm.
- Very fast O(n²) code (a `memmove` per step) may look linear until n is large enough for the quadratic term to dominate. If the verdict is O(n) with low confidence, raise the sizes with a custom generator.

## Privacy and safety

Everything runs in your browser. Nothing is uploaded. Your code runs in a Web Worker that the page can terminate at any time. A shared link (**Copy link**) puts the code in the URL fragment, which never reaches a server, and **a link never runs code by itself**: it loads the code and waits for you to read it and press Measure.

## Tests

[Run the test suite in your browser](https://tochpita.github.io/asymptote/tests/). Part 1 checks the fitting on synthetic timings with noise: every class is recovered in at least 28 of 30 trials, and exponential bases are recovered to ±0.03. Part 2 measures every gallery pattern and its fix on your machine. Or run `node tests/node.js`.

## Files

| File | What it is |
|---|---|
| `fit.js` | Classification: slope, constrained least squares, model selection |
| `bench.js` | Measurement worker: input generators, batching, medians, budgets |
| `gallery.js` | The patterns and their fixes |
| `app.js`, `index.html`, `style.css` | The page |

No dependencies, no build step. MIT licensed.
