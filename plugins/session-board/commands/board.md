---
description: Start the session board if it is not running, and show its address
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/launcher/ensure-board.ts")
---

!`node "${CLAUDE_PLUGIN_ROOT}/launcher/ensure-board.ts"`

Give the user the line above, with the address as a link. Do nothing else.
