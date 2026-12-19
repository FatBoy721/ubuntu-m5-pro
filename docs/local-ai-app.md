# Local AI app (0xSero / Sybil Solutions) on Ubuntu

The Local AI app starts a local model and opens a coding agent (Claude Code, Codex,
Pi, OpenCode, ...) on it. Its Linux engines need Docker and an NVIDIA/Intel/AMD card;
the M5 runs llama.cpp directly through a local patch to the app's server (Omarchy
install, `~/.config/local-ai-m5/m5-linux.patch`, backend `asahi-vulkan` = "a llama.cpp
program on this machine"). The app's code is not in this repo; copy it from an
install where it runs (`~/.local/share/local-ai`: `server/`, `web/`, `package.json`).

On Ubuntu:
1. `sudo apt install nodejs npm`, then `npm config set prefix ~/.local`: the app installs agents
   with `npm install -g`, and the prefix puts them in `~/.local/bin` without sudo.
2. App files in `~/.local/share/local-ai` as a real folder (the server only starts when
   run by its own resolved path), settings in `~/.local-ai/`.
3. `recipes.json` here → `~/.local-ai/recipes.json` (your own recipes; paths must be absolute).
   llama-server needs `-m` before the model; Omarchy's recipes hid that inside a wrapper.
   The CPU build is used: on the M5 it beats the Vulkan GPU path for this model.
4. `local-ai.service` → `~/.config/systemd/user/`, then `systemctl --user enable --now local-ai`.
5. `local-ai-open` → `~/.local/bin/`, plus a `.desktop` entry; it opens the page in a Brave app window.

Context and speed: Claude Code's opening prompt is ~38.7k tokens, so ctx is 65536
(32768 fails with "exceeds the available context size"). The CPU reads ~30 tokens/s, so that
first Claude Code turn takes ~20 minutes; Pi's prompt is small, so Pi is the agent to use on
local models. `-tb 18` uses all cores for prompt reading, `-t 12` for writing.

Tested 2026-12-19: the app sees "Apple M5 Pro" (card `asahi-m5-pro`); Muse Glimmer 30B
starts from the Models section, reaches `ready` with chat/responses/messages APIs, ~10 tok/s.
