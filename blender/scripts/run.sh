#!/bin/bash
# Runs a script of this folder in a Blender process of its own, once enough memory is free.
#   BLENDER=<path to blender> blender/scripts/run.sh render.py --view record-front --out captures/blender-ref
# Under WSL with Blender on the Windows host, paths are translated and the host's memory is checked.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
: "${BLENDER:?set BLENDER to the path of the Blender executable}"
script=$here/$1
shift
# One Blender of ours at a time.
exec 9>"${TMPDIR:-/tmp}/grooveframe-blender.lock"
flock 9
windows=false
[[ $BLENDER == *.exe ]] && windows=true
if $windows; then
  for _ in $(seq 100); do
    free=$(cd /mnt/c && powershell.exe -NoProfile -Command '[int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1024)' | tr -d '\r')
    ((free > 2500)) && break
    echo "only $free MB free, waiting" >&2
    sleep 5
  done
  ((free > 2500)) || { echo 'not enough free memory' >&2; exit 1; }
  script=$(wslpath -w "$script")
fi
args=()
for a in "$@"; do
  if $windows && [[ $a == */* ]]; then
    [[ $a == /* ]] || a=$PWD/$a
    a=$(wslpath -m "$(realpath -m "$a")")
  fi
  args+=("$a")
done
"$BLENDER" --background --factory-startup --python-exit-code 1 --python "$script" -- "${args[@]}" 2>&1 |
  grep -v 'CUEW\|cannot be made relative\|^$' | tr -d '\r'
