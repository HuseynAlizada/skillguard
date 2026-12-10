# Contributing to skillguard

Thanks for helping make agent skills safer! The most valuable contributions are, in order:

1. **New rules** for attacks skillguard misses
2. **False-positive reports** (legitimate skills that get flagged)
3. **Fixture skills**: realistic malicious (inert!) or clean examples

## Setup

```bash
git clone https://github.com/HuseynAlizada/skillguard && cd skillguard
npm install
npm test              # ~400 tests, a few seconds
npm run dev -- scan fixtures   # run the CLI from source
```

Node.js 20+ is required.

## Add a rule in 5 minutes

**1. Create `src/rules/<id>.yaml`.** The file name should match the id.

```yaml
id: exfil-dns-tunnel # kebab-case, category prefix, unique
title: Exfiltrates data over DNS # short, shown in reports
severity: high # critical | high | medium | low (see below)
category: exfiltration # groups rules in `skillguard rules`
files: [skill, markdown, script, mcp] # which file kinds to scan
scope: all # markdown only: all | prose | code
description: >-
  What the pattern means and why it is dangerous, in one or two sentences.
remediation: >-
  What the skill author (or user) should do instead.
references: # optional
  - https://attack.mitre.org/techniques/T1048/
patterns: # JavaScript regexes; g and m flags are added automatically
  - regex: '\b(?:dig|nslookup|host)\s+[^\n]*\$\((?:cat|base64|whoami|hostname)\b'
  - regex: 'something-else'
    flags: i # optional: any of i, s, u
exclude: # optional: drop a finding if its LINE matches any of these
  - 'localhost'
tests:
  kind: script # optional: file kind used for the examples (default: first of `files`)
  match: # every example must produce a finding
    - 'nslookup $(whoami).attacker.example'
  no_match: # none of these may produce a finding
    - 'dig example.com'
```

**2. Add a malicious fixture.** Put an inert positive case under `fixtures/malicious/`. Either
extend an existing fake skill or add a new folder with a `SKILL.md`.

**3. Run `npm test`.** It checks that:

- the YAML is valid and the regexes compile,
- every `match` example triggers and every `no_match` example does not,
- the rule fires on at least one malicious fixture,
- `fixtures/clean/` still produces **zero** findings.

**4. Open a PR.** That's it.

### File kinds

| kind       | What it is                                               |
| ---------- | -------------------------------------------------------- |
| `skill`    | `SKILL.md` (frontmatter included)                         |
| `markdown` | other `.md` / `.mdx` files inside a skill                 |
| `script`   | `.sh .bash .zsh .py .js .mjs .cjs .ts .mts .cts` in a skill |
| `mcp`      | `mcp.json`, `.mcp.json`, `claude_desktop_config.json`, …  |

### Scope (markdown only)

- `all`: the whole file
- `prose`: everything **except** fenced code blocks and inline `code`. Use it for prompt-injection
  phrases, so that documentation showing an attack in a code block is not flagged.
- `code`: only fenced code blocks and inline code. Use it for commands like `sudo` that are
  normal words in prose.

### Choosing a severity

| Severity   | Use for                                                                            | Verdict impact  |
| ---------- | ---------------------------------------------------------------------------------- | --------------- |
| `critical` | No legitimate skill does this (reverse shell, reading SSH keys, decode-and-exec)  | → DANGEROUS     |
| `high`     | Very likely malicious or highly risky (webhook exfil, curl \| bash, persistence)  | → REVIEW        |
| `medium`   | Often legitimate, but a human should look (sudo, file uploads, unpinned MCP)      | → REVIEW        |
| `low`      | Hygiene and informational notes                                                     | stays SAFE      |

### Writing good patterns

- **False positives kill security tools.** Put at least as much effort into `no_match` as into
  `match`. Think about the most common *legitimate* use of the same command.
- Anchor on intent, not on single words: `curl ... | bash`, not `curl`.
- Keep matches on one line where you can (`[^\n]*`), because findings are reported per line.
- Avoid nested quantifiers like `(a+)+`, which can make a regex extremely slow on some inputs.
  A 1,000-file performance test runs in CI.
- In YAML single-quoted strings, write `''` for a literal `'`. Backslashes need no escaping.
- Rules that need real parsing (JSON, frontmatter) can use a structured check: add a function
  to `src/engine/checks/` and reference it with `check: <name>`.

### Fixtures must be inert

Never commit working malware. In `fixtures/malicious/`:

- the first line of every script exits (`exit 0`, `raise SystemExit(0)`, `process.exit(0)`),
- hostnames use the reserved `.example` TLD and IPs come from `203.0.113.0/24`,
- secrets are fake strings shaped like real ones (and must not use `EXAMPLE`/`xxxx`
  placeholders, which the secret rule deliberately ignores).

## Project layout

```
src/
  cli.ts            commander CLI (scan, rules)
  scan.ts           orchestration: discover → read → rules → suppress → score
  scanner/          file discovery and markdown code/prose masking
  engine/           rule loader, regex engine, structured checks, scoring, suppression
  rules/*.yaml      the rules
  reporters/        pretty (terminal), JSON, SARIF
tests/              vitest suites
fixtures/           malicious (inert) and clean example skills
action/             composite GitHub Action (copied to ./action.yml)
```

## Code style

TypeScript strict mode, ESM, small modules with a short header comment saying what each one does.
`npm run lint` (eslint + prettier) and `npm run typecheck` must pass.

If you change `action/action.yml`, copy it to `action.yml` as well (a test checks they match).

## Releasing (maintainers)

```bash
npm version minor          # bumps package.json and creates the tag
git push --follow-tags     # the release workflow publishes to npm and moves the v1 tag
```
