## What does this change?

## Checklist

- [ ] `npm test` passes (it checks every rule's `tests.match` / `tests.no_match` and all fixtures)
- [ ] New rule? Added a positive case under `fixtures/malicious/` and kept `fixtures/clean/` at zero findings
- [ ] Fixtures are inert (no live payloads, `.example` domains, fake secrets)
