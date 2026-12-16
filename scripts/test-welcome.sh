#!/bin/sh
# Run the actual Debug poll and marker writer against host-only framework stand-ins.
set -eu
cd "$(dirname "$0")/.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
scene=ios/App/App/SceneDelegate.swift
{
    cat scripts/welcome-tests/platform.swift
    sed -n '/^private struct WelcomeAssetRouter: Router {/,/^}$/p' "$scene"
    sed -n '/^private final class OpeningWebView: WKWebView {/,/^}$/p' "$scene"
    sed -n '/^private final class OpeningStatus {/,/^}$/p' "$scene" | sed 's/DispatchQueue.main/PollQueue.main/g'
    echo "extension Controller {"
    sed -n '/^    private func checkWelcome(/,/^    }$/p' "$scene" | sed 's/DispatchQueue.main.asyncAfter/PollQueue.main.asyncAfter/'
    echo '}'
    sed -n '/^private struct WelcomePageTiming {/,/^}$/p' "$scene"
    echo "extension WelcomeDocumentObserver {"
    sed -n '/^    static func sample(_ message: WKScriptMessage,/,/^    }$/p' "$scene"
    echo '}'
    sed -n '/^private struct WelcomeTimeline {/,/^}$/p' "$scene"
    cat scripts/welcome-tests/main.swift
} >"$out/main.swift"
# The iOS workflow runs this before installing JavaScript packages.
router=node_modules/@capacitor/ios/Capacitor/Capacitor/Router.swift
if ! test -f "$router"; then
    router="$out/Router.swift"
    printf '%s\n' 'protocol Router { var basePath: String { get set }; func route(for path: String) -> String }' > "$router"
fi
swiftc -swift-version 5 "$router" ios/App/WristLink.swift "$out/main.swift" -o "$out/test"
"$out/test" "$out/marker"
