Output "band.gif"
Set Shell bash
Set FontFamily "Menlo"
Set FontSize 16
Set Width 1300
Set Height 760
Set Padding 20
Set Theme "Dracula"
Env CLAUDE_CODE_EXPERIMENTAL_CODE_MODE ""
Env TZ "UTC"
Hide
Type `cd "$CHANTO_DEMO/invoice-app" && export CLAUDE_CONFIG_DIR="$CHANTO_DEMO/demo-config" PS1='$ ' && clear`
Enter
Type "claude --permission-mode acceptEdits"
Enter
Sleep 7s
Type@5ms "Call the progress tool once with task CSV export for invoices and these steps: Design agreed (done), Plan approved (done), Build export endpoint (active), Download button (waiting), Review (waiting). Then reply with the single word ok."
Sleep 300ms
Enter
Wait+Screen@150s /for \d+s · done/
Show
Sleep 3s
Screenshot "band.png"
Ctrl+C
Ctrl+C
