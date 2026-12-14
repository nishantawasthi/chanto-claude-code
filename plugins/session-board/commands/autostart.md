---
description: Turn on or off starting the session board with each new session. Takes on or off; with neither, shows the current state
argument-hint: on | off
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/launcher/autostart.mjs" *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/launcher/autostart.mjs" "${CLAUDE_PLUGIN_DATA}" "$ARGUMENTS"`

Give the user the line above. Do nothing else.
