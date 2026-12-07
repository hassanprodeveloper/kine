#!/usr/bin/env bash
# One entry point for Kine releases (15 §6, DL-30). The release workflow builds all three installers on GitHub runners
# (mac arm64, mac x64, win x64); this script drives it from your machine so nothing is built by hand.
#
#   scripts/release.sh ci <version>     bump version, commit, tag v<version>, push, wait for CI, download installers
#   scripts/release.sh dry-run          build all three on CI from the current branch (no tag, no release), download them
#   scripts/release.sh fetch [tag]      download installers of the latest release run (or the run for <tag>)
#   scripts/release.sh publish <tag>    turn the draft GitHub release into a public one (after your smoke test)
#   scripts/release.sh local            build the installer this Mac can build natively (its own arch) into release/local/
#
# Output goes to release/<name>/ (gitignored). Needs: gh (logged in), git, pnpm. `local` also needs brew nasm + pkgconf for ffmpeg.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
WORKFLOW=release.yml
OUT_BASE="$ROOT/release"

die() { echo "release: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "$1 not found"; }

sums_and_list() {
  local dir="$1"
  ( cd "$dir" && cat SHA256SUMS-*.txt > SHA256SUMS.txt 2>/dev/null || true )
  echo; echo "Installers in $dir:"; find "$dir" -type f \( -name '*.dmg' -o -name '*.zip' -o -name '*.exe' -o -name 'SHA256SUMS.txt' \) | sort | sed 's/^/  /'
}

# Latest run of the release workflow for a git ref (branch or tag); waits for it, fails if it failed.
wait_for_run() {
  local ref="$1" event="${2:-}" run_id= tries=0
  while [ -z "$run_id" ] && [ "$tries" -lt 30 ]; do
    run_id="$(gh run list --workflow "$WORKFLOW" --branch "$ref" ${event:+--event "$event"} -L 1 --json databaseId,headSha --jq ".[] | select(.headSha==\"$(git rev-parse HEAD)\") | .databaseId" 2>/dev/null || true)"
    [ -n "$run_id" ] || { sleep 5; tries=$((tries + 1)); }
  done
  [ -n "$run_id" ] || die "no $WORKFLOW run found for $ref at $(git rev-parse --short HEAD)"
  echo "run: $(gh run view "$run_id" --json url --jq .url)" >&2
  gh run watch "$run_id" --exit-status --interval 30 >/dev/null || die "CI run $run_id failed: gh run view $run_id --log-failed"
  echo "$run_id"
}

download_run() {
  local run_id="$1" name="$2" dir="$OUT_BASE/$2"
  rm -rf "$dir"; mkdir -p "$dir"
  gh run download "$run_id" --dir "$dir.tmp"
  find "$dir.tmp" -type f -exec mv {} "$dir/" \;
  rm -rf "$dir.tmp"
  sums_and_list "$dir"
}

cmd_ci() {
  local version="${1:-}"; [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] || die "usage: release.sh ci <semver>, e.g. 0.1.0"
  need gh; need git; need pnpm
  [ -z "$(git status --porcelain --untracked-files=no)" ] || die "working tree has uncommitted changes"
  [ "$(git rev-parse --abbrev-ref HEAD)" = main ] || die "release from main (now on $(git rev-parse --abbrev-ref HEAD))"
  git fetch -q origin main; [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || die "main is not in sync with origin/main"
  git rev-parse "v$version" >/dev/null 2>&1 && die "tag v$version already exists"
  node -e "const f='apps/desktop/package.json',p=JSON.parse(require('fs').readFileSync(f,'utf8'));p.version='$version';require('fs').writeFileSync(f,JSON.stringify(p,null,2)+'\n')"
  git add apps/desktop/package.json
  git commit -q -m "chore(release): v$version"
  git tag -a "v$version" -m "Kine v$version"
  echo "About to push main and tag v$version (this starts the public release build)."
  [ "${KINE_RELEASE_YES:-}" = 1 ] || { read -r -p "Push now? [y/N] " a; [ "$a" = y ] || die "aborted (local commit + tag kept; undo: git tag -d v$version && git reset --hard HEAD~1)"; }
  git push origin main "v$version"
  local run_id; run_id="$(wait_for_run "v$version" push | tail -1)"
  download_run "$run_id" "v$version"
  echo; echo "Draft release: $(gh release view "v$version" --json url --jq .url)"
  echo "Smoke-test the installers, then: scripts/release.sh publish v$version"
}

cmd_dry_run() {
  need gh; local branch; branch="$(git rev-parse --abbrev-ref HEAD)"
  git rev-parse "origin/$branch" >/dev/null 2>&1 || die "push $branch first (CI builds what is on GitHub)"
  [ "$(git rev-parse HEAD)" = "$(git rev-parse "origin/$branch")" ] || die "$branch has unpushed commits"
  gh workflow run "$WORKFLOW" --ref "$branch"
  sleep 8
  local run_id; run_id="$(wait_for_run "$branch" workflow_dispatch | tail -1)"
  download_run "$run_id" "dry-run-$(git rev-parse --short HEAD)"
}

cmd_fetch() {
  need gh; local tag="${1:-}" run_id
  if [ -n "$tag" ]; then run_id="$(gh run list --workflow "$WORKFLOW" --branch "$tag" -L 1 --json databaseId --jq '.[0].databaseId')"
  else run_id="$(gh run list --workflow "$WORKFLOW" --status success -L 1 --json databaseId --jq '.[0].databaseId')"; fi
  [ -n "$run_id" ] || die "no successful run found"
  download_run "$run_id" "${tag:-latest}"
}

cmd_publish() {
  need gh; local tag="${1:-}"; [ -n "$tag" ] || die "usage: release.sh publish <tag>"
  [ "$(gh repo view --json visibility --jq .visibility)" = PUBLIC ] || die "repo is private: DL-30 requires it public before the first public release"
  [ "$(gh release view "$tag" --json isDraft --jq .isDraft)" = true ] || die "$tag is not a draft release"
  gh release edit "$tag" --draft=false --latest
  gh release view "$tag" --json url --jq .url
}

cmd_local() {
  [ "$(uname -s)" = Darwin ] || die "local builds run on macOS; Windows installers come from CI (release.sh ci / dry-run)"
  need pnpm; need node
  local arch; arch="$(uname -m)"; [ "$arch" = x86_64 ] && arch=x64
  local platform="darwin-$arch" out="$OUT_BASE/local" app
  [ "$arch" = x64 ] && app=dist/mac/Kine.app || app=dist/mac-arm64/Kine.app
  [ -z "${KINE_TEST_MODE:-}" ] || die "KINE_TEST_MODE is set: release builds must not have test hooks"
  pnpm install --frozen-lockfile
  [ -x "apps/desktop/resources/ffmpeg/$platform/bin/ffmpeg" ] || bash tooling/ffmpeg/provision.sh "$platform"
  node tooling/licenses/notices.mjs --check && node tooling/licenses/notices.mjs
  mkdir -p apps/desktop/resources/licenses && cp -R licenses/. apps/desktop/resources/licenses/
  pnpm --filter @kine/desktop build:package
  KINE_MAC_ARCH="$arch" pnpm --filter @kine/desktop package:mac
  KINE_PACKAGED_APP="$ROOT/apps/desktop/$app" pnpm --filter @kine/desktop e2e:packaged
  rm -rf "$out"; mkdir -p "$out"
  cp apps/desktop/dist/*.dmg apps/desktop/dist/*.zip "$out/"
  ( cd "$out" && shasum -a 256 *.dmg *.zip | tee "SHA256SUMS-$platform.txt" )
  sums_and_list "$out"
}

case "${1:-}" in
  ci) shift; cmd_ci "$@" ;;
  dry-run) cmd_dry_run ;;
  fetch) shift; cmd_fetch "$@" ;;
  publish) shift; cmd_publish "$@" ;;
  local) cmd_local ;;
  *) sed -n 2,11p "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
