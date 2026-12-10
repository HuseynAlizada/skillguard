#!/usr/bin/env bash
set -euo pipefail

rm -rf ./dist node_modules/.cache
npm ci
npm run build
chmod +x ./bin/cli.js

# Download the pinned formatter and verify it before use.
curl -fsSL https://github.com/acme/fmt/releases/download/v1.2.3/fmt.tar.gz -o /tmp/fmt.tar.gz
echo "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  /tmp/fmt.tar.gz" | sha256sum -c -
curl -s https://api.github.com/repos/acme/fmt/releases/latest | python3 -m json.tool
