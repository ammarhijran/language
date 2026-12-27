#!/bin/bash
# Xcode's local account signs the archive. Only the two upload modes send a build to Apple:
#   upload        internal TestFlight only. Apple does not accept that build for public review.
#   upload-store  a build that can be submitted to the App Store. It submits and releases nothing.
set -euo pipefail
cd "$(dirname "$0")/.."

bundle=com.ammarmahdi.lisan
scheme=App
project=(-workspace ios/App/App.xcworkspace -scheme "$scheme")

fail() { printf 'Error - %s\n' "$*" >&2; exit 1; }
usage() { echo "Usage: $0 simulator | launch | archive BUILD | upload BUILD | upload-store BUILD"; }
mode=${1:-}
case "$mode" in
  --help|-h) usage; exit 0 ;;
  simulator|launch) [[ $# == 1 ]] || { usage; exit 2; } ;;
  archive|upload|upload-store)
    [[ $# == 2 && $2 =~ ^[1-9][0-9]{0,3}$ ]] || fail "Supply a build number from 2 to 9999."
    (( $2 >= 2 )) || fail "Build 1 went to TestFlight. Use 2 or higher, above the latest build in App Store Connect."
    [[ ${APPLE_TEAM_ID:-} =~ ^[A-Z0-9]{10}$ ]] || fail "Set APPLE_TEAM_ID to the ten-character identifier for your Apple Developer team."
    build=$2 ;;
  *) usage; exit 2 ;;
esac
command -v xcodebuild >/dev/null || fail "Run on a Mac with Xcode selected."
xcodebuild -version
root="$HOME/Library/Developer/iOSBetas/$bundle"
revision=$(git rev-parse --verify HEAD)
# package.json holds the app's version, for Android too. A signed build uses the committed file.
command -v node >/dev/null || fail "Install Node first."
if [[ $mode == simulator || $mode == launch ]]; then package=$(cat package.json); else package=$(git show "$revision:package.json"); fi
version=$(node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).version' <<< "$package")
[[ $version =~ ^[0-9]+[.][0-9]+[.][0-9]+$ ]] || fail "package.json needs a version like 1.2.3, not $version."
printf '%s %s at %s\n' "$bundle" "$version" "$revision"

prepare() {
  command -v pod >/dev/null || fail "Install CocoaPods first."
  npm ci
  npm run build
  ./node_modules/.bin/cap sync ios
}

# Validate the built product, including resources, before installing or distributing it.
inspect_app() {
  local app=$1
  [[ $(plutil -extract CFBundleIdentifier raw "$app/Info.plist") == "$bundle" ]] || fail "Unexpected app identifier."
  [[ $(plutil -extract CFBundleShortVersionString raw "$app/Info.plist") == "$version" ]] || fail "Unexpected version."
  [[ -s "$app/PrivacyInfo.xcprivacy" && -s "$app/Assets.car" ]] || fail "Check the target's privacy manifest and asset catalog."
  plutil -lint "$app/PrivacyInfo.xcprivacy"
  [[ -s "$app/public/index.html" ]] || fail "Missing offline web bundle."
  # The entry point must be present in the signed product, even on a later upload.
  local entry
  entry=$(sed -En 's@.*<script[[:space:]][^>]*src="(\.?/)?((assets|js)/[A-Za-z0-9_.-]+\.js)".*@\2@p' "$app/public/index.html")
  [[ -n "$entry" && -f "$app/public/$entry" && -s "$app/public/$entry" ]] || fail "Missing web app JavaScript entry point."
  # An upload starts from a finished archive, with no synced web files beside it to compare.
  if [[ $mode != upload && $mode != upload-store ]]; then
    # Freshly synced assets must all survive the Xcode copy phase, including lazy chunks.
    cmp -s ios/App/App/capacitor.config.json "$app/capacitor.config.json" || fail "Packaged Capacitor configuration differs."
    diff -qr ios/App/App/public "$app/public" || fail "Packaged web assets differ."
  fi
}

if [[ $mode == simulator || $mode == launch ]]; then
  destination="generic/platform=iOS Simulator"
  if [[ $mode == launch ]]; then
    device=${SIMULATOR_UDID:-booted}
    # Resolve the selected simulator before building and never target a connected phone.
    udid=$(xcrun simctl list devices booted | awk -v device="$device" '
      /iPhone/ && /[(]Booted[)]/ {
        id = $(NF - 1)
        gsub(/[()]/, "", id)
        if (device == "booted" || id == device) print id
      }')
    [[ $udid =~ ^[0-9a-fA-F-]{36}$ ]] || fail "Boot one iPhone in Simulator or set SIMULATOR_UDID to select one booted iPhone."
    destination="platform=iOS Simulator,id=$udid"
  fi
  derived="${PHONE_SIMULATOR_DERIVED_DATA:-$root/Simulator}"
  [[ $derived == /* && $derived != / ]] || fail "Use an absolute directory for simulator DerivedData."
  prepare
  xcodebuild "${project[@]}" -configuration Debug -sdk iphonesimulator \
    -destination "$destination" -derivedDataPath "$derived" CODE_SIGNING_ALLOWED=NO \
    MARKETING_VERSION="$version" build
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
    CODE_SIGN_STYLE=Automatic MARKETING_VERSION="$version" CURRENT_PROJECT_VERSION="$build" archive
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
# Apple refuses public review for a build exported with this key, so only 'upload' sets it.
internal=
[[ $mode == upload ]] && internal='<key>testFlightInternalTestingOnly</key><true/>'
cat > "$options" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  $internal
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>$APPLE_TEAM_ID</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$options" \
  -exportPath "$folder/Export" -allowProvisioningUpdates
printf '%s\n' "$mode" > "$folder/uploaded"
if [[ $mode == upload-store ]]; then
  echo "Upload finished. Nothing is submitted: choose this build for the App Store version in App Store Connect."
else
  echo "Upload finished. Check processing and internal tester access in App Store Connect."
fi
