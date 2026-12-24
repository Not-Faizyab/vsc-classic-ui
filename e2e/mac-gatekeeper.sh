#!/bin/bash
# macOS seals apps with a signature, and our change breaks that seal. This finds out what a user would notice.
#   bash e2e/mac-gatekeeper.sh <folder with a throwaway, unpacked VS Code> <folder for screenshots>
set -u
app=$(ls -d "$1"/*.app | head -1)
shots=$2
root="$app/Contents/Resources/app"
profile=$(mktemp -d)
mkdir -p "$shots"

patch() { node -e "require('./lib/patch').$1(process.argv[1], 'media', 'gatekeeper')" "$root"; }
seal() { codesign --verify --deep --strict "$app" 2> /dev/null && echo intact || echo broken; }
# What a browser writes on a download: "new" has never been opened, "approved" is after the user clicked Open once
mark() {
	xattr -d com.apple.quarantine "$app" 2> /dev/null
	case $1 in new) xattr -w com.apple.quarantine "0081;00000000;Safari;" "$app" ;; approved) xattr -w com.apple.quarantine "01c1;00000000;Safari;" "$app" ;; esac
}
# Start it the way a double click does. `open` never returns while a macOS pop-up is waiting, so don't wait for it.
try() { # <label> <download state>
	mark "$2"
	open -n "$app" --args --user-data-dir="$profile/$2" --disable-gpu > /dev/null 2>&1 &
	local opener=$! result=no
	sleep 14
	# The opener itself has the same arguments, so look for the app only
	pgrep -f "Contents/MacOS/.*user-data-dir=$profile" > /dev/null && result=yes
	screencapture -x "$shots/mac-$(echo "$1" | tr -cs 'a-zA-Z' '-').png" 2> /dev/null
	kill "$opener" 2> /dev/null; wait "$opener" 2> /dev/null
	pkill -f "user-data-dir=$profile"; killall CoreServicesUIAgent 2> /dev/null
	sleep 2
	printf '%-42s seal %-7s opens: %s\n' "$1" "$(seal)" "$result"
	[ "$result" = yes ]
}

echo "macOS $(sw_vers -productVersion), Gatekeeper: $(spctl --status 2>&1)"
bad=0
try "untouched" none || bad=1
patch apply
try "Classic UI" none || bad=1
try "Classic UI, approved download" approved || bad=1
try "Classic UI, never opened download" new     # for information: macOS asks about these anyway
patch remove
try "untouched, never opened download" new      # for comparison
mark none
[ "$(seal)" = intact ] || { echo "Turn Off did not restore the seal"; bad=1; }
exit $bad
