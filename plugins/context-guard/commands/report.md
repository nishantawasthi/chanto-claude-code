---
description: Show how many script results context-guard capped in the last 14 days, how many characters it kept out of context, and how often a saved result was read back
disable-model-invocation: true
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/report/print-report.ts" *)
---

!`node "${CLAUDE_PLUGIN_ROOT}/report/print-report.ts" "${CLAUDE_PLUGIN_DATA}"`

Give the user the report above as it is. Do nothing else.
