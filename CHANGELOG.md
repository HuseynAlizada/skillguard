# Changelog

## 0.1.1

- README: new "How it works" section (discovery, prose vs. code scanning, rule format,
  structured checks, risk score and verdicts, limits)

## 0.1.0

First release.

- `skillguard scan` for skills (SKILL.md folders), bundled scripts and MCP configs
- 38 YAML rules: secrets access, exfiltration, remote code execution, destructive commands,
  privilege escalation, obfuscation (including decoded Unicode tag smuggling), prompt injection,
  persistence, hardcoded secrets, tool permissions and MCP config checks
- Per-skill risk score and SAFE / REVIEW / DANGEROUS verdict
- Pretty, JSON and SARIF output; `--severity`, `--fail-on`, `--ignore`, `--rules`, `--quiet`
- Inline `skillguard-ignore <rule-id>` suppressions (counted in the report; `--no-inline-ignore`)
- `skillguard rules`
- Composite GitHub Action with SARIF upload
