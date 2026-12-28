#!/usr/bin/env bash
set -euo pipefail

# NoorPath End-to-End Code Deploy + Android Release APK Build & Publish Script
# Usage: ./scripts/deploy_and_publish.sh [notes] [version]
#
# Always ensures the VPS has:
#  1. Latest web + backend + mobile source code at /var/www/mosq/ (PM2 restarted)
#  2. Strictly ONE latest signed release APK (NoorPath.apk) at /var/www/mishkah-apk/
#     served at:
#       - Download Page: https://mishkah-apk.187.52.124.4.sslip.io/
#       - Direct Link:   https://mishkah-apk.187.52.124.4.sslip.io/NoorPath.apk

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MOBILE_DIR="$ROOT_DIR/mobile"
VPS_HOST="${VPS_HOST:-root@187.52.124.4}"
VPS_APP_DIR="/var/www/mosq"
VPS_APK_DIR="/var/www/mishkah-apk"
APK_FILENAME="NoorPath.apk"
PUBLIC_APK_BASE_URL="https://mishkah-apk.187.52.124.4.sslip.io"
KEYSTORE_ENV="${KEYSTORE_ENV:-$HOME/.noorpath/keystore.env}"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
if [ -z "${JAVA_HOME:-}" ] && [ -d "/Library/Java/JavaVirtualMachines/zulu-17.jdk/Contents/Home" ]; then
  export JAVA_HOME="/Library/Java/JavaVirtualMachines/zulu-17.jdk/Contents/Home"
fi

DEFAULT_VERSION="$(node -p "require('$MOBILE_DIR/app.json').expo.version")"
GIT_SHA="$(git -C "$ROOT_DIR" rev-parse --short HEAD 2>/dev/null || echo 'local')"
NOTES="${1:-NoorPath latest build ($GIT_SHA)}"
VERSION="${2:-$DEFAULT_VERSION}"

if [ ! -f "$KEYSTORE_ENV" ]; then
  echo "ERROR: Keystore env file missing at $KEYSTORE_ENV" >&2
  exit 1
fi
# Load persistent release keystore env vars (never hardcoded in repo)
set -a
# shellcheck source=/dev/null
source "$KEYSTORE_ENV"
set +a

if [ ! -f "$NOORPATH_STORE_FILE" ]; then
  echo "ERROR: Release keystore missing at $NOORPATH_STORE_FILE" >&2
  exit 1
fi

echo "==> [1/6] Running Expo prebuild (Android clean) for NoorPath v$VERSION..."
cd "$MOBILE_DIR"
npx expo prebuild --platform android --clean --no-install

echo "==> [2/6] Configuring Android SDK path and persistent release signing..."
printf "sdk.dir=%s\n" "$ANDROID_HOME" > "$MOBILE_DIR/android/local.properties"

python3 - "$MOBILE_DIR/android/app/build.gradle" <<'PY'
import sys

path = sys.argv[1]
txt = open(path, "r", encoding="utf-8").read()

release_signing_block = """        release {
            if (System.getenv("NOORPATH_STORE_FILE")) {
                storeFile file(System.getenv("NOORPATH_STORE_FILE"))
                storePassword System.getenv("NOORPATH_STORE_PASSWORD")
                keyAlias System.getenv("NOORPATH_KEY_ALIAS")
                keyPassword System.getenv("NOORPATH_KEY_PASSWORD")
            }
        }
"""

if "NOORPATH_STORE_FILE" not in txt:
    anchor = "signingConfigs {"
    idx = txt.find(anchor)
    if idx == -1:
        raise RuntimeError("Could not find signingConfigs block in app/build.gradle")
    brace_idx = txt.find("{", idx)
    # Find matching closing brace of signingConfigs block
    depth = 0
    end_idx = -1
    for i in range(brace_idx, len(txt)):
        if txt[i] == "{":
            depth += 1
        elif txt[i] == "}":
            depth -= 1
            if depth == 0:
                end_idx = i
                break
    if end_idx == -1:
        raise RuntimeError("Could not find end of signingConfigs block")
    txt = txt[:end_idx] + release_signing_block + txt[end_idx:]

# Point release buildType to signingConfigs.release instead of signingConfigs.debug
release_idx = txt.find("release {")
# Search inside buildTypes block
bt_idx = txt.find("buildTypes {")
if bt_idx != -1:
    bt_rel_idx = txt.find("release {", bt_idx)
    if bt_rel_idx != -1:
        segment = txt[bt_rel_idx:bt_rel_idx + 1200]
        if "signingConfig signingConfigs.debug" in segment:
            updated = segment.replace(
                "signingConfig signingConfigs.debug",
                "signingConfig signingConfigs.release",
                1
            )
            txt = txt[:bt_rel_idx] + updated + txt[bt_rel_idx + 1200:]
        elif "signingConfig signingConfigs.release" not in segment:
            raise RuntimeError("Release buildType did not have expected signingConfig line")

open(path, "w", encoding="utf-8").write(txt)
print("Configured persistent release signing in mobile/android/app/build.gradle")
PY

echo "==> [3/6] Building standalone signed Release APK via Gradle..."
cd "$MOBILE_DIR/android"
chmod +x ./gradlew
./gradlew assembleRelease --no-daemon

APK_OUT="$MOBILE_DIR/android/app/build/outputs/apk/release/app-release.apk"
if [ ! -f "$APK_OUT" ]; then
  echo "ERROR: Expected APK not found at $APK_OUT" >&2
  exit 1
fi

echo "==> [4/6] Verifying APK signature and metadata..."
BUILD_TOOLS_DIR="$(ls -1d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -n 1)"
if [ -n "$BUILD_TOOLS_DIR" ] && [ -x "$BUILD_TOOLS_DIR/apksigner" ]; then
  "$BUILD_TOOLS_DIR/apksigner" verify --print-certs "$APK_OUT" | head -n 6
fi
if [ -n "$BUILD_TOOLS_DIR" ] && [ -x "$BUILD_TOOLS_DIR/aapt2" ]; then
  "$BUILD_TOOLS_DIR/aapt2" dump badging "$APK_OUT" | grep -E "^(package:|application-label:)" | head -n 4
fi

echo "==> [5/6] Syncing latest project code (including mobile/) to VPS and restarting PM2..."
rsync -avz \
  --exclude='.git' \
  --exclude='node_modules' \
  --exclude='mobile/node_modules' \
  --exclude='mobile/.expo' \
  --exclude='mobile/dist' \
  --exclude='mobile/web-build' \
  --exclude='mobile/android' \
  --exclude='mobile/ios' \
  --exclude='.env' \
  --exclude='data' \
  "$ROOT_DIR/" "$VPS_HOST:$VPS_APP_DIR/"
ssh "$VPS_HOST" "pm2 restart mosq --update-env >/dev/null && pm2 status mosq --no-color"

echo "==> [6/6] Uploading and publishing strictly latest APK ($APK_FILENAME) to VPS..."
REMOTE_TMP="/tmp/${APK_FILENAME}.upload"
scp "$APK_OUT" "$VPS_HOST:$REMOTE_TMP"
ssh "$VPS_HOST" "'$VPS_APK_DIR/publish_apk.sh' '$REMOTE_TMP' $(printf '%q' "$NOTES") $(printf '%q' "$VERSION") && rm -f '$REMOTE_TMP' && ls -la '$VPS_APK_DIR'"

echo ""
echo "=== LIVE APK VERIFICATION ==="
curl -sS "$PUBLIC_APK_BASE_URL/latest.json"
echo ""
echo "Download Page: $PUBLIC_APK_BASE_URL/"
echo "Direct Link:   $PUBLIC_APK_BASE_URL/$APK_FILENAME"
