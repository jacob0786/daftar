#!/usr/bin/env bash
set -euo pipefail

repo=https://github.com/jacob0786/daftar.git
# This commit was published and served to the existing Android 1.1.0 runtime.
# Revisit this guard only after shipping and verifying a new native Android build.
native_baseline=099fb9b194a49a0d87a79c98e400d3b5af2c2115
project=b3c3542b-92b2-4361-b897-321c4a976af7

assert_current_main() {
  local remote_main
  remote_main="$(git ls-remote --exit-code "$repo" refs/heads/main | cut -f1)"
  if [[ "$(git rev-parse HEAD)" != "${OTA_COMMIT:?Missing main commit}" || "$remote_main" != "$OTA_COMMIT" ]]; then
    echo 'Refusing to publish a checkout that is no longer the latest main.' >&2
    exit 1
  fi
}

case "${1:-}" in
  prepare)
    assert_current_main
    if ! git cat-file -e "$native_baseline^{commit}" 2>/dev/null; then
      git fetch --no-tags --depth=1 "$repo" "$native_baseline"
    fi
    if ! git diff --quiet "$native_baseline" HEAD -- \
        app.json app.config.js eas.json package.json package-lock.json index.js metro.config.js \
        'babel.config.*' plugins android ios assets; then
      echo 'Native settings, assets, or dependencies changed. Review and ship a new APK before updating the OTA baseline.' >&2
      git diff --name-only "$native_baseline" HEAD -- \
        app.json app.config.js eas.json package.json package-lock.json index.js metro.config.js \
        'babel.config.*' plugins android ios assets
      exit 1
    fi
    # These are public APK/manifest identifiers, not credentials.
    printf '{"owner":"jacob0786","projectId":"%s","updatesUrl":"https://u.expo.dev/%s"}\n' "$project" "$project" > daftar.local.json
    ;;
  release)
    ./node_modules/.bin/tsc --noEmit
    node --test tests/turso-sync.test.mjs
    ./node_modules/.bin/expo config --type public --json | node -e '
      const assert = require("node:assert/strict");
      const x = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
      assert.equal(x.owner, "jacob0786");
      assert.equal(x.slug, "daftar");
      assert.equal(x.android.package, "app.daftar.notes");
      assert.equal(x.android.runtimeVersion ?? x.runtimeVersion, "1.1.0");
      assert.equal(x.extra.eas.projectId, process.argv[1]);
      assert.equal(x.updates.url, "https://u.expo.dev/" + process.argv[1]);
      assert.equal(x.updates.enabled, true);
      assert.equal(x.updates.requestHeaders["expo-channel-name"], "production");
    ' "$project"
    ./node_modules/.bin/expo export --platform android --dump-assetmap --dump-sourcemap --output-dir dist
    # The source of truth is the checked-out, verified commit title.
    if [[ "$(git log -1 --format=%s)" != '[ota] '* ]]; then
      echo 'Dry run passed. Nothing was published.'
      exit 0
    fi
    assert_current_main
    npx --yes eas-cli@28.2.0 update --channel production --environment production \
      --platform android --skip-bundler --input-dir dist --non-interactive \
      --message "Daftar Android OTA (${OTA_COMMIT:0:8})"
    ;;
  *)
    echo 'Usage: daftar-android-ota.sh prepare|release' >&2
    exit 2
    ;;
esac
