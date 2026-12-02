#!/usr/bin/env bash
# Builds the OpenStarshipEarth Android app without Gradle: resources, the game (../web) as assets, Java, dex, align, sign.
# Every build is a new version: its code is the minutes since 1970 and its name carries the date, so a phone updates over the last one.
# Needs a JDK 17+ and the Android SDK (platform 34, build-tools 34.0.0); the signing key stays outside the repository.
#   SDK=D:/mhtc/android/sdk JAVA_HOME=D:/mhtc/android/jdk17 KEYS=D:/mhtc/android/keys bash build.sh
set -euo pipefail
cd "$(dirname "$0")"
SDK="${SDK:-D:/mhtc/android/sdk}"; JAVA_HOME="${JAVA_HOME:-D:/mhtc/android/jdk17}"; KEYS="${KEYS:-D:/mhtc/android/keys}"
BT="$SDK/build-tools/34.0.0"; JAR="$SDK/platforms/android-34/android.jar"; PKG=com/opengisearth/starship
VERSION=$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' AndroidManifest.xml)
export JAVA_HOME; PATH="$(cygpath -u "$JAVA_HOME" 2>/dev/null || echo "$JAVA_HOME")/bin:$PATH" # a drive letter cannot go in a POSIX PATH as it is
rm -rf build && mkdir -p build/gen build/classes build/dex build/assets
cp -r ../web build/assets/web && rm -f build/assets/web/CNAME # the game inside the app; the map, the relief and the flags still come from the internet
CODE=$(( $(date +%s) / 60 )); NAME="$VERSION.$(date +%Y%m%d%H%M)"
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/unsigned.apk -I "$JAR" --manifest AndroidManifest.xml --java build/gen --version-code "$CODE" --version-name "$NAME" --replace-version build/res.zip
"$JAVA_HOME/bin/javac" -source 8 -target 8 -Xlint:-options -cp "$JAR" -d build/classes "src/$PKG/MainActivity.java" "build/gen/$PKG/R.java"
"$BT/d8.bat" --release --min-api 24 --lib "$JAR" --output build/dex build/classes/$PKG/*.class
(cd build/dex && "$BT/aapt" add ../unsigned.apk classes.dex >/dev/null)
(cd build && "$JAVA_HOME/bin/jar" uMf unsigned.apk assets) # not aapt2 -A: on Windows it names the entries with backslashes and Android cannot open them
"$BT/zipalign" -f 4 build/unsigned.apk build/aligned.apk
OUT="build/OpenStarshipEarth-v$VERSION-android.apk"
"$BT/apksigner.bat" sign --ks "$KEYS/opengisearth-release.jks" --ks-pass "file:$KEYS/opengisearth-release.pass" --out "$OUT" build/aligned.apk
"$BT/apksigner.bat" verify --print-certs "$OUT" | head -3
echo "version $NAME (code $CODE)"
ls -la "$OUT"
