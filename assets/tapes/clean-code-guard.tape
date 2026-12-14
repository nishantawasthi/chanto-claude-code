Output "guard.gif"
Set Shell bash
Set FontFamily "Menlo"
Set FontSize 16
Set Width 1300
Set Height 1150
Set Padding 20
Set PlaybackSpeed 2
Set Theme "Dracula"
Env CLAUDE_CODE_EXPERIMENTAL_CODE_MODE ""
Env TZ "UTC"
Hide
Type `cd "$CHANTO_DEMO/invoice-app" && export CLAUDE_CONFIG_DIR="$CHANTO_DEMO/demo-config" PS1='$ ' && clear`
Enter
Type "claude --permission-mode acceptEdits"
Enter
Sleep 6s
Type "Save this to src/totals.ts. If the clean-code guard turns it down, fix what it names and save again. Run no commands, and reply in one short sentence: "
Type@5ms "// loop through the invoices and add up the totals export function total(invoices) {   let data = 0   for (const item of invoices) data += item.amountCents   return data }"
Sleep 500ms
Enter
Sleep 300ms
Show
Screenshot "guard-start.png"
Wait+Screen@120s /for \d+s · done/
Sleep 4s
Screenshot "guard-end.png"
Hide
Ctrl+C
Ctrl+C
