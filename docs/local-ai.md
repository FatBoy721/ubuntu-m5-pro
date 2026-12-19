# Local AI on Ubuntu (J714s)

Tested 2026-12-19 on the 14" M5 Pro (18 cores, 48 GB): llama.cpp built from master
(commit f35cbca) for the CPU, running Muse Glimmer 30B. The GPU is not used: on the
M5 it is about 4x slower than the CPU for llama.cpp.

## Build

```sh
sudo apt install cmake git libcurl4-openssl-dev ccache build-essential
git clone --depth 1 https://github.com/ggml-org/llama.cpp ~/llama.cpp
cd ~/llama.cpp
cmake -B build -DCMAKE_BUILD_TYPE=Release -DGGML_NATIVE=ON -DLLAMA_CURL=ON
cmake --build build -j18 --target llama-cli llama-server llama-bench
```

Muse Glimmer needs llama.cpp b10353 or newer.

## Model

From `meta-models/Muse-Glimmer-30B-GGUF` (Apache 2.0), into `~/models/muse-glimmer`:
`Muse-Glimmer-30B-KQuant-17GB-Q4_K_M.gguf` (text), `mmproj-...` (images, optional),
`dflash-...` (speculative drafter, optional). Check sha256 against the Hugging Face LFS oid.

## Speed (llama-bench, Q4_K_M, CPU)

| threads | prompt (pp256) | generation (tg64) |
|--:|--:|--:|
| 6  | 22.2 t/s | 7.7 t/s |
| 12 | 27.6 t/s | 9.3 t/s |
| 18 | 31.3 t/s | 9.1 t/s |

Interactive `llama-cli` measured 35.6 t/s prompt and 12.7 t/s generation. 12 threads is
the default: 18 does not generate faster.

## Launcher

`ports/local-ai/muse-chat` starts `llama-server` on 127.0.0.1:8080 (16k context, images
on) and opens its chat page; `muse-stop` stops it and frees the ~17 GB of RAM.
`muse-chat.desktop` goes in `~/.local/share/applications` (edit the Exec path).

## Neural Engine

Not usable yet: `omarchy-ane-tools` 0.5.14 builds on Ubuntu but has no driver for t6050
(M5), and the kernel exposes no `/dev/accel` node.
