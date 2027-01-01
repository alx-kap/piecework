# Piecework

A 3D jigsaw puzzle table that runs in the browser. Pick a painting or your own picture, have it cut into about 250 or 500 pieces, and put it together on a wooden table.

**Play:** https://alx-kap.github.io/piecework/

## Features

- Three cuts: ribbon (even grid), random (irregular) and wave (bending rows). Every puzzle is cut fresh.
- Eight paintings built in, or upload, drop or paste your own picture. Your pictures stay in your browser.
- Pieces join anywhere on the table, and one puzzle in progress saves automatically in your browser.
- Edges only, tidy, hint, guide picture, multi-select, and a tilting camera.

## Controls

| Laptop | iPad |
|---|---|
| Click a piece to pick it up, click again to put it down, or drag it | Drag a piece |
| R, Space or right-click to turn it, Q to turn it back | Tap a piece to turn it |
| Two-finger scroll to pan, pinch or mouse wheel to zoom | Drag the table to pan, pinch to zoom |
| Shift and drag to select several | Select button |
| Alt and drag to tilt the view | Tilt button |

Press `?` in the game for the full list.

## Run it locally

No build step. Serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Code

- `cut.js`: cuts the picture into interlocking outlines
- `scene.js`: Three.js table, lighting, camera and pieces
- `game.js`: controls, snapping, saving and interface

Three.js and the font load from public CDNs.

## Pictures

The paintings are by Vincent van Gogh, Hokusai, Claude Monet and Albert Bierstadt, and are in the public domain.
