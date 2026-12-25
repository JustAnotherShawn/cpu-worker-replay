"use strict";
const $ = (id) => document.getElementById(id);
const builtins = ["a", "b"].map((id) => JSON.parse($(id).textContent));
const fmt = (n) => n.toLocaleString("en-US"),
  us = (n) => (n / 1000).toFixed(n < 100000 ? 2 : 1),
  val = (x) => x.toFixed(5);

const changed = (l) => l.sent !== l.retained;
const buttons = (id, fn) => Array.from($(id).children).forEach((b, i) => (b.onclick = () => fn(i)));
const mark = (id, k) =>
  Array.from($(id).children).forEach((b, i) => b.setAttribute("aria-pressed", i === k));
let pack = builtins[0],
  run,
  attention = false,
  build = 1,
  threads = 8,
  selected = 2,
  time = 0,
  playing = false,
  frameId,
  last,
  points,
  head = 0;
let wantFail = true,
  candidates = [];
const percent = (n) => (100 * n) / run.duration;
const h = (a, b, c) =>
  "<" +
  a +
  ' class="' +
  c +
  '" style="left:' +
  percent(b[0]) +
  "%;width:" +
  percent(b[1] - b[0]) +
  '%"></' +
  a +
  ">";
function status(l) {
  if (time < l.spans[0][0]) return "Pending";
  if (time >= l.end) return "Done";
  if (time >= l.release) return attention || l === run.lanes[0] ? "Reduce" : "Return";
  if (time >= l.arrive) return "Barrier";
  for (let j = 0; j < l.spans.length; j++) {
    const [s, w, f] = l.spans[j];
    if (time >= s && time < w) return attention ? "Head " + j : "Compute";
    if (time >= w && time < f) return "Write";
  }
  return "Between";
}
function selectRun() {
  stop();
  mark("build", build);
  mark("task", +attention);
  mark("workers", threads === 8 ? 1 : 0);
  $("samples").hidden = attention;
  $("depths").hidden = $("memcontrols").hidden = !attention;
  $("subtitle").textContent = attention
    ? "Follow 16 query heads as workers scan their KV rows and merge the partials."
    : "Follow 64 training examples from each worker’s scratch space to the final loss.";
  $("context").textContent = [
    "Stock · Original llama.cpp b13368 implementation.",
    "Submitted v1 · Historical patch. The authors fixed the loss overlap in v2.",
    "Corrected · Our change to v1 isolates each subtotal and restores the original reduction.",
  ][build];
  candidates = pack.runs.filter(
    (r) =>
      r.variant === names[build] &&
      r.threads === threads &&
      r.depth === (attention ? +$("depth").value : 0),
  );
  run = candidates.find((r) => bad(r) === wantFail) || candidates[0];
  $("sample").replaceChildren(...candidates.map((r, i) => new Option(bad(r) ? "Mismatch" : "Match", i)));
  $("sample").selectedIndex = candidates.indexOf(run);
  $("sample").disabled = candidates.length < 2;
  const diff = run.lanes.findIndex(changed);
  selected = diff >= 0 ? diff : Math.min(selected, threads - 1);
  time = run.duration;
  $("trial").textContent = "Trial " + run.trial + "  /  " + us(run.duration) + " µs";
  const stat = (title, v, cls = "") =>
    '<div class="stat"><span class="label">' +
    title +
    '</span><div class="num ' +
    cls +
    '">' +
    v +
    "</div></div>";
  const waits = run.lanes.map((l) => l.release - l.arrive),
    worst = Math.max(...waits);
  const stride = run.lanes[1].spans[0][3] - run.lanes[0].spans[0][3];
  $("stats").innerHTML =
    (attention
      ? stat("Partial payload", "520 B") +
        stat("Worker stride", stride + " B") +
        stat("KV rows / worker", fmt(run.depth / threads))
      : stat("Final loss", val(run.value), bad(run) ? "alert" : "good") +
        stat("Expected loss", val(Math.log(128))) +
        stat(
          "Subtotals changed",
          run.lanes.filter(changed).length + " / " + threads,
          diff >= 0 ? "alert" : "good",
        )) + stat("Longest barrier", us(worst) + " µs", "amber");
  points = [0, run.duration];
  let markup = "";
  for (let i = 0; i <= 5; i++)
    markup +=
      '<span style="left:' +
      20 * i +
      '%">' +
      ((i * run.duration) / 5000).toFixed(run.duration < 100000 ? 1 : 0) +
      (i === 5 ? " µs" : "") +
      "</span>";
  $("axis").innerHTML = markup;
  $("lanes").innerHTML = run.lanes
    .map((l, i) => {
      let bars = "";
      for (const [s, w, f] of l.spans) {
        points.push(s, w, f);
        bars += h("i", [s, w], "") + h("b", [w, f], changed(l) ? "store bad" : "store");
      }
      points.push(l.arrive, l.release, l.end);
      bars += h("i", [l.arrive, l.release], "wait") + h("b", [l.release, l.end], "after");
      return (
        '<button class="lane" aria-label="Inspect worker ' +
        i +
        '"><span class="' +
        (changed(l) ? "alert" : "") +
        '">W' +
        i +
        '</span><span class="track">' +
        bars +
        '<span class="cover"></span><span class="cursor"></span></span><em></em></button>'
      );
    })
    .join("");
  points = [...new Set(points)].sort((a, b) => a - b);
  buttons("lanes", selectWorker);
  drawMemory();
  inspect();
  paint();
}
function selectWorker(i) {
  selected = i;
  drawMemory();
  inspect();
  paint();
}
function inspect() {
  mark("lanes", selected);
  mark("slots", selected);
  const l = run.lanes[selected],
    e = l.spans[attention ? head : 0];
  $("who").textContent = "Worker " + selected;
  $("rowrange").textContent = (attention ? "KV " : "Rows ") + fmt(l.first) + "–" + fmt(l.limit - 1);
  const kv = (k, v, cls = "") =>
    '<div class="kv"><span>' + k + '</span><span class="' + cls + '">' + v + "</span></div>";
  const lost = changed(l);
  $("inspect").innerHTML =
    kv("First compute", us(l.spans[0][0]) + " µs") +
    kv("Barrier entry", us(l.arrive) + " µs") +
    kv("Inside barrier", us(l.release - l.arrive) + " µs", "amber") +
    kv("Scratch start", "+" + fmt(l.scratch) + " B") +
    (attention
      ? kv("Head " + head + " write", us(e[1]) + " µs") + kv("Partial offset", "+" + fmt(e[3]) + " B")
      : kv("Subtotal offset", "+" + fmt(e[3]) + " B") +
        kv("Before store", val(l.sent)) +
        kv("After graph", val(l.retained), lost ? "alert" : "good"));
  const alias = run.lanes.findIndex((v) => v.scratch <= e[3] && v.scratch + 512 > e[3]);
  const note = $("why");
  note.classList.toggle("danger", lost);
  if (attention)
    note.textContent =
      "W" +
      selected +
      " writes one partial for each query head. After the barrier it merges " +
      16 / threads +
      " heads, reading a partial from each worker per head.";
  else if (alias >= 0)
    note.textContent =
      "W" +
      selected +
      "’s subtotal sits inside W" +
      alias +
      "’s scratch buffer. " +
      (lost ? "It changed before the graph returned." : "The recorded value survived this run.");
  else if (l.scratch <= run.lanes[threads - 1].spans[0][3])
    note.textContent =
      "W0’s scratch overlaps other subtotal slots. Inspect the highlighted slots below to see which values changed.";
  else
    note.textContent =
      "This subtotal is outside every scratch buffer. The first scratch buffer begins at byte " +
      run.lanes[0].scratch +
      ".";
}
function drawMemory() {
  const L = run.lanes,
    col = attention ? head : 0;
  const starts = L.map((l) => l.spans[col][3]),
    base = attention ? starts[0] : 0;
  const block = +$("block").value;
  const end = attention ? starts[threads - 1] + 520 : Math.max(starts[threads - 1] + 4, L[0].scratch + 512);
  const style = (start, width) =>
    "left:" + ((start - base) * 100) / (end - base) + "%;width:" + (width * 100) / (end - base) + "%";
  const band = (k, body) =>
    '<div class="memrow"><span>' + k + '</span><div class="memtrack">' + body + "</div></div>";
  const result = starts
    .map((x, i) => {
      const klass =
        (attention ? "" : x >= L[0].scratch ? "conflict " : "") + (i === selected ? " highlight" : "");
      return (
        '<b class="' +
        klass +
        '" data-worker="' +
        i +
        '" style="' +
        style(x, attention ? 520 : 4) +
        '" title="W' +
        i +
        " · byte " +
        x +
        '"></b>'
      );
    })
    .join("");
  $("memtitle").textContent = attention
    ? "Partial results · head " + head
    : "Subtotal slots and W0 scratch";
  const scratch = '<i class="selected" style="' + style(L[0].scratch, 512) + '"></i>';
  let overlap = 0,
    edges = "";
  if (attention) {
    for (let i = 1; i < threads; i++) {
      if (Math.floor((starts[i - 1] + 519) / block) === Math.floor(starts[i] / block)) {
        ++overlap;
        edges += '<b class="conflict" style="' + style(starts[i] - (starts[i] % block), block) + '"></b>';
      }
    }
    $("memory").innerHTML = band("Payloads", result) + band("Shared lines", edges);
    $("explain").textContent =
      overlap +
      " of " +
      (threads - 1) +
      " adjacent pairs in this head touch the same modelled " +
      block +
      " B line. Their payload bytes are disjoint. This geometry alone cannot establish cache contention.";
  } else {
    const collisions = starts.filter((x) => x >= L[0].scratch && x < L[0].scratch + 512).length;
    $("memory").innerHTML = band("Subtotals", result) + band("W0 scratch", scratch + result);
    $("explain").textContent =
      "Bytes 0–" +
      fmt(end - 1) +
      " of the workspace. " +
      (collisions
        ? collisions +
          " subtotal slots fall inside W0’s scratch buffer. Coral markers show the overlap, even when the value survived."
        : "All subtotal slots end before W0’s scratch begins. Each marker represents a four-byte float.");
  }
  $("slots").style.setProperty("--cols", threads);
  $("slots").innerHTML = L.map(
    (l, i) =>
      '<button class="slot ' +
      (changed(l) ? "lost" : "") +
      '" aria-label="Inspect slot ' +
      i +
      '"><strong>W' +
      i +
      '</strong><span class="muted">+' +
      fmt(starts[i]) +
      ' B</span><span class="' +
      (changed(l) ? "alert" : "good") +
      '">' +
      (attention ? "520 B" : changed(l) ? "Changed" : "Retained") +
      "</span></button>",
  ).join("");
  buttons("slots", selectWorker);
  mark("slots", selected);
}
function paint() {
  const f = time / run.duration;
  $("seek").value = Math.round(f * 10000);
  $("clock").textContent = us(time) + " µs";
  $("start").disabled = $("back").disabled = time <= 0;
  $("next").disabled = time >= run.duration;
  for (let i = 0; i < threads; i++) {
    const line = $("lanes").children[i],
      l = run.lanes[i];
    line.querySelector(".cover").style.width = 100 * (1 - f) + "%";
    line.querySelector(".cursor").style.left = "calc(" + 100 * f + "% - 1px)";
    line.querySelector("em").textContent = status(l);
    $("slots").children[i].classList.toggle("pending", time < l.spans[attention ? head : 0][2]);
  }
  for (const marker of $("memory").querySelectorAll("[data-worker]")) {
    const lane = run.lanes[Number(marker.dataset.worker)];
    marker.classList.toggle("dimmed", time < lane.spans[attention ? head : 0][2]);
  }
  const bar = $("memory").querySelector("i");
  if (bar)
    bar.classList.toggle("active", time >= run.lanes[0].spans[0][0] && time < run.lanes[0].spans[0][1]);
  const l = run.lanes[selected];
  $("readout").textContent = status(l) + " · " + us(time) + " µs";
}
function stop() {
  playing = false;
  cancelAnimationFrame(frameId);
  $("play").textContent = "▶ Play";
}
function tick(now) {
  if (!playing) return;
  time = Math.min(run.duration, time + (Math.max(0, now - last) * run.duration) / (1000 * +$("pace").value));
  last = now;
  paint();
  if (time >= run.duration) stop();
  else frameId = requestAnimationFrame(tick);
}
function jump(v) {
  stop();
  time = v;
  paint();
}
$("play").onclick = () => {
  if (playing) return stop();
  if (time >= run.duration) jump(0);
  last = performance.now();
  playing = true;
  $("play").textContent = "Ⅱ Pause";
  frameId = requestAnimationFrame(tick);
};
$("seek").oninput = () => jump((+$("seek").value * run.duration) / 10000);
$("start").onclick = () => jump(0);
$("back").onclick = () => jump([...points].reverse().find((v) => v < time) ?? 0);
$("next").onclick = () => jump(points.find((v) => v > time) ?? run.duration);
buttons("task", (i) => {
  attention = !!i;
  selectRun();
});
buttons("workers", (i) => {
  threads = i ? 8 : 4;
  selectRun();
});
buttons("build", (i) => {
  build = i;
  selectRun();
});
$("sample").onchange = () => {
  wantFail = bad(candidates[+$("sample").value]);
  selectRun();
};
$("depth").onchange = selectRun;
for (let i = 0; i < 16; i++) $("head").add(new Option(i, i));
$("head").onchange = $("block").onchange = () => {
  head = +$("head").value;
  drawMemory();
  inspect();
  paint();
};
$("capture").onchange = () => {
  pack = builtins[$("capture").selectedIndex];
  selectRun();
};
$("open").onclick = () => $("file").click();
$("file").onchange = async () => {
  const f = $("file").files[0];
  if (!f) return;
  if (f.size > 1500000) {
    $("error").textContent = "Choose a workers.json file under 1.5 MB.";
    $("file").value = "";
    return;
  }
  try {
    const data = JSON.parse(await f.text());
    validate(data);
    builtins[2] = data;
    if ($("capture").length === 2) $("capture").add(new Option("Local trace"));
    $("capture").selectedIndex = 2;
    $("capture").onchange();
    $("error").textContent = "";
  } catch (e) {
    $("error").textContent =
      "Could not load this trace. Choose a complete workers.json from capture/run.py.";
  }
  $("file").value = "";
};
$("save").onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(pack)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "workers.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
builtins.forEach(validate);
selectRun();
