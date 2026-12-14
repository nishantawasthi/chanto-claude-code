Output "tree.gif"
Set Shell bash
Set FontFamily "Menlo"
Set FontSize 20
Set Width 900
Set Height 520
Set Padding 30
Set Theme "Dracula"
Hide
Type `cd "$CHANTO_DEMO/tree-demo/invoice-app" && export CLAUDE_CONFIG_DIR="$CHANTO_DEMO/demo-config" PS1='$ ' && clear`
Enter
Show
Type "eza --tree"
Enter
Sleep 1s
Screenshot "tree.png"
