"use strict";

const names = ["stock", "submitted", "corrected"];
const bad = (r) => !r.depth && Math.abs(r.value - Math.log(128)) > 1e-5;

// The UI describes a specific set of experiments. Check the whole matrix before
// replacing the current capture. No free-form strings are part of this format.
function validate(data) {
  function test(ok) {
    if (!ok) throw new Error("Expected a complete b13368 workers.json from capture/run.py.");
  }
  function fields(record, allowed) {
    test(record && typeof record === "object" && !Array.isArray(record));
    test(
      Object.keys(record).length === allowed.length &&
        allowed.every((key) => Object.prototype.hasOwnProperty.call(record, key)),
    );
  }
  const num = (x) => Number.isSafeInteger(x) && x >= 0 && x <= 1e12;
  const value = (x) => Number.isFinite(x) && Math.abs(x) <= 3.403e38;
  fields(data, ["base", "runs"]);
  test(data.base === "7b923e60af99239b876f33c192b736623ab573cf");
  test(Array.isArray(data.runs) && data.runs.length >= 24 && data.runs.length <= 30);
  const seen = new Set();
  for (const r of data.runs) {
    fields(r, ["variant", "threads", "depth", "trial", "value", "lanes", "duration"]);
    test(names.includes(r.variant) && [4, 8].includes(r.threads) && [0, 512, 4096, 8192].includes(r.depth));
    test(num(r.trial) && r.trial > 0 && num(r.duration) && r.duration > 0 && value(r.value));
    test(Array.isArray(r.lanes) && r.lanes.length === r.threads);
    const key = [r.variant, r.threads, r.depth, bad(r)].join("/");
    test(!seen.has(key));
    seen.add(key);
    const rows = (r.depth || 64) / r.threads;
    for (const [i, l] of r.lanes.entries()) {
      fields(l, ["first", "limit", "scratch", "arrive", "release", "end", "sent", "retained", "spans"]);
      test(l.first === i * rows && l.limit === l.first + rows);
      test(
        [l.scratch, l.arrive, l.release, l.end].every(num) &&
          l.arrive <= l.release &&
          l.release <= l.end &&
          l.end <= r.duration,
      );
      test(
        value(l.sent) &&
          value(l.retained) &&
          Array.isArray(l.spans) &&
          l.spans.length === (r.depth ? 16 : 1),
      );
      let previous = 0;
      for (const [j, s] of l.spans.entries()) {
        test(Array.isArray(s) && s.length === 4 && s.every(num));
        test(previous <= s[0] && s[0] <= s[1] && s[1] <= s[2] && s[2] <= l.arrive);
        previous = s[2];
        test(s[3] % 4 === 0);
        if (i > 0) test(s[3] >= r.lanes[i - 1].spans[j][3] + (r.depth ? 520 : 4));
      }
    }
    test(Math.min(...r.lanes.map((l) => l.spans[0][0])) === 0);
    test(Math.max(...r.lanes.map((l) => l.end)) === r.duration);
  }
  for (const v of names)
    for (const t of [4, 8])
      for (const d of [0, 512, 4096, 8192]) {
        test(data.runs.some((r) => r.variant === v && r.threads === t && r.depth === d));
      }
}

// Node's standard library test runner can exercise the same validation as the page.
if (typeof module !== "undefined" && module.exports) module.exports = { validate, bad };
