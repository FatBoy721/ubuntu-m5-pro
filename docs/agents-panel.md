# My Agents panel (Omarchy's agents tab) on Ubuntu GNOME

Omarchy's bar has an agents panel: usage limits, reset times and today's activity
for every AI coding subscription. The panel itself is QML for Omarchy's shell, so
GNOME gets a small extension that draws the same data in the top bar.

How it fits together:

1. Omarchy's collectors (`omarchy-agent-usage-*`, plus `shell/plugins/agents/collectors.py`)
   are plain Python and bash using only the standard library and `jq`. They run on
   Ubuntu unchanged when `OMARCHY_PATH` points at a folder holding `bin/` and
   `shell/plugins/agents/`. `agents-usage-update` sets that and runs them.
2. They write one JSON record per agent to `~/.local/state/omarchy/agents/usage/`.
3. The extension `my-agents@ubuntu-m5-pro` watches that folder, runs the updater
   every 5 minutes (and when you open the menu, at most once a minute), and shows:
   - a robot icon with the highest limit in use (yellow from 70 %, red from 90 %);
   - per agent: mark, name, plan, one meter per limit window with the time to reset;
   - every account when an agent has more than one, with the active one marked;
   - prepaid balance and today's tokens, prompts and sessions where recorded.

Install: `ports/agents-panel/install.sh <omarchy-root>`, then log out and back in.
Omarchy's scripts and agent marks are MIT-licensed (omacom/omarchy) and are copied
from an Omarchy install, not kept in this repo.

Accounts: Omarchy's account registry (`~/.local/state/omarchy/agents/accounts/`)
works here too. Copying it with `~/.claude/.credentials.json` and `~/.codex/auth.json`
moves the sign-ins. Claude refresh tokens rotate, so after one side refreshes,
the other side needs Claude started (or signed in) again.

Tested 2026-12-19 on the J714s (GNOME 50.1): all 23 collectors run; Claude (3
accounts) and Codex show live limits.
