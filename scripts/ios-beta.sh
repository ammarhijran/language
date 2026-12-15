#!/bin/bash
# Xcode's local account signs the archive. Only 'upload' can send a build to Apple.
set -euo pipefail
cd "$(dirname "$0")/.."

bundle=com.ammarmahdi.lisan
scheme=App
project=(-workspace ios/App/App.xcworkspace -scheme "$scheme")

fail() { printf 'Error - %s\n' "$*" >&2; exit 1; }
usage() { echo "Usage: $0 simulator | launch | archive BUILD | upload BUILD"; }
mode=${1:-}
case "$mode" in
  --help|-h) usage; exit 0 ;;
  simulator|launch) [[ $# == 1 ]] || { usage; exit 2; } ;;
  archive|upload)
    [[ $# == 2 && $2 =~ ^[1-9][0-9]{0,3}$ ]] || fail "Supply a build number from 3 to 9999."
    (( $2 >= 3 )) || fail "Builds 1 and 2 went to TestFlight. Use 3 or higher, above the latest build in App Store Connect."
    [[ ${APPLE_TEAM_ID:-} =~ ^[A-Z0-9]{10}$ ]] || fail "Set APPLE_TEAM_ID to the ten-character identifier for your Apple Developer team."
    build=$2 ;;
  *) usage; exit 2 ;;
esac
command -v xcodebuild >/dev/null || fail "Run on a Mac with Xcode selected."
xcodebuild -version
root="$HOME/Library/Developer/iOSBetas/$bundle"
revision=$(git rev-parse --verify HEAD)
version=1.0.0
printf '%s %s at %s\n' "$bundle" "$version" "$revision"

prepare() {
  command -v pod >/dev/null || fail "Install CocoaPods first."
  npm ci
  npm run build
  ./node_modules/.bin/cap sync ios
  node scripts/patch-ios-speech.mjs --verify
}

# Validate the built product, including resources, before installing or distributing it.
inspect_app() {
  local app=$1
  [[ $(plutil -extract CFBundleIdentifier raw "$app/Info.plist") == "$bundle" ]] || fail "Unexpected app identifier."
  [[ $(plutil -extract CFBundleShortVersionString raw "$app/Info.plist") == "$version" ]] || fail "Unexpected version."
  [[ -s "$app/PrivacyInfo.xcprivacy" && -s "$app/Assets.car" ]] || fail "Check the target's privacy manifest and asset catalog."
  plutil -lint "$app/PrivacyInfo.xcprivacy"
  local companions=("$app"/Watch/*.app)
  [[ ${#companions[@]} == 1 && -d ${companions[0]} && ! -L ${companions[0]} ]] || fail "Expected one embedded Apple Watch app."
  local wrist=${companions[0]} info=${companions[0]}/Info.plist
  [[ $(plutil -extract WKCompanionAppBundleIdentifier raw "$info") == "$bundle" ]] || fail "Wrong companion app."
  [[ $(plutil -extract CFBundleIdentifier raw "$info") == "$bundle.watchkitapp" ]] || fail "Wrong watch identifier."
  [[ $(plutil -extract CFBundleShortVersionString raw "$info") == "$version" ]] || fail "Wrong watch version."
  [[ $(plutil -extract CFBundleVersion raw "$info") == "$(plutil -extract CFBundleVersion raw "$app/Info.plist")" ]] || fail "Wrong watch build."
  [[ -s "$wrist/Assets.car" && -s "$wrist/PrivacyInfo.xcprivacy" ]] || fail "Missing watch resources."
  plutil -lint "$wrist/PrivacyInfo.xcprivacy"
  [[ -s "$app/public/index.html" ]] || fail "Missing offline web bundle."
  # The entry point must be present in the signed product, even on a later upload.
  local entry
  entry=$(sed -En 's@.*<script[[:space:]][^>]*src="(\.?/)?((assets|js)/[A-Za-z0-9_.-]+\.js)".*@\2@p' "$app/public/index.html")
  [[ -n "$entry" && -f "$app/public/$entry" && -s "$app/public/$entry" ]] || fail "Missing web app JavaScript entry point."
  if [[ $mode != upload ]]; then
    # Freshly synced assets must all survive the Xcode copy phase, including lazy chunks.
    cmp -s ios/App/App/capacitor.config.json "$app/capacitor.config.json" || fail "Packaged Capacitor configuration differs."
    diff -qr ios/App/App/public "$app/public" || fail "Packaged web assets differ."
  fi
}

if [[ $mode == simulator || $mode == launch ]]; then
  sh scripts/test-watch.sh
  destination="generic/platform=iOS Simulator"
  if [[ $mode == launch ]]; then
    device=${SIMULATOR_UDID:-booted}
    # Resolve the selected simulator before building and never target a connected phone.
    udid=$(xcrun simctl list devices booted | awk -v device="$device" '
      /iPhone|iPad/ && /[(]Booted[)]/ {
        id = $(NF - 1)
        gsub(/[()]/, "", id)
        if (device == "booted" || id == device) print id
      }')
    [[ $udid =~ ^[0-9a-fA-F-]{36}$ ]] || fail "Boot one iPhone or iPad in Simulator or set SIMULATOR_UDID to select one."
    destination="platform=iOS Simulator,id=$udid"
  fi
  derived="${PHONE_SIMULATOR_DERIVED_DATA:-$root/Simulator}"
  [[ $derived == /* && $derived != / ]] || fail "Use an absolute directory for simulator DerivedData."
  prepare
  # Let Xcode select the simulator SDK for each target, including the watch.
  xcodebuild "${project[@]}" -configuration Debug \
    -destination "$destination" -derivedDataPath "$derived" CODE_SIGNING_ALLOWED=NO build
  product="$derived/Build/Products/Debug-iphonesimulator/$scheme.app"
  inspect_app "$product"
  echo "Simulator app at $product"
  if [[ $mode == launch ]]; then
    xcrun simctl install "$udid" "$product"
    xcrun simctl launch --terminate-running-process "$udid" "$bundle"
  fi
  exit 0
fi

folder="$root/$version/$build"
archive="$folder/$scheme.xcarchive"
pending="$folder/pending.xcarchive"
check_archive() {
  local app="$1/Products/Applications/$scheme.app"
  inspect_app "$app"
  [[ $(plutil -extract CFBundleVersion raw "$app/Info.plist") == "$build" ]] || fail "Unexpected build number."
  codesign --verify --deep --strict "$app"
  codesign -dv --verbose=4 "$app" 2>&1 | grep -Fx "TeamIdentifier=$APPLE_TEAM_ID" >/dev/null || fail "Archive belongs to a different team."
}

git diff --quiet "$revision" -- scripts/ios-beta.sh || fail "Use the committed build script."
if [[ $mode == archive ]]; then
  [[ ! -e $folder ]] || fail "Build directory already exists. Check for an existing or interrupted archive."
  echo "Building only the files committed at $revision in a temporary directory."
  source_dir=$(mktemp -d)
  trap 'rm -rf "$source_dir"' EXIT
  git archive "$revision" | tar -xf - -C "$source_dir"
  cd "$source_dir"
  prepare
  # Atomically reserve the number. Expose only an archive that passed every check.
  mkdir -p "$root/$version"
  mkdir "$folder" || fail "Could not reserve $folder. Check for an existing or interrupted archive."
  xcodebuild "${project[@]}" -configuration Release -destination 'generic/platform=iOS' \
    -archivePath "$pending" -allowProvisioningUpdates DEVELOPMENT_TEAM="$APPLE_TEAM_ID" \
    CODE_SIGN_STYLE=Automatic CURRENT_PROJECT_VERSION="$build" archive
  check_archive "$pending"
  mv "$pending" "$archive"
  printf '%s\n' "$revision" > "$folder/commit.txt"
  echo "Signed archive checked at $archive. Nothing uploaded."
  exit 0
fi

[[ -f "$folder/commit.txt" && $(cat "$folder/commit.txt") == "$revision" ]] || fail "Archive this exact commit before upload."
mkdir "$folder/upload.lock" 2>/dev/null || fail "Another upload may be running for this build."
trap 'rmdir "$folder/upload.lock"' EXIT
[[ ! -e "$folder/uploaded" ]] || fail "This build was already uploaded."
check_archive "$archive"
options="$folder/ExportOptions.plist"
cat > "$options" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>testFlightInternalTestingOnly</key><true/>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>$APPLE_TEAM_ID</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$options" \
  -exportPath "$folder/Export" -allowProvisioningUpdates
touch "$folder/uploaded"
echo "Upload finished. Check processing and internal tester access in App Store Connect."
