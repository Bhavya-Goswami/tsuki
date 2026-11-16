#!/usr/bin/env bash
# Builds a signed release APK without an Expo account.
# The Android toolchain needs two things that are not set up on a fresh machine:
# a JDK on JAVA_HOME (Homebrew kegs are invisible to /usr/libexec/java_home) and
# android/local.properties pointing at the SDK, which CNG does not always write.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
APK="$ROOT/android/app/build/outputs/apk/release/app-release.apk"

# Gradle 9 needs JDK 17+. Prefer an explicit JAVA_HOME, then a registered JDK,
# then the usual Homebrew kegs. Java 27+ is too new for the Android Gradle plugin.
resolve_java() {
  if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ]; then return; fi
  local candidate
  for candidate in \
    /opt/homebrew/opt/openjdk@17 \
    /usr/local/opt/openjdk@17 \
    "$( /usr/libexec/java_home -v 17 2>/dev/null || true )" \
    /opt/homebrew/opt/openjdk \
    /usr/local/opt/openjdk; do
    if [ -n "$candidate" ] && [ -x "$candidate/bin/java" ]; then
      export JAVA_HOME="$candidate"
      echo "→ JAVA_HOME=$JAVA_HOME"
      return
    fi
  done
  echo "No JDK 17+ found. Install one: brew install openjdk@17" >&2
  exit 1
}

resolve_java
export PATH="$JAVA_HOME/bin:$PATH"

if [ ! -d "$SDK/platforms" ]; then
  echo "Android SDK not found at $SDK (set ANDROID_HOME)" >&2
  exit 1
fi
if [ ! -f "$ROOT/android/local.properties" ]; then
  echo "sdk.dir=$SDK" > "$ROOT/android/local.properties"
  echo "→ wrote android/local.properties"
fi

# The native folder is generated, so recreate it when it is missing.
if [ ! -d "$ROOT/android" ]; then
  echo "→ no android/ folder, running prebuild"
  (cd "$ROOT" && npx expo prebuild --platform android --no-install)
fi

echo "→ building release APK"
(cd "$ROOT/android" && ./gradlew assembleRelease --console=plain)

if [ ! -f "$APK" ]; then
  echo "Build finished but no APK at $APK" >&2
  exit 1
fi

echo
echo "APK: $APK"
echo "Size: $(du -h "$APK" | cut -f1)"

if [ "${1:-}" = "--install" ]; then
  ADB="$SDK/platform-tools/adb"
  if "$ADB" get-state >/dev/null 2>&1; then
    echo "→ installing"
    "$ADB" install -r "$APK"
    "$ADB" shell am start -n com.tsuki.app/.MainActivity
  else
    echo "No device or emulator attached — skipping install." >&2
  fi
fi
