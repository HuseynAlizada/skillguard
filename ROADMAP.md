# Roadmap

skillguard 0.x is a fast, offline, rule-based scanner. These are the next steps. They are ideas,
not promises; open an issue to discuss before starting on one.

## Near term

- More rules from community reports (DNS exfiltration, clipboard access, screen capture,
  `git config` credential helpers, and more)
- `.skillguardignore` file and a config file (`skillguard.config.json`) for per-repo settings
- `--format markdown` for PR comments
- Scan skills inside `.zip` / `.skill` archives and plugin bundles
- Scan agent slash commands and subagent definitions (`.claude/commands`, `.claude/agents`)
- `skillguard scan github:owner/repo` to fetch and scan a skill repository without cloning it
  yourself (opt-in network)

## `--deep`: optional LLM analysis

An opt-in mode that sends flagged files (or whole skills) to an LLM the user chooses, with
their own API key, to:

- explain what a skill actually does in plain language,
- catch intent that regexes cannot (multi-step exfiltration, social engineering in prose),
- rate false positives found by the rule engine.

The default stays 100% offline, with no API key needed.

## AST-based analysis (tree-sitter)

Parse bash, Python and JavaScript/TypeScript with tree-sitter to follow data from a source
(file read, env var) to a sink (network call, exec) across lines and functions. This makes
rules more precise (fewer false positives) and harder to evade by splitting payloads across
statements.

## Skill safety leaderboard

A public website that scans popular skill repositories and marketplaces every day and
publishes a verdict, risk score and history per skill, with:

- badges skill authors can embed,
- diff alerts when a previously safe skill changes,
- an API for marketplaces and agent tools to check skills before installing them.
