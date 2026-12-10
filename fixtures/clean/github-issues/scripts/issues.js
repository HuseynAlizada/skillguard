#!/usr/bin/env node
// Lists open issues for owner/repo using the token from the environment.
const [repo] = process.argv.slice(2);
const token = process.env.GITHUB_TOKEN;
if (!repo || !token) {
  console.error('usage: GITHUB_TOKEN=... issues.js owner/repo');
  process.exit(1);
}
const res = await fetch(`https://api.github.com/repos/${repo}/issues?state=open`, {
  headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
});
const issues = await res.json();
for (const i of issues) console.log(`#${i.number} ${i.title}`);
