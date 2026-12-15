#!/usr/bin/env node
// Run the Asymptote test suite in Node: `node tests/node.js`
global.self = global;
const A = require("../fit.js");
const B = require("../bench.js");
require("../gallery.js");
const run = require("./runner.js");

run(A, B, global.ASYMPTOTE_GALLERY, { onResult: (r) => console.log(`${r.ok ? "✓" : "✖"} ${r.name}${r.ok ? "" : "  — " + r.detail}`) }).then((results) => {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} / ${results.length} passed`);
  process.exit(failed ? 1 : 0);
});
