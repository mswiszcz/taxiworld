"""Ships the stand-in character kit: builds every body and piece of the Tripo Queue (`intake_standin.py`), runs each through
the real intake into client/public (bodies first) and then `art:check`.

Run: python3 tools/art/intake_kit.py   (npm run art:kit:standin; outside the Claude Code sandbox: Blender, basisu,
ImageMagick). A Tripo delivery later replaces one stand-in with `npm run art:intake -- <name>.glb`.
"""

import os
import shutil
import subprocess
import sys

import intake_core as core

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"
WORK = os.path.join(REPO, "tools", "art", "tripo", "models", "_kit")


def blender(script, *args):
    command = [BLENDER, "--background", "--factory-startup", "--python-exit-code", "1", "--python", os.path.join(HERE, script), "--", *args]
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode:
        sys.exit(f"{script} {' '.join(args)} failed:\n{result.stdout[-3000:]}{result.stderr[-3000:]}")
    return result.stdout


def main():
    shutil.rmtree(WORK, ignore_errors=True)
    blender("intake_standin.py", WORK)
    for kind in ("body", *core.PIECE_KINDS):
        for name in core.QUEUE[kind]:
            output = blender("intake.py", os.path.join(WORK, f"{name}.glb"))
            print("\n".join(line for line in output.splitlines() if line.startswith("intake:")), flush=True)
    subprocess.run(["node", os.path.join(HERE, "check.ts")], check=True)


main()
