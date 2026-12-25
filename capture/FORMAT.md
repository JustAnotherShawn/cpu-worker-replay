# Worker capture format

A [recording](../examples/a.json) contains one JSON object. The [reader](../viewer/validate.js) checks the complete recording before displaying it. The [writer](run.py) selects representative runs and writes compact JSON. Opening a file replaces the previous local trace in memory while keeping both examples available.

## Experiment matrix

The `base` field identifies llama.cpp commit `7b923e60af99239b876f33c192b736623ab573cf`. The `runs` array covers every combination of the following fields.

| Field | Allowed values |
| --- | --- |
| `variant` | `stock`, `submitted` (v1), `corrected` (v1 plus our correction) |
| `threads` | 4 or 8 |
| `depth` | 0 for cross-entropy, 512, 4096 or 8192 KV rows for Flash Attention |

For each loss case the writer retains the first match and first mismatch observed in up to 512 attempts. A run matches when the absolute error from ln(128) is at most 0.00001. Either outcome may be absent. For attention, two warmups precede nine measured trials. The recording keeps the middle trial by duration. Selected traces cannot be used to estimate a failure rate.

Each run also contains its one-based `trial`, `duration` in nanoseconds, the first output float in `value`, and one entry in `lanes` per worker in thread-pool order. The loss output is scalar. An attention output has many elements, so the single recorded float cannot verify the full output.

## A worker lane

Times count nanoseconds since the earliest recorded compute start for this graph. They are elapsed times sampled around code by a software clock. Two timestamps may coincide.

| Field | Meaning |
| --- | --- |
| `first`, `limit` | Half-open row range assigned to this worker |
| `scratch` | Byte offset of the worker’s scratch space from the aligned workspace base |
| `arrive`, `release`, `end` | Barrier entry, barrier return, completion of the instrumented work |
| `sent`, `retained` | Subtotal immediately before storing and slot contents after graph completion. Both fields are zero for attention |
| `spans` | One entry for the loss, or 16 entries in query-head order for attention |

Each span is an array of four integers, `[compute_start_ns, write_start_ns, write_end_ns, offset_bytes]`. The offset points to a four-byte subtotal for loss or a 520-byte partial for attention. All offsets are relative to the workspace. No virtual addresses, prompts or weights are needed.

The fixed shapes come from [trace.cpp](trace.cpp). Changing them requires updating the corresponding instrumentation, validation and viewer assumptions. Trace files must be at most 1,500,000 bytes. The reader checks shape and types, but cannot establish the authenticity of an imported recording.
