#!/usr/bin/env bash
# Build both launchers using the Android SDK and the publisher's private PKCS12.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${KEYSTORE_PATH:?Set the absolute path of the release keystore}"
: "${KEYSTORE_PASSWORD_FILE:?Set the absolute path of its password file}"
tools="${BUILD_TOOLS:-${ANDROID_HOME}/build-tools/36.0.0}"
jar="${ANDROID_JAR:-${ANDROID_HOME}/platforms/android-36/android.jar}"
version="${VERSION_NAME:-1.0.3}"
revision="${VERSION_CODE:-4}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes"
if [[ -n "${ECJ_JAR:-}" ]]; then
    java -jar "$ECJ_JAR" -proc:none -1.8 -classpath "$jar" -d "$work/classes" android/DashboardActivity.java
else
    javac --release 8 -classpath "$jar" -d "$work/classes" android/DashboardActivity.java
fi
"$tools/d8" --min-api 26 --lib "$jar" --output "$work" "$work"/classes/site/umeedoflife/dashboard/*.class
for app in life marketplace; do
    if [[ "$app" == life ]]; then
        pkg=site.umeedoflife.team
        label='Umeed of Life'
        color='#07483F'
        filename='Umeed-of-Life.apk'
    else
        pkg=site.umeedoflife.marketplace
        label='Umeed Marketplace'
        color='#971F38'
        filename='Umeed-Marketplace.apk'
    fi
    dest="public/mobile/$app"
    dir="$work/$app"
    mkdir -p "$dir/res/drawable-nodpi" "$dir/res/values"
    cp "$dest/icon-512.png" "$dir/res/drawable-nodpi/app_icon.png"
    cat > "$dir/res/values/theme.xml" <<XML
<resources>
    <string name="app_name">$label</string>
    <style name="DashboardTheme" parent="android:style/Theme.Material.Light.NoActionBar">
        <item name="android:colorAccent">$color</item>
        <item name="android:statusBarColor">$color</item>
        <item name="android:navigationBarColor">$color</item>
        <item name="android:windowLightStatusBar">false</item>
        <item name="android:windowLightNavigationBar">false</item>
    </style>
</resources>
XML
    "$tools/aapt2" compile --dir "$dir/res" -o "$dir/resources.zip"
    sed "s/APP_SCHEME/$pkg/g;s/APP_KEY/$app/g" android/AndroidManifest.xml > "$dir/AndroidManifest.xml"
    "$tools/aapt2" link -I "$jar" --manifest "$dir/AndroidManifest.xml" --rename-manifest-package "$pkg" \
        --version-code "$revision" --version-name "$version" -o "$dir/base.apk" "$dir/resources.zip"
    zip -qj "$dir/base.apk" "$work/classes.dex"
    "$tools/zipalign" -f 4 "$dir/base.apk" "$dir/aligned.apk"
    "$tools/apksigner" sign --ks "$KEYSTORE_PATH" --ks-key-alias "umeed-$app" \
        --ks-pass "file:$KEYSTORE_PASSWORD_FILE" \
        --v4-signing-enabled false --out "$dir/signed.apk" "$dir/aligned.apk"
    "$tools/apksigner" verify --verbose --print-certs "$dir/signed.apk"
    "$tools/zipalign" -c 4 "$dir/signed.apk"
    cp "$dir/signed.apk" "$dest/$filename"
done
