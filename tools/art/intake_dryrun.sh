#!/usr/bin/env bash
# Usage: tools/art/intake_dryrun.sh [WORKDIR]
# Proves intake.py on stand-ins built in Blender (tools/art/intake_standin.py): runs every asset path into WORKDIR
# (default tools/art/tripo/models/_dryrun, git-ignored; it is deleted first, so it must be inside tools/art/tripo/) and refreshes the nine fixtures behind tools/art/intake.test.ts.
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
work=${1:-$root/tools/art/tripo/models/_dryrun}
blender=/Applications/Blender.app/Contents/MacOS/Blender
fixtures=$root/tools/art/intake_fixtures

work=$(python3 -c 'import os, sys; print(os.path.abspath(sys.argv[1]))' "$work")
case "$work" in
  "$root"/tools/art/tripo/?*) ;;
  *) echo "intake_dryrun: WORKDIR must be inside tools/art/tripo/ (got $work)" >&2; exit 1 ;;
esac

rm -rf "$work"
mkdir -p "$work" "$fixtures"
"$blender" --background --factory-startup --python-exit-code 1 --python "$root/tools/art/intake_standin.py" -- "$work/in" > "$work/standin.log"

run() {
  "$blender" --background --factory-startup --python-exit-code 1 --python "$root/tools/art/intake.py" -- "$@" --out "$work/public" --source "$work/source" > "$work/intake.log"
  grep '^intake:' "$work/intake.log"
}
run "$work/in/body_base_male.glb"
run "$work/in/body_base_female.glb"
run "$work/in/hair_neat.glb"
run "$work/in/top_tshirt.glb"
run "$work/in/top_tshirt.glb" --body female
run "$work/in/top_tshirt.glb"
grep -q '^intake: top_tshirt_f.glb is hand-fitted: kept' "$work/intake.log" || { echo "intake_dryrun: the hand-fitted top_tshirt_f.glb was not kept" >&2; exit 1; }
run "$work/in/top_jacket.glb"
run "$work/in/two_colour/top_tshirt.glb"
cp "$work/public/models/top_tshirt.glb" "$fixtures/top_two_colour.glb"
run "$work/in/cat.glb" --height 0.45
run "$work/in/ped_casual_man.glb"
run "$work/in/ped_casual_woman.glb"

cp "$work/public/models/body_base_male.glb" "$work/public/models/body_base_female.glb" "$work/public/models/hair_neat.glb" "$work/public/models/hair_neat_f.glb" \
  "$work/public/models/top_jacket.glb" "$work/public/models/ped_casual_man.glb" "$work/public/models/ped_casual_man_far.glb" \
  "$work/public/models/ped_casual_woman.glb" "$fixtures/"
