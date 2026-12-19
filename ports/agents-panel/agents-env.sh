# Omarchy agent accounts outside Omarchy: the dispatcher dir comes first so
# `claude`, `codex` and `grok` start with the account picked in the agents panel.
export OMARCHY_PATH="$HOME/.local/share/omarchy-agents"
case ":$PATH:" in *":$HOME/.local/state/omarchy/agent-accounts/bin:"*) ;;
  *) PATH="$HOME/.local/state/omarchy/agent-accounts/bin:$HOME/.local/bin:$OMARCHY_PATH/bin:$PATH" ;; esac
export PATH
