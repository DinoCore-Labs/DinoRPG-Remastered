#!/usr/bin/env bash
# Run from Linux Mint. Only read the live file on the VPS.
set -euo pipefail
umask 077
host=dinorpg
source_path=/opt/dinorpg/packages/bot/data/xp.json
dir="$HOME/.local/share/dinorpg-bot/imports"
mkdir -p "$dir"
file=$(mktemp "$dir/xp-vps-XXXXXXXX.json")
trap 'rm -f -- "$file"' EXIT
for attempt in 1 2 3; do
    scp -q "$host:$source_path" "$file" >&2
    remote=$(ssh "$host" "sha256sum -- '$source_path'")
    local_hash=$(sha256sum < "$file")
    if [[ -s "$file" && ${remote%% *} == "${local_hash%% *}" ]]; then
        trap - EXIT
        printf '%s\n' "$file"
        exit 0
    fi
    sleep 1
done
echo "Copie instable ou vide. Relance le transfert." >&2
exit 1
