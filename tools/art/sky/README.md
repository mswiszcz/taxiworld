# Sky panoramas

- `generate.sh OUT_DIR [N]` asks Codex for N independent stylised sky images (default 3, three at a time) and saves them as `OUT_DIR/sky-<k>-raw.png`. Run it outside the Claude Code sandbox.
- `compose.py RAW OUT [WIDTH]` makes a raw image wrap horizontally and turns it into a 2:1 equirectangular map (default 2048×1024) with the horizon at the middle row, and prints its colour and wrap stats.
- Example: `tools/art/sky/generate.sh tools/art/sky/out 3`, then `uv run tools/art/sky/compose.py tools/art/sky/out/sky-1-raw.png tools/art/sky/out/sky-1.png`.
- Game textures: flip the panorama vertically (`magick IN -flip FLIPPED.png`; compressed textures ignore `flipY`) and run `tools/art/ktx2.sh color FLIPPED.png client/public/textures/sky-<W>.ktx2`. 4096 comes from `tools/art/source/sky.png`, 2048 from `compose.py tools/art/sky/out/sky-1-raw.png OUT 2048`.
