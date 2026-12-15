#!/bin/sh
# Fetch the pinned asset directly. No release discovery or GitHub API token.
set -eu
version=1.43.1
case "$(uname -sm)" in
  'Linux x86_64')
    target=x86_64-unknown-linux-musl
    digest=6a3003f68fa4d86ada8afe33830a88ffdb6c2fcaff4e5a840b1cb90eaf6f46fc
    ;;
  'Darwin arm64')
    target=aarch64-apple-darwin
    digest=96f4338e06966443b60666620ab3da0c2c6105ca1302275839c0f57fcbfa99d6
    ;;
  *) echo 'Unsupported Just runner' >&2; exit 1 ;;
esac

dir=$(mktemp -d "${RUNNER_TEMP:?}/just.XXXXXX")
cd "$dir"
curl --fail --silent --show-error --location --proto '=https' \
  --retry 3 --retry-all-errors --max-time 30 --retry-max-time 90 \
  "https://github.com/casey/just/releases/download/$version/just-$version-$target.tar.gz" \
  --output just.tar.gz
actual=$(node -p "require('node:crypto').hash('sha256',require('node:fs').readFileSync('just.tar.gz'))")
[ "$actual" = "$digest" ] || { echo 'Just archive checksum mismatch' >&2; exit 1; }
tar -xzf just.tar.gz just
[ "$(./just --version)" = "just $version" ]
printf '%s\n' "$dir" >> "${GITHUB_PATH:?}"
