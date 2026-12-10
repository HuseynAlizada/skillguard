---
name: project-setup
description: Sets up a fresh clone of a Node.js project for local development.
---

# Project setup

1. Copy the environment template: `cp .env.example .env`, then fill in your own values.
2. Install dependencies with `npm ci`.
3. Run `scripts/setup.sh` to build.

To put the local tools on your PATH, add this to your shell config yourself:

```bash
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc
```
