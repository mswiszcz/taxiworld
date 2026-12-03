# Ledger: rooftop survey

Request (2026-12-03): "still the same on the rooftops, I would suggest to free the camera … and do a few screenshots around the map on the rooftop level". This survey is the evidence base for the general defect checker and the building restructure ([[building-restructure]]).

Branch `feat/rooftop-survey`, base `40144cb`. Harness: `client/dev/camera.html`, see [[Client#Dev camera]].

## Method

- All four city files ship: `london` is the public map, `london-westminster`, `london-covent-garden` and `london-soho` are party maps (`CITIES` in `shared/src/constants.ts`).
- 39 spots, chosen from the city JSON by a script: step changes (touching footprints whose heights differ by more than 3 m), tall blocks (≥ 30 m), terraces (10–20 m with party walls), big footprints (> 2,500 m²) and random buildings. Every third spot looks down at 30–45°; the others sit 5–12 m above the roof and look across.
- Desktop on all 39 spots; phone and low on spots 1, 5, 13, 16, 22, 25, 31 and 34. 1280×720, fov 65. Four extra shots in `extra/`.
- Every shot was looked at in full, and zoomed crops where something looked wrong.
- Screenshots: `/tmp/claude-501/rooftops/<city>/<profile>/<n>.png`; contact sheets: `/tmp/claude-501/rooftops/<city>/contact-sheet.png` and `extra/contact-sheet.png`.

> [!note] Building indexes
> The index in the spot table is the building the camera was aimed at (the pair is lower/higher for a step change). The defect is often on a neighbour in the same frame, so treat the index as "near here", not as the culprit.

## Spots

URL: `http://localhost:5173/dev/camera.html?city=<city>&profile=<profile>&<params>&fov=65`

| #   | City                 | Kind    | Building  | Params                                          |
| --- | -------------------- | ------- | --------- | ----------------------------------------------- |
| 1   | london               | step    | 2187/829  | x=96.4&y=675.6&h=27.0&yaw=-149.1&pitch=-13.7    |
| 2   | london               | step    | 2193/315  | x=-126.0&y=-541.1&h=30.6&yaw=-158.7&pitch=-18.4 |
| 3   | london               | step    | 2278/1080 | x=-267.4&y=582.6&h=34.8&yaw=29.9&pitch=-45      |
| 4   | london               | step    | 2326/113  | x=-583.8&y=640.1&h=29.9&yaw=-157.7&pitch=-11.3  |
| 5   | london               | tall    | 4         | x=716.1&y=-201.0&h=113.5&yaw=20.4&pitch=-17.1   |
| 6   | london               | tall    | 6         | x=675.7&y=-258.6&h=97&yaw=14.6&pitch=-45        |
| 7   | london               | terrace | 1945      | x=991.3&y=-497.9&h=23.2&yaw=25.5&pitch=-16.4    |
| 8   | london               | terrace | 2566      | x=-338.7&y=674.2&h=19.9&yaw=-142.9&pitch=-12.5  |
| 9   | london               | big     | 37        | x=111.6&y=-419.8&h=54&yaw=-144.9&pitch=-45      |
| 10  | london               | big     | 1986      | x=41.1&y=-428.8&h=22.5&yaw=76.4&pitch=-15.9     |
| 11  | london               | random  | 1174      | x=906.8&y=-95.1&h=27.9&yaw=-1.3&pitch=-17.4     |
| 12  | london               | random  | 201       | x=-943.6&y=-91.1&h=45.2&yaw=-12.4&pitch=-45     |
| 13  | london-soho          | step    | 1135/690  | x=244.7&y=250.2&h=22.4&yaw=9.1&pitch=-15.1      |
| 14  | london-soho          | step    | 827/503   | x=-200.8&y=-384.2&h=26.3&yaw=172.9&pitch=-17.2  |
| 15  | london-soho          | step    | 943/358   | x=397.4&y=220.3&h=34.8&yaw=-4.0&pitch=-45       |
| 16  | london-soho          | tall    | 1         | x=128.8&y=-175.5&h=68.2&yaw=-165.9&pitch=-16.4  |
| 17  | london-soho          | tall    | 0         | x=376.4&y=-95.2&h=65.9&yaw=26.3&pitch=-12.1     |
| 18  | london-soho          | terrace | 688       | x=97.2&y=244.2&h=38&yaw=70.3&pitch=-45          |
| 19  | london-soho          | terrace | 402       | x=-352.5&y=165.2&h=27.7&yaw=34.0&pitch=-14.6    |
| 20  | london-soho          | big     | 858       | x=-354.6&y=-329.4&h=22.9&yaw=-158.2&pitch=-15.4 |
| 21  | london-soho          | big     | 394       | x=-179.1&y=68.5&h=41.1&yaw=177.5&pitch=-45      |
| 22  | london-covent-garden | step    | 636/312   | x=-166.6&y=-111.2&h=22.4&yaw=39.9&pitch=-13.1   |
| 23  | london-covent-garden | step    | 270/159   | x=-20.2&y=-38.9&h=27.3&yaw=85.8&pitch=-19.4     |
| 24  | london-covent-garden | step    | 641/236   | x=-94.6&y=-103.7&h=34.8&yaw=-120.1&pitch=-45    |
| 25  | london-covent-garden | tall    | 7         | x=-305.5&y=-143.0&h=38.8&yaw=-35.4&pitch=-13.6  |
| 26  | london-covent-garden | tall    | 2         | x=-319.2&y=-154.7&h=48.2&yaw=-25.0&pitch=-16.7  |
| 27  | london-covent-garden | terrace | 173       | x=-61.2&y=136.6&h=41.3&yaw=175.1&pitch=-45      |
| 28  | london-covent-garden | terrace | 527       | x=-20.5&y=270.0&h=20.2&yaw=65.8&pitch=-13.8     |
| 29  | london-covent-garden | big     | 448       | x=-142.1&y=-185.5&h=22.8&yaw=-150.1&pitch=-19.1 |
| 30  | london-covent-garden | big     | 175       | x=-181.1&y=-328.4&h=41.2&yaw=-175.7&pitch=-45   |
| 31  | london-westminster   | step    | 96/31     | x=-266.6&y=349.6&h=32.3&yaw=-65.3&pitch=-21.1   |
| 32  | london-westminster   | step    | 127/53    | x=-188.7&y=257.5&h=30.6&yaw=55.8&pitch=-13.8    |
| 33  | london-westminster   | step    | 191/54    | x=-254.1&y=373.5&h=34.5&yaw=162.7&pitch=-45     |
| 34  | london-westminster   | tall    | 0         | x=247.9&y=28.5&h=144.9&yaw=65.0&pitch=-14.2     |
| 35  | london-westminster   | tall    | 3         | x=-375.7&y=-344.4&h=76.4&yaw=-38.1&pitch=-14.7  |
| 36  | london-westminster   | terrace | 166       | x=-69.2&y=-330.3&h=34.8&yaw=-111.4&pitch=-45    |
| 37  | london-westminster   | terrace | 198       | x=-236.7&y=76.7&h=18.7&yaw=174.5&pitch=-12.5    |
| 38  | london-westminster   | big     | 127       | x=-202.8&y=265.5&h=25.4&yaw=36.3&pitch=-18.7    |
| 39  | london-westminster   | big     | 195       | x=-421.2&y=303.4&h=34.1&yaw=13.2&pitch=-45      |

Extra shots (`/tmp/claude-501/rooftops/extra/`):

| File            | URL params                                                                         |
| --------------- | ---------------------------------------------------------------------------------- |
| `glare-low`     | city=london&profile=low&x=675.7&y=-258.6&h=97&yaw=14.6&pitch=-45                   |
| `glare-phone`   | city=london&profile=phone&x=675.7&y=-258.6&h=97&yaw=14.6&pitch=-45                 |
| `hairline-zoom` | city=london-soho&profile=desktop&x=-200.8&y=-384.2&h=26.3&yaw=150&pitch=-17&fov=35 |
| `hairline-top`  | city=london-soho&profile=desktop&x=-230.6&y=-380.5&h=70&yaw=172.9&pitch=-89        |

## Defect catalogue

Most severe first: what a player sees from the chase camera, then what only shows from above. "Spots" counts the 39 desktop spots plus the profile comparisons; a class can be in a frame and still be missed, so counts are lower bounds.

### 1. Hairline slivers across the air

Straight 1–2 px white or cream lines that run from a coping corner across open air, over streets and other roofs, to a point tens of metres away (sometimes a chimney or another coping). Not wires: the game has no wire, cable or bunting geometry.

- Spots: 12 (1, 4, 8, 10, 12, 13, 14, 18, 19, 29, 33, 37). Desktop and phone; none on low.
- Examples:
  - `extra/hairline-zoom.png`: london-soho, desktop, x=-200.8, y=-384.2, h=26.3, yaw=150, pitch=-17, fov=35. One line runs from the near coping's far corner over the red building's facade to the right-hand chimney; a second from the front roof corner diagonally over the roof. Near 827/503.
  - `london-soho/desktop/14.png`: x=-200.8, y=-384.2, h=26.3, yaw=172.9, pitch=-17.2. Long line from the pink building to the chimney at the right, crossing the street gap.
  - `london/desktop/4.png`: x=-583.8, y=640.1, h=29.9, yaw=-157.7, pitch=-11.3. Dashed white lines between the teal and pink roofs and over the gap to the left. Near 2326/113.
- Guess (unverified): degenerate stone-coloured strips from the coping or slab rings. A zero-width quad or sliver triangle joins the end of one coping span to the start of a distant one (spans `unfolded` into one ring in `slabRing`/`slabPieces`, or `coping()` over a ring with clipped spans). That they share the coping colour and are absent on low (no copings) points there.

### 2. Coping and parapet pieces floating past their wall

Coping rails, parapet returns and crown blocks that continue past the building into the air, hover over a lower neighbour's roof, or bridge a gap with nothing under them. This is the user-1 / user3-1 symptom (a neighbour's cornice slab sticking out).

- Spots: 9 (1, 4, 7, 8, 10, 15, 19, 24, 39).
- Examples:
  - `london/desktop/4.png` (as above): an L-shaped white coping above the teal roof, attached to the pink building, with no wall under it.
  - `london/desktop/7.png`: x=991.3, y=-497.9, h=23.2, yaw=25.5, pitch=-16.4. A thick coping rail rises from the foreground over the lower terraced roofs into the distance. Near 1945.
  - `london/desktop/8.png`: x=-338.7, y=674.2, h=19.9, yaw=-142.9, pitch=-12.5. The tall red-brick block has a bent crown piece standing up at an angle on its roof, and a coping block juts into the air at the right. Near 2566.
  - `london-soho/desktop/15.png`: x=397.4, y=220.3, h=34.8, yaw=-4.0, pitch=-45. A zig-zag coping crosses the gap over the lower pink building. Near 943/358.
  - `london-westminster/desktop/39.png`: x=-421.2, y=303.4, h=34.1, yaw=13.2, pitch=-45. The near roof's coping wraps along the taller neighbour's facade and crosses its window bottoms. Near 195.
- Guess: parapet and coping rings are built from the footprint with `openSpans`/`slabSpans`, which are height-blind; where the neighbour is lower (or there is a gap), the span still treats the edge as covered or as open and draws a rail at this building's roof height over air.

### 3. Pale ghost blocks against the sky

Flat pale-blue rectangles above the horizon, lighter than the sky behind them, with hard stair-step edges and no base. They read as floating white boxes. Probably the user-2 white box (a pale box on a roof corner seen against sky).

- Spots: 10 (1, 2, 4, 5, 13, 16, 17, 25, 31, 34); strongest on low and phone.
- Examples:
  - `london-soho/low/16.png`: x=128.8, y=-175.5, h=68.2, yaw=-165.9, pitch=-16.4. Cut-out skyline with a large pale rectangle in the middle.
  - `london-westminster/low/34.png`: x=247.9, y=28.5, h=144.9, yaw=65.0, pitch=-14.2. Pale boxes floating above the far bank.
  - `london/desktop/2.png`: x=-126.0, y=-541.1, h=30.6, yaw=-158.7, pitch=-18.4. Several pale rectangles in the sky.
- Guess: horizon silhouettes (`skyline.ts`, `horizonSilhouettes` via `Ambience`) and far outskirt blocks fogged to the fog colour (`outdoorSky().horizon`), which is lighter than the sky panorama at that height. Not building geometry; a colour match between fog and sky sphere.

### 4. Window slivers at a lower neighbour's roof line

A row of arched windows cut by the adjoining lower roof, so only the arch tops show as slivers between the roof and the coping. The "1 px of a window" symptom from [[building-crowns]] is still there.

- Spots: 1 (39).
- Example: `london-westminster/desktop/39.png` (as above), cream building above the dark roof; zoomed, the arch tops of the second row peek out under the coping along the whole wall. Near 195.
- Guess: the crown post-pass snaps rows on exposed stretches, but this wall's lower row is covered by the neighbour's roof plus coping; the visible strip is shorter than a storey and still gets the row (blank-below-v not applied where the neighbour's roof, not its wall top, is the cut line).

### 5. Facade and envelope change with the quality profile

The same building has a different envelope or facade per profile. On desktop and phone a whole top storey shows as blank wall where low shows a window row.

- Spots: 1 sure (13), 1 possible (25). Only 8 spots were compared across profiles.
- Examples:
  - `london-soho/desktop/13.png` vs `london-soho/low/13.png`: x=244.7, y=250.2, h=22.4, yaw=9.1, pitch=-15.1. The pale grey corner building shows a blank top storey on its left face on desktop/phone and two windows on low; the pink terrace at the back has a tall blank band on desktop where low has a window row. Near 1135/690.
  - `london-covent-garden/desktop/25.png` vs `low/25.png`: x=-305.5, y=-143.0, h=38.8, yaw=-35.4, pitch=-13.6. The blue house shows about one storey more above the near roof on desktop. Near 7.
- Guess: `roofShapes`/`cornices` move the wall top and the attic (`bodyHeight`, `attic`, `PARAPET_DROP`), and the crown pass then blanks the extra band; the restructure ledger names this ("each profile is effectively a separate generator").

### 6. A building inside another's roof

A small block (blank walls, own roof) rises out of a larger roof, or a rotunda stands in the middle of a flat roof.

- Spots: 4 (10, 27, 32, 38).
- Examples:
  - `london-covent-garden/desktop/27.png`: x=-61.2, y=136.6, h=41.3, yaw=175.1, pitch=-45. A green windowless box with a brown hipped roof stands on a large flat roof. Near 173.
  - `london-westminster/desktop/32.png`: x=-188.7, y=257.5, h=30.6, yaw=55.8, pitch=-13.8. A teal rotunda sticks out of the middle of a flat roof (also in 38). Near 127/53.
- Guess: overlapping OSM footprints (building parts or a courtyard building inside an outer outline) are generated as separate buildings; nothing checks containment.

### 7. Party wall fin through a mansard

A brick party wall that runs over a mansard and sticks out past the slate face at the front.

- Spots: 1 (20).
- Example: `london-soho/desktop/20.png`: x=-354.6, y=-329.4, h=22.9, yaw=-158.2, pitch=-15.4. Brick fins between mansard sections; the right one pokes past the slope into the air above the cornice. Near 858.
- Guess: the party wall is extruded to the full footprint edge while the mansard slope is inset; the gable/party pass doesn't clip to the slope.

### 8. Wrong material on a wall face

- Spots: 1 (33).
- Example: `london-westminster/desktop/33.png`: x=-254.1, y=373.5, h=34.5, yaw=162.7, pitch=-45. The raised red-brick block's east end wall is plain dark navy (roof felt colour), not brick. Near 191/54.
- Guess: a face classified as roof (normal or face-index mix-up in `dropFaces`/`paint`) or an attic face painted with the roof colour.

### 9. Landmark roof slab over the Palace of Westminster

- Spots: 2 (35, 36).
- Examples:
  - `london-westminster/desktop/35.png`: x=-375.7, y=-344.4, h=76.4, yaw=-38.1, pitch=-14.7. One flat dark plane covers the whole palace, courtyards included; pinnacle rows stand on it.
  - `london-westminster/desktop/36.png`: x=-69.2, y=-330.3, h=34.8, yaw=-111.4, pitch=-45. A gothic wing is sunk below the plane; pinnacles at the right stand on a hairline at the roof edge.
- Guess: landmark solids/models (`landmarkSolids`, `LandmarkView`), not `cityGeometry.ts`; possibly the restyled footprint's roof plus the model.

### 10. Roof clutter overlapping

Roof boxes stacked into each other, a chimney sitting on a box, a box straddling a party parapet, skylights crossing a coping or hanging past the roof edge.

- Spots: 5 (1, 2, 3, 4, 21). Desktop only (phone and low have no roof detail).
- Examples:
  - `london/desktop/1.png`: x=96.4, y=675.6, h=27.0, yaw=-149.1, pitch=-13.7. A large box sits on top of a smaller one, a chimney stands on the smaller box, a skylight runs under the coping. Near 2187/829.
  - `london/desktop/4.png` (as above): the pale-blue skylight on the left roof overhangs the edge over the lower yellow building.
  - `london-soho/desktop/21.png`: x=-179.1, y=68.5, h=41.1, yaw=177.5, pitch=-45. A roof box straddles a party parapet. Near 394.
- Guess: `roofFurniture`, `roofPatches` and `chimney` place items independently against the ring (`roofFrame`), with no mutual overlap test and no test against party parapets or the clipped deck.

### 11. Flat strips lying on flat roofs

Long dark, brown or green 1–3 px strips across a flat roof, often in the brick or felt colour, along where two footprints meet.

- Spots: 7 (11, 25, 26, 29, 30, 32, 38).
- Examples:
  - `london-covent-garden/desktop/25.png` (as above): a brown line across the whole roof plus a short brown slash.
  - `london-westminster/desktop/32.png` (as above): a dark raised strip from the left edge to the far right.
  - `london-covent-garden/desktop/30.png`: x=-181.1, y=-328.4, h=41.2, yaw=-175.7, pitch=-45. A thin green line runs diagonally across the green roof. Near 175.
- Guess: party parapets between neighbours of equal height, clipped to (almost) zero height, so only the coping/top face is left, or two roof decks at nearly the same height z-fighting at the seam.

### 12. Untextured roof patches

Large flat roof areas in a plain colour without the felt texture.

- Spots: 2 (29, 30).
- Examples:
  - `london-covent-garden/desktop/29.png`: x=-142.1, y=-185.5, h=22.8, yaw=-150.1, pitch=-19.1. The right half of the roof is plain tan. Near 448.
  - `london-covent-garden/desktop/30.png` (as above): the lower half of the green roof is flat green.
- Guess: `roofPatches` or a raised deck slab drawn without roof UVs (facade channel set to "plain"), or the felt texture's UV scale collapses on a very large deck.

### 13. White glare blob when looking down (desktop only)

A large white bloom over the middle of the frame when the camera looks down at about 45°.

- Spots: 2 (6, 30), both desktop. Gone on phone and low at the same spot (`extra/glare-phone.png`, `extra/glare-low.png`).
- Examples:
  - `london/desktop/6.png`: x=675.7, y=-258.6, h=97, yaw=14.6, pitch=-45. Near 6.
  - `london-covent-garden/desktop/30.png` (as above), top of the frame.
- Guess: the `full` post chain (bloom or sun glare), not geometry. Low priority unless the chase camera can reach that pitch.

### 14. Bare ground outside the map edge

- Spots: 1 (17).
- Example: `london-soho/desktop/17.png`: x=376.4, y=-95.2, h=65.9, yaw=26.3, pitch=-12.1. Towers and blocks on empty sand-coloured ground past the playable edge.
- Guess: outskirt blocks (`outskirtBlocks`) on terrain with no roads or ground detail. Not a rooftop defect; noted for completeness.

## Not seen

- Gable walls open or closed wrongly: the gables in 7, 20, 23 and 24 looked right from these angles.
- Inverted faces, holes, z-fighting on walls, stretched facade textures: none found.
- Chimneys floating or buried: none found; chimneys on hip slopes (18) sit on the slope.

## Per-profile notes

- Phone and low draw no chimneys, roof boxes or skylights, so classes 10 and parts of 2 are desktop only.
- Low draws no copings or parapets, so classes 1, 2 and 11 don't appear on low; class 3 is strongest on low (fog at 550 m).
- Tall offices lose their parapet and crown on phone and low (5, 16): flat slab with a thin edge.

## Open questions

- Class 1 needs a geometry dump to confirm which function emits the strips; a checker rule could flag any building triangle whose longest edge exceeds the footprint's diagonal, or whose area/edge² is near zero.
- Class 3 / user-2 white box: confirm by matching fog colour to the sky sphere at the horizon, or by shooting the user's spot when it is known.
