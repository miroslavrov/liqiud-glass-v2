#!/bin/bash
set -e
cd "$(dirname "$0")"
export DEVELOPER_DIR=/Applications/Xcode-27.0-RC.app/Contents/Developer
SDK=$(xcrun --sdk iphonesimulator --show-sdk-path)
rm -rf build/GlassRef.app && mkdir -p build/GlassRef.app
xcrun swiftc -parse-as-library -sdk "$SDK" -target arm64-apple-ios26.0-simulator -O App.swift -o build/GlassRef.app/GlassRef
cp Info.plist build/GlassRef.app/
cp ../backgrounds/*.png ../probe/bg/*.png ../probe/layout.json build/GlassRef.app/
codesign -s - build/GlassRef.app >/dev/null 2>&1 || true
echo built
