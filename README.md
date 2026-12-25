# CPU Worker Replay

[**Open the interactive replay**](https://justanothershawn.github.io/cpu-worker-replay/) · [Download the offline viewer](https://github.com/JustAnotherShawn/cpu-worker-replay/raw/refs/heads/main/index.html) · [Capture format](capture/FORMAT.md)

Eight workers computed the right subtotals. One of those values was gone by the time the graph finished. Step through a real llama.cpp recording to see how that happened.

[![Eight CPU timelines with a lost subtotal in worker 2](preview.svg)](https://justanothershawn.github.io/cpu-worker-replay/)

## Find the overlap

1. Open **Capture A**, choose cross-entropy, **Submitted v1**, **8 workers** and **Mismatch**. Select **W2**.
2. Compare the subtotal before the write with the value in its slot after the graph finished. Byte 128 falls inside W0’s scratch area, which starts at byte 64. The resulting loss was 4.24553 instead of 4.85203.
3. Switch to **Corrected**. Scratch now starts at byte 512, past all eight slots. Try a matching v1 run to see why a single passing test could miss the problem.

Switch to **Flash Attention** to explore KV rows, the 16 query heads, partial writes and time spent waiting at a barrier. Change the modelled cache-line width to see which writes could share a boundary.

## What the replay measures

The two bundled recordings came from instrumented CPU runs on an Apple M5. The viewer plays back software timestamps and offsets relative to a workspace. It cannot identify an exact overwrite instant, measure hardware cache traffic or profile arbitrary programs. Recording affects thread scheduling. The examples were selected to illustrate outcomes, so they cannot establish a failure rate.

The viewer is a single HTML file. Save it locally and open it in a browser with JavaScript enabled. No model, server or installation is needed. **Open trace** reads a compatible JSON file locally.

## Record your own run

From the repository root, use Python 3.9+, Git, CMake and a C++17 compiler. The first command downloads the original v1 attachment. The script checks its SHA-256 and builds three variants of [llama.cpp b13368](https://github.com/ggml-org/llama.cpp/commit/7b923e60af99239b876f33c192b736623ab573cf) in a temporary checkout.

```sh
curl -fLsS https://github.com/user-attachments/files/36840871/false-sharing-fixes.patch -o submitted.patch
python3 capture/run.py trace submitted.patch recording
```

Open `recording/workers.json` in the viewer. To run the separate correctness checks, use `python3 capture/run.py verify submitted.patch verification`. Each run needs a fresh output directory. Add `--source /path/to/llama.cpp` to use a local Git checkout containing the pinned revision. The harness targets the two operations and fixed shapes described in the [capture guide](capture/FORMAT.md).

## Background and source

Thanks to **KonstantinUsanov and the Gehtsoft team** for posting the original proposal in [llama.cpp #35870](https://github.com/ggml-org/llama.cpp/issues/35870). The author fixed the overlap in [v2](https://github.com/user-attachments/files/36842054/false-sharing-fixes-v2.patch). These recordings compare stock, v1 and our independent correction to v1. See the [original experiment and evidence](https://github.com/JustAnotherShawn/community-patches/tree/main/llama.cpp/35870).

Edit [viewer](viewer/) and [examples](examples/), then run `python3 build.py`. Check the generated page with `python3 build.py --check` and run `node --test tests/viewer.test.cjs` with Node 20+.

[MIT licence and upstream notice](LICENSE) · [Explore Neural Trace Replay](https://github.com/JustAnotherShawn/neural-trace-replay)
