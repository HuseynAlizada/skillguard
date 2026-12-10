# Security policy

## Reporting a vulnerability in skillguard

Please **do not open a public issue**. Use
[GitHub private vulnerability reporting](https://github.com/HuseynAlizada/skillguard/security/advisories/new).
You should get a reply within 72 hours.

In scope:

- code execution or file writes caused by scanning a crafted skill (skillguard must never
  execute, import or evaluate the files it scans),
- crafted input that crashes skillguard or makes it hang (for example catastrophic regex
  backtracking), letting a malicious skill avoid being scanned,
- vulnerabilities in the GitHub Action (for example script injection through inputs).

## Detection bypasses

A skill that is clearly malicious but gets no findings is a **false negative**. Unless it comes
from a bug in skillguard itself (see above), please report it with the
[false positive / false negative template](https://github.com/HuseynAlizada/skillguard/issues/new?template=false-positive.yml)
or, better, a PR with a new rule. Include an **inert** reproduction, never live malware.

## What skillguard is and is not

skillguard is a static, pattern-based scanner. It **reduces** risk; it does not eliminate it.

- A **SAFE** verdict means no known pattern matched. It is not a proof of safety.
- A determined attacker can evade regex-based detection (new obfuscation, logic spread over
  several files, payloads fetched at runtime from innocent-looking URLs).
- Inline `skillguard-ignore` comments are controlled by the skill author. Audit third-party
  skills with `--no-inline-ignore`.

Use skillguard together with code review, least-privilege agent permissions and sandboxing.

## Reporting a malicious skill you found

Report it to the marketplace or repository hosting it first. If you'd like it added as a
detection case, open an issue with an inert description of the technique.

## Supported versions

Only the latest minor release receives security fixes.
