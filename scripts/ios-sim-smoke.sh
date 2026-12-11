#!/usr/bin/env bash
# The iPhone app's Simulator smoke run (v9.37.0). On a Mac with Xcode 26 and Node 24 (Capacitor 9's CLI needs it):
#   npm run ios:sim                        an iPhone 17 Simulator (IOS_SIM="iPhone 16e" npm run ios:sim for another)
# It builds the app for the Simulator, installs it, and leaves Library/islamdunk/smoke.json in the app's data folder.
# The app sees that file at start (mobile/ios-layer.js), plays a Quick Play match to the end on its own and writes
# Library/islamdunk/smoke-result.json: finished, the score, frame times, the start time, JavaScript errors.
# The script waits for it, takes a screenshot and reads the app's log for errors. Output: ios/build/smoke/.
# Not part of CI (it needs a Mac). Exit 1 if the match didn't finish, a JavaScript error happened or the log has one.
set -euo pipefail
cd "$(dirname "$0")/.."
DEVICE="${IOS_SIM:-iPhone 17}"
BUNDLE=com.masaajidgames.islamdunk
OUT=ios/build/smoke
mkdir -p "$OUT"

echo "== build the web side and sync it into the Xcode project"
npx vite build --mode ios
node scripts/ios-version.mjs
npx cap sync ios

echo "== build for the Simulator ($DEVICE)"
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "platform=iOS Simulator,name=$DEVICE" -derivedDataPath ios/build/derived build -quiet
APP=$(ls -d ios/build/derived/Build/Products/Debug-iphonesimulator/App.app)

echo "== install and start"
xcrun simctl boot "$DEVICE" 2>/dev/null || true
xcrun simctl bootstatus "$DEVICE" -b >/dev/null
open -a Simulator || true
xcrun simctl terminate "$DEVICE" "$BUNDLE" 2>/dev/null || true
xcrun simctl install "$DEVICE" "$APP"
DATA=$(xcrun simctl get_app_container "$DEVICE" "$BUNDLE" data)
mkdir -p "$DATA/Library/islamdunk"
rm -f "$DATA/Library/islamdunk/smoke-result.json"
echo '{"periodSeconds":30}' > "$DATA/Library/islamdunk/smoke.json"
START=$(date +%s)
xcrun simctl launch "$DEVICE" "$BUNDLE" >/dev/null

echo "== the match plays itself (up to 10 minutes)"
RESULT="$DATA/Library/islamdunk/smoke-result.json"
for i in $(seq 1 300); do [ -f "$RESULT" ] && break; sleep 2; done
xcrun simctl io "$DEVICE" screenshot "$OUT/screenshot.png" >/dev/null 2>&1 || true
xcrun simctl spawn "$DEVICE" log show --style compact --start "$(date -r "$START" '+%Y-%m-%d %H:%M:%S')" \
  --predicate 'process == "App"' > "$OUT/app.log" 2>/dev/null || true
grep -iE "error|exception|crash" "$OUT/app.log" | grep -viE "ErrorReporting|errors\":\[\]" > "$OUT/log-errors.txt" || true

if [ ! -f "$RESULT" ]; then echo "FAIL: no result after 10 minutes (screenshot: $OUT/screenshot.png)"; exit 1; fi
cp "$RESULT" "$OUT/smoke-result.json"
cat "$OUT/smoke-result.json"; echo
node -e '
const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")), logErr = require("fs").readFileSync(process.argv[2], "utf8").trim();
console.log(`finished ${r.finished} (${r.score.join("-")}), ${r.frames} frames over ${r.matchSeconds} s, frame time p50 ${r.p50ms} ms, p95 ${r.p95ms} ms, title ${r.startToTitleMs} ms after the page started, temperature ${r.thermal}`);
console.log(`JavaScript errors: ${r.errors.length ? r.errors.join(" | ") : "none"}; app log lines with an error: ${logErr ? logErr.split("\n").length + " (see log-errors.txt)" : "none"}`);
process.exit(r.finished && !r.errors.length && !logErr ? 0 : 1);
' "$OUT/smoke-result.json" "$OUT/log-errors.txt"
