#!/usr/bin/env bash
set -euo pipefail

AGENT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LAUNCH_AGENTS="$HOME/Library/LaunchAgents"
NODE="$(command -v node)"
APPIUM="$AGENT_DIR/node_modules/.bin/appium"
[ -x "$APPIUM" ] || APPIUM="$(cd "$AGENT_DIR/../.." && pwd)/node_modules/@asoreach/ads-agent/node_modules/.bin/appium"
PATH_ENV="$(dirname "$NODE"):/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
mkdir -p "$AGENT_DIR/logs" "$LAUNCH_AGENTS"

write_plist() {
	local label=$1 args=$2 env=$3
	cat > "$LAUNCH_AGENTS/$label.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Label</key><string>$label</string>
	<key>ProgramArguments</key><array>$args</array>
	<key>WorkingDirectory</key><string>$AGENT_DIR</string>
	<key>EnvironmentVariables</key><dict>
		<key>PATH</key><string>$PATH_ENV</string>$env
	</dict>
	<key>RunAtLoad</key><true/>
	<key>KeepAlive</key><true/>
	<key>ThrottleInterval</key><integer>30</integer>
	<key>StandardOutPath</key><string>$AGENT_DIR/logs/$label.log</string>
	<key>StandardErrorPath</key><string>$AGENT_DIR/logs/$label.log</string>
</dict>
</plist>
EOF
	launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
	while launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1; do sleep 1; done
	launchctl bootstrap "gui/$(id -u)" "$LAUNCH_AGENTS/$label.plist"
	echo "loaded $label"
}

write_plist com.asoreach.appium \
	"<string>$NODE</string><string>$APPIUM</string><string>--port</string><string>4723</string><string>--log-level</string><string>info</string>" \
	"<key>APPIUM_HOME</key><string>$AGENT_DIR/.appium</string>"

write_plist com.asoreach.ads-agent \
	"<string>/usr/bin/caffeinate</string><string>-is</string><string>$NODE</string><string>--env-file=.env</string><string>--import</string><string>tsx</string><string>src/agent.ts</string>" \
	""

write_plist com.asoreach.ads-session \
	"<string>$NODE</string><string>--import</string><string>tsx</string><string>src/adsSession.ts</string>" \
	""
