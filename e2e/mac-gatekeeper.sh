#!/bin/bash
# macOS seals apps with a signature, and our change breaks that seal. This finds out what a user would notice.
#   bash e2e/mac-gatekeeper.sh <folder with an unpacked VS Code>
set -u
app=$(ls -d "$1"/*.app | head -1)
root="$app/Contents/Resources/app"
profile=$(mktemp -d)

opens() { # start it the way a double click does, and see whether it is still running a little later
	open -n "$app" --args --user-data-dir="$profile/user" --extensions-dir="$profile/ext" --disable-gpu 2>&1
	sleep 15
	if pgrep -f "$profile/user" > /dev/null; then echo yes; pkill -f "$profile/user"; sleep 3; else echo no; fi
}
patch() { node -e "require('./lib/patch').$1(process.argv[1], 'media', 'gatekeeper')" "$root"; }
seal() { codesign --verify --deep --strict "$app" 2> /dev/null && echo intact || echo broken; }

echo "macOS $(sw_vers -productVersion)"
echo "untouched:                     seal $(seal), opens: $(opens)"
patch apply
after=$(opens)
echo "with Classic UI:               seal $(seal), opens: $after"
xattr -w com.apple.quarantine "0081;00000000;Safari;" "$app"
echo "with Classic UI, new download: seal $(seal), opens: $(opens)"
xattr -d com.apple.quarantine "$app"
patch remove
echo "after Turn Off:                seal $(seal), opens: $(opens)"

[ "$after" = yes ] && [ "$(seal)" = intact ]
