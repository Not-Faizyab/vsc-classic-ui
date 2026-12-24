#!/bin/bash
# macOS seals apps with a signature, and our change breaks that seal. This finds out what a user would notice.
#   bash e2e/mac-gatekeeper.sh <folder with a throwaway, unpacked VS Code> <folder for screenshots> [folder with an older one]
# It closes every VS Code that runs from those folders and dismisses macOS pop-ups, so it is meant for a test machine.
set -u
shots=$2
profiles=$(mktemp -d)
mkdir -p "$shots"
bad=0

use() { app=$(cd "$(ls -d "$1"/*.app | head -1)" && pwd); root="$app/Contents/Resources/app"; }
patch() { node -e "require('./lib/patch').$1(process.argv[1], 'media', 'gatekeeper')" "$root"; }
seal() { codesign --verify --deep --strict "$app" 2> /dev/null && echo intact || echo broken; }
version() { node -p "require(process.argv[1]).version" "$root/package.json"; }
# What a browser writes on a download that was never opened
mark() {
	xattr -d com.apple.quarantine "$app" 2> /dev/null
	[ "$1" = new ] && xattr -w com.apple.quarantine "0081;00000000;Safari;" "$app"
}
clean() { pkill -9 -f "user-data-dir=$profiles"; killall -9 CoreServicesUIAgent UserNotificationCenter 2> /dev/null; sleep 2; }
# A window means a renderer process of our own profile. An app that macOS holds back never gets that far.
window() { pgrep -f "type=renderer.*user-data-dir=$1|user-data-dir=$1.*type=renderer" > /dev/null; }
try() { # <label> <download state> <expected>
	local profile="$profiles/$(echo "$1" | tr -cs 'a-zA-Z' '-')" result=no
	clean 2> /dev/null; mark "$2"
	# Start it the way a double click does. `open` never returns while a pop-up is waiting, so don't wait for it.
	open -n "$app" --args --user-data-dir="$profile" --skip-welcome --disable-gpu > /dev/null 2>&1 &
	# macOS checks a download first, which takes a while for an app this big
	for _ in $(seq 1 20); do sleep 3; window "$profile" && { result=yes; sleep 5; break; }; done
	screencapture -x "$shots/mac-$(basename "$profile").png" 2> /dev/null
	printf '%-36s seal %-7s opens: %s\n' "$1" "$(seal)" "$result"
	[ "$result" = "$3" ] || bad=1
}

echo "macOS $(sw_vers -productVersion), Gatekeeper: $(spctl --status 2>&1)"
use "$1"
try "untouched" none yes
try "untouched, never opened" new no # macOS asks first
patch apply
try "Classic UI" none yes
try "Classic UI, never opened" new no # nobody can have this: the extension runs inside an opened VS Code
patch remove; clean 2> /dev/null; mark none
[ "$(seal)" = intact ] || { echo "Turn Off did not restore the seal"; bad=1; }

# Now the way it really happens: VS Code sits in Applications and makes the change itself, which macOS could refuse
installed="/Applications/$(basename "$app")"
if [ -e "$installed" ]; then echo "skipped the Applications check: $installed is already there"; else
	ditto "$app" "$installed"
	html="$installed/Contents/Resources/app/out/vs/code/electron-browser/workbench/workbench.html"
	driver="$profiles/driver"; mkdir -p "$driver" "$profiles/own/User"
	echo '{"name":"driver","publisher":"test","version":"1.0.0","engines":{"vscode":"^1.147.0"},"main":"./main.js","activationEvents":["onStartupFinished"]}' > "$driver/package.json"
	echo 'exports.activate = () => require("vscode").commands.executeCommand("classicUI.enable");' > "$driver/main.js"
	echo '{"classicUI.mode":"rebuild","update.mode":"none","security.workspace.trust.enabled":false}' > "$profiles/own/User/settings.json"
	xattr -w com.apple.quarantine "01c1;00000000;Safari;" "$installed" # a download the user has approved
	open -n "$installed" --args --user-data-dir="$profiles/own" --extensionDevelopmentPath="$PWD" --extensionDevelopmentPath="$driver" --skip-welcome --disable-gpu > /dev/null 2>&1 &
	result=no
	for _ in $(seq 1 25); do sleep 3; grep -q "classic-ui:start" "$html" && { result=yes; break; }; done
	sleep 5; screencapture -x "$shots/mac-applications.png" 2> /dev/null
	echo "VS Code in Applications may change itself: $result"
	[ $result = yes ] || bad=1
	clean 2> /dev/null; result=no
	open -n "$installed" --args --user-data-dir="$profiles/again" --skip-welcome --disable-gpu > /dev/null 2>&1 &
	for _ in $(seq 1 20); do sleep 3; window "$profiles/again" && { result=yes; sleep 5; break; }; done
	screencapture -x "$shots/mac-applications-again.png" 2> /dev/null
	echo "and opens again afterwards: $result"
	[ $result = yes ] || bad=1
	clean 2> /dev/null; rm -rf "$installed"
fi

if [ $# -gt 2 ]; then # Can a changed VS Code still update itself?
	use "$3"
	before=$(version)
	patch apply
	open -n "$app" --args --user-data-dir="$profiles/update" --skip-welcome --disable-gpu
	for _ in $(seq 1 40); do sleep 5; ls -d ~/Library/Caches/com.microsoft.VSCode.ShipIt/update.*/*.app > /dev/null 2>&1 && break; done
	sleep 15
	screencapture -x "$shots/mac-update.png" 2> /dev/null
	pkill -TERM -f "Contents/MacOS/[^ ]+ --user-data-dir=$profiles/update"
	for _ in $(seq 1 18); do sleep 5; [ "$(version 2> /dev/null)" != "$before" ] && break; done
	after=$(version)
	echo "update with Classic UI on: $before -> $after, seal $(seal)"
	[ "$after" != "$before" ] || { bad=1; tail -20 ~/Library/Caches/com.microsoft.VSCode.ShipIt/ShipIt_stderr.log 2> /dev/null; grep -rih "update" "$profiles/update/logs" 2> /dev/null | tail -15; }
fi
clean 2> /dev/null
exit $bad
