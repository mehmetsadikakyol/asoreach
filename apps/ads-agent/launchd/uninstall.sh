#!/usr/bin/env bash
set -euo pipefail

for label in com.asoreach.ads-agent com.asoreach.appium com.asoreach.ads-session; do
	launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
	rm -f "$HOME/Library/LaunchAgents/$label.plist"
	echo "removed $label"
done
