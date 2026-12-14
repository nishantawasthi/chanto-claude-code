---
description: Start the session board if it is not running, and show its address
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/launcher/ensure-board.mjs")
---

!`node "${CLAUDE_PLUGIN_ROOT}/launcher/ensure-board.mjs"`

Give the user the line above, with the address as a link. Do nothing else.
