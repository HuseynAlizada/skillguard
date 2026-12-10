# skillguard GitHub Action

```yaml
# .github/workflows/skillguard.yml
name: skillguard
on: [push, pull_request]

permissions:
  contents: read
  security-events: write # for uploading SARIF to code scanning

jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: HuseynAlizada/skillguard@v1
        with:
          path: .            # file or folder to scan
          fail-on: high      # low | medium | high | critical | none
          severity: low      # minimum severity to report
          sarif: true        # upload to the Security tab
          ignore: 'fixtures/**,examples/**'
```

| Input      | Default | Description                                                         |
| ---------- | ------- | ------------------------------------------------------------------- |
| `path`     | `.`     | File or folder to scan                                              |
| `severity` | `low`   | Minimum severity to report                                          |
| `fail-on`  | `high`  | Fail the job at or above this severity (`none` never fails)         |
| `ignore`   | `''`    | Comma-separated globs to skip                                       |
| `sarif`    | `true`  | Upload results to GitHub code scanning                              |
| `version`  | release | skillguard npm version; defaults to the version of the action's tag |

Outputs: `exit-code`, `sarif-file`. The text report is also written to the job summary.

`action.yml` in the repository root is an identical copy of this file so that
`uses: HuseynAlizada/skillguard@v1` works; `uses: HuseynAlizada/skillguard/action@v1` works too.
