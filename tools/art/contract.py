"""The art contract from its single sources: the part-node pattern (shared/src/partNode.json) and tools/art/check.ts."""

import json
import os
import re
import shutil
import subprocess
import tempfile

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHECK = os.path.join(REPO, "tools", "art", "check.ts")

with open(os.path.join(REPO, "shared", "src", "partNode.json")) as file:
    PART_NODE = re.compile(json.load(file)["pattern"])


def art_check(path, family=None):
    """Problems tools/art/check.ts finds in one GLB, judged by its family (from the file name unless given)."""
    node = shutil.which("node")
    if not node:
        return ["node is not on PATH; it runs tools/art/check.ts"]
    command = [node, CHECK, *(["--family", family] if family else []), path]
    result = subprocess.run(command, capture_output=True, text=True)
    return [line for line in result.stderr.splitlines() if line] if result.returncode else []


def staging(directory):
    """A scratch directory next to the outputs, so files move into place with os.replace."""
    os.makedirs(directory, exist_ok=True)
    return tempfile.mkdtemp(prefix=".staging-", dir=directory)


def publish(moves, scratch):
    """Moves each staged file to its final path, then removes the scratch directory."""
    for staged, final in moves:
        os.makedirs(os.path.dirname(final), exist_ok=True)
        os.replace(staged, final)
    shutil.rmtree(scratch, ignore_errors=True)
