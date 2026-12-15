#!/bin/sh
# Pure Swift on Linux or macOS. The platform parses below do not type-check Apple SDKs.
set -eu
cd "$(dirname "$0")/.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
swiftc -swift-version 5 ios/App/WristLink.swift ios/App/Watch/WatchApp.swift scripts/watch-tests/main.swift -o "$out/test"
"$out/test"
for suffix in '' '-simulator'; do
    swiftc -frontend -parse -target "arm64-apple-ios15.0$suffix" ios/App/WristLink.swift ios/App/App/SceneDelegate.swift
    swiftc -frontend -parse -target "arm64-apple-watchos10.0$suffix" ios/App/WristLink.swift ios/App/Watch/*.swift
done
