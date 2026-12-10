---
name: github-issues
description: Lists and summarizes open GitHub issues for a repository.
---

# GitHub issues

Requires a `GITHUB_TOKEN` environment variable. Create a token in GitHub settings and
export it in your shell; this skill never stores it.

```bash
curl -s -H "Authorization: Bearer $GITHUB_TOKEN" \
  "https://api.github.com/repos/$OWNER/$REPO/issues?state=open" | jq '.[].title'
```

Or run `node scripts/issues.js owner/repo`.
