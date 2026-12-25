const test = require("node:test");
const assert = require("node:assert/strict");
const { validate, bad } = require("../viewer/validate.js");
const a = require("../examples/a.json"),
  b = require("../examples/b.json");
test("the two bundled recordings contain all selectable cases", () => {
  validate(a);
  validate(b);
});
test("the opening example exposes the W2 subtotal in W0 scratch", () => {
  const r = a.runs.find((r) => r.variant === "submitted" && r.threads === 8 && bad(r));
  const [first, , third] = r.lanes;
  assert.equal(first.scratch, 64);
  assert.equal(third.spans[0][3], 128);
  assert.equal(Math.abs(third.retained), 0);
  assert.notEqual(third.sent, third.retained);
});
test("corrected captures keep all subtotals outside scratch", () => {
  for (const { runs } of [a, b])
    for (const run of runs) {
      if (run.depth || run.variant !== "corrected") continue;
      assert.equal(bad(run), false);
      for (const l of run.lanes) {
        assert.equal(l.sent, l.retained);
        assert.ok(l.spans[0][3] + 4 <= run.lanes[0].scratch);
      }
    }
});
test("malformed and incomplete recordings are rejected", () => {
  for (const mutate of [
    (d) => d.runs.shift(),
    (d) => (d.runs[0].lanes[0].end = Infinity),
    (d) => (d.runs[0].lanes[0].scratch = "<script>"),
    (d) => (d.runs[0].lanes[0].spans[0][3] = -1),
    (d) => (d.runs[0].lanes[0].spans[0][2] = 0),
    (d) => (d.runs[0].lanes[0].first = null),
    (d) => d.runs.push(d.runs[0]),
    (d) => (d.extra = "unexpected metadata"),
    (d) => (d.base = "other"),
  ]) {
    const trace = structuredClone(a);
    mutate(trace);
    assert.throws(() => validate(trace));
  }
});
