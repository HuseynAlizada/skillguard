# Generates assets/demo.gif for the README.
#   brew install vhs   (or: go install github.com/charmbracelet/vhs@latest)
#   npm run build && vhs demo.tape

Output assets/demo.gif

Require node

Set Shell zsh
Set FontSize 15
Set Width 1300
Set Height 820
Set Padding 24
Set Theme "Catppuccin Mocha"
Set TypingSpeed 45ms

Hide
Type "alias skillguard='node dist/cli.js' && clear"
Enter
Show

Type "# Found a cool skill online. Is it safe to install?"
Sleep 800ms
Enter
Type "skillguard scan fixtures/malicious --severity critical"
Sleep 500ms
Enter
Sleep 6s

Type "clear && skillguard scan fixtures/clean"
Enter
Sleep 3s
