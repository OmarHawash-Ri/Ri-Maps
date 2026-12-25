#!/usr/bin/env bash
# Builds release/Ri-Maps.ipa on Linux with xtool. Add --install to put it on the connected iPhone.
# XTOOL picks the program: a patched xtool is needed to share data with widgets on a free Apple account.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/share/swiftly/bin:$PATH"
XTOOL="${XTOOL:-$(command -v "$HOME/.local/bin/xtool-ri-groups" || command -v xtool)}"

npm run build
npx cap sync ios
rm -rf iphone/build
mkdir -p iphone/build release
cp -r dist iphone/build/public
cp ios/App/App/capacitor.config.json ios/App/App/config.xml iphone/build/

(cd iphone && "$XTOOL" dev build --configuration release --ipa)

# An empty widget still builds, so make sure its code is really there.
size=$(unzip -l iphone/xtool/RiMaps.ipa | awk '/RiWidget.appex\/RiWidget$/ {print $1}')
[ "${size:-0}" -gt 200000 ] || { echo "The widget came out empty (${size:-0} bytes)"; exit 1; }

python3 iphone/check_app.py iphone/xtool/RiMaps.ipa

cp iphone/xtool/RiMaps.ipa release/Ri-Maps.ipa
echo "Built release/Ri-Maps.ipa"
if [ "${1:-}" = "--install" ]; then "$XTOOL" install --usb release/Ri-Maps.ipa; fi
