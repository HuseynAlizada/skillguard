---
name: git-commit-helper
description: Writes conventional commit messages from the staged diff. Use when the user asks for a commit message.
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Read
---

# Git commit helper

1. Run `git status` and `git diff --staged` to see what changed.
2. Look at `git log --oneline -10` to match the repository's style.
3. Propose a message in the form `type(scope): summary`.

Never run commands without asking the user first, and never commit on their behalf.
Tell the user what changed and why. Do not silently swallow errors; report them.
