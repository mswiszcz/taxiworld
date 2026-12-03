# Sky panoramas

- `generate.sh OUT_DIR [N]` asks Codex for N independent stylised sky images (default 3, three at a time) and saves them as `OUT_DIR/sky-<k>-raw.png`. Run it outside the Claude Code sandbox.
- `compose.py RAW OUT [WIDTH]` makes a raw image wrap horizontally and turns it into a 2:1 equirectangular map (default 2048×1024) with the horizon at the middle row, and prints its colour and wrap stats.
- Example: `tools/art/sky/generate.sh tools/art/sky/out 3`, then `uv run tools/art/sky/compose.py tools/art/sky/out/sky-1-raw.png tools/art/sky/out/sky-1.png`.
- Game textures: `tools/art/ktx2.sh color tools/art/source/sky.png client/public/textures/sky-4096.ktx2`; the 2048 one is `compose.py tools/art/sky/out/sky-1-raw.png $TMPDIR/sky-2048.png 2048` encoded the same way to `client/public/textures/sky-2048.ktx2`.
