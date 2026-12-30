#!/bin/bash
# Installs the collector for the current user from this checkout: code, start script and a user timer every 10 minutes.
# Put its settings in ~/.config/parallax/collector.env first (host/parallax-collect lists them).
set -euo pipefail
cd "$(dirname "$0")/.."
LIB="$HOME/.local/lib/parallax-collector"
mkdir -p "$LIB" "$HOME/.local/bin" "$HOME/.config/systemd/user"
rsync -a --delete --exclude node_modules --exclude test --exclude host ./ "$LIB/"
(cd "$LIB" && npm ci --ignore-scripts --omit=dev --no-fund --no-audit)
install -m 755 host/parallax-collect "$HOME/.local/bin/"
install -m 644 host/parallax-collect.service host/parallax-collect.timer "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable --now parallax-collect.timer
