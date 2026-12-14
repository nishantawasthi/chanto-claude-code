Output "def.gif"
Set Shell bash
Set FontFamily "Menlo"
Set FontSize 16
Set Width 1300
Set Height 1150
Set Padding 20
Set Theme "Dracula"
Env CLAUDE_CODE_EXPERIMENTAL_CODE_MODE ""
Env TZ "UTC"
Hide
Type `cd "$CHANTO_DEMO/invoice-app" && export CLAUDE_CONFIG_DIR="$CHANTO_DEMO/demo-config" PS1='$ ' && clear`
Enter
Type `claude --settings "$CHANTO_DEMO/style-default.json"`
Enter
Sleep 7s
Type@5ms "Should the invoice amounts in src/invoices.ts stay in cents, or move to a decimal type?"
Sleep 300ms
Enter
Wait+Screen@150s /for \d+s · done/
Show
Sleep 3s
Screenshot "style-default.png"
Ctrl+C
Ctrl+C
