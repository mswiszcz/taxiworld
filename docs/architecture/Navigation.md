---
tags:
  - architecture
  - client
  - shared
aliases:
  - Route navigation
  - Guide arrow
---

# Navigation

While carrying a fare, the cab is guided along real roads to the drop-off point: a route is planned on the road graph and drawn on the road and on the minimap. The guide arrow, off by default, points straight at the drop-off point instead of along the route. While empty there is no target, no route and no arrow: the player finds fares by spotting interested people along the roads (see [[Game Rules#Interested people around empty cabs]]).

## Road graph (`shared/src/roadGraph.ts`)

`RoadGraph` is pure and deterministic, shared by server bots ([[Server]]) and the client.

- Nodes are road points of major, minor and service roads, snapped to 0.5 m so junctions join. An edge links consecutive points unless a 1.5 m probe every 2 m hits a wall or water (`CollisionWorld.isBlocked || isInWater`). Bridges are ordinary edges, so routes cross the river where a bridge is.
- Only the largest connected component is kept.
- **Blockades are dead ends**: a blockade is a wall, so the edge crossing it fails the probe. Mapgen inserts a road vertex 6 m before every blockade, so the dead end sits right in front of the barrier, and the stub behind it falls out with the smaller components. Customers and drop-off points are never within 15 m of a blockade, so bots and the route ribbon heading for them turn round before it.
- Server traffic (`RoadNetwork`) cuts each lane at segments crossing a blockade span and drops cut pieces shorter than 25 m (the stubs behind the barrier); traffic U-turns at the cut, 6 m before the barrier.
- `snap(x, y)`: the nearest point on any edge (edges are bucketed in a 50 m grid).
- `path(from, to)`: the client and server bots ([[Game Rules#Bots]]). Snaps both ends to their edges and runs `search` from both ends of the start edge to both ends of the goal edge, each seeded with its distance along the edge. The result starts and ends on the road; when both ends share an edge it is a straight run.

## Planning (`client/src/game/navigation.ts`)

`Navigator` runs every frame and is given the graph once it is built.

| Rule                  | Value                                                                                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Graph build           | once, right after the first rendered frame (≈ 115 ms on London, 2367 nodes); drop-off points are computed from it right after (≈ 35 ms) |
| Target while empty    | none (`navigationTarget` returns nothing, the route is dropped)                                                                         |
| Target while carrying | the fare's drop-off point (`dropoffPoints(city)[destination]`), not the landmark itself                                                 |
| Replan at once        | fare starts, ends or changes destination                                                                                                |
| Replan off route      | cab more than 25 m from the route, at most every 0.5 s                                                                                  |
| Refresh               | every 1.5 s                                                                                                                             |
| Cost of a replan      | ≈ 0.1–0.2 ms (one path)                                                                                                                 |

The route is `[snapped start, …graph nodes, snapped goal, target]`. Before the graph exists, or when no path is found, guidance falls back to the straight line to the drop-off point.

`metresLeft` (`navigation.ts`) gives the distance in the drop-off label while carrying (`dropoffLabel` in `client/src/game/objective.ts`): the rest of the planned route, or the straight line to the target when there is no route. It is hidden while the player is fogged (`!fogged` in `client/src/play/match.ts`).

## GPS

GPS is a route on or off switch with two levels. `gpsOn(personal, party)` (`client/src/game/navigation.ts`) is on only when both are on.

- **Party**: `PartySettings.gps` (`shared/src/party.ts`), default on. The host sets it with a checkbox in the party room, and it can be changed only in the room phase ([[Protocol]]).
- **Personal**: a GPS row in the pause menu's Settings tab, saved as `taxiworld.gps` (`loadGps` / `saveGps` in `client/src/app/storage.ts`), default on. When the host has GPS off, that row is disabled with "Off for this party".

With GPS off, `Match` passes `routed: false` to `Navigator.update`, so no road route is planned. The route ribbon and the guide arrow get no aim and hide. The minimap draws no route line, only the flag at the destination (pinned to the rim on a disc). The beacon, the minimap flag and the straight-line distance stay.

The guide arrow row and the `G` key are held while GPS is off. `arrowHold` (`client/src/game/menuContext.ts`) gives the note: "Off for this party" when the party has GPS off, otherwise "Needs GPS" when the player's own GPS is off. The party note wins when both apply. `G` with GPS off flashes "GPS is off" and does not change the saved arrow choice.

## Guide arrow (`client/src/render/markers.ts`)

- Shown only when the player turns it on: off by default, toggled with `G` or in Settings (`GuideArrow.shown`), and forced visible during London Fog (`forceShow`) or Rookie Intro. The route ribbon and minimap route do not depend on it.
- Ground-orbiting 3D arrow: renders as the classic beveled, dark-rimmed green (`#3BE37A` / `#1B1B1F`) 3D arrow hovering just above the asphalt (`0.34 m` above drawn ground, pitching smoothly to hug slopes and ramps via `groundAt`, drawn at `GROUND_LAYERS.route + 1`) and orbiting around the cab's footprint at `3.55 m`—with a translucent `GreaterDepth` X-ray silhouette (`GROUND_LAYERS.route + 2`) so straight-ahead targets remain readable through the cab body. During the Double-Decker Juggernaut morph (`busLift`), its orbital radius expands (`+2.4 m`) so it clears the bus bumpers without rising into the sky.
- Mounted/hood camera (`mountHeading`): switches to a compact tilted orbital plane (`0.42×` scale, tilted `0.42 rad`) `6.5 m` ahead and `0.9 m` below the camera eye so all 360° bearings remain legible.
- Aim: the drop-off point itself. The arrow shows the straight-line bearing from the cab to it, even when the planned route bends away (round a block, over a bridge, against a one-way system); the ribbon and the minimap show the road route.
- Yaw: `atan2(dy, dx)` in world space (0 = east, counter-clockwise), mapped to three.js as `(cos, -sin)` on `x/z`; the shown yaw eases toward it at rate 9/s (`approachAngle`) so the turn reads smoothly at speed.
- Colorblind mode & visibility: toggling **Colorblind mode** in Settings (`taxiworld.colorblind`, `html.colorblind`) switches the guide arrow and drop-off `DestinationBeacon` from green (`#3BE37A`) to cab yellow (`#FFC21A`), switches `PickupRing` from lime to cyan (`PICKUP_CYAN`), updates the minimap carrying route (`#FFC21A`), customer markers (colorblind-safe palette + shape-coded circle/triangle/diamond/square markers), shut streets (`#FF4DB8` with white hazard dashes), roadworks (`#38BDF8`), revenge rival ring, map legend, and the fare timer bar (sky-blue → gold → magenta with 20%/50% threshold ticks). Surge beacons remain gold. The arrow pulses gently in scale (`1 ± 3.5 %`; static when `prefers-reduced-motion` is active), fades smoothly when the camera zooms within `2–4 m`, and stays hidden when GPS is off ([[#GPS]]) or while the cab is empty.

## Route ribbon (`client/src/render/routeRibbon.ts`)

- One mesh rebuilt only when the route changes. The route is subdivided every 2 m (desktop), 3 m (phone) or 4 m (low), 3.2 m wide, 0.22 m above `CollisionWorld.groundHeight`. Each vertex asks for the ground below the previous height + 1.5 m, so a route under a bridge stays on the lower road.
- Shader: chevrons every 4.5 m pointing toward the target and flowing toward it at 1.4 periods/s, solid arrowheads with a dark `#1B1B1F` outline of about 12 % and a brighter core, a faint glow across the width (alpha 0.1, so the asphalt shows through and the colour never mixes to brown), alpha fading from 110 to 150 m ahead of and behind the cab (`cab` uniform = distance along the route). With `prefers-reduced-motion` the chevrons are static.
- Transparent, no depth writes, drawn after the road layers (see [[Client#Render pipeline]]).

## Daily events

The route is planned on the day's road graph. The client builds it from the city after `applyCityEvents` (`client/src/play/match.ts`); the server builds the same graph in `createCityRuntime` (`server/src/game/simulation.ts`). Event rules: [[City Pipeline#Daily events]].

- A shut event's two ends are blockades, so the edges that cross them fail the probe. The closed stretch has no junction, so it is cut off from the rest of the graph and dropped with the smaller components.
- Roadworks ends are not props, and smashables are not walls: routes go through roadworks. The cones and barriers break on contact.
- Drop-off points are computed again on the day's city (`dropoffPoints`). The picker keeps them 20 m from shut paths and rejects any day where one loses its route.

## Shortcuts

A shortcut path is never an edge of the road graph, so guidance, bot routes and traffic do not use shortcuts.

- `RoadGraph` takes only `major`, `minor` and `service` roads, and the traffic network skips `pedestrian` roads (`server/src/game/roadNetwork.ts`). The two London footbridges are pedestrian roads, so they are outside both.
- Fare time limits come from the graph route ([[Game Rules#Fare timer]]), so a shortcut changes no fare's time limit.
- A shortcut has its own limit, `maxSeconds`. The London tests check that each path is shorter than the road route between its ends ([[Game Rules#Shortcuts]]).
- The minimap draws each path as a dashed gold line. It is a marker, not a route.

## Minimap

`N` cycles the three minimap styles: mini → standard (default) → see-through → mini (`nextMinimapMode` in `client/src/game/minimapMode.ts`), persisted across playthroughs as `taxiworld.minimap` (`loadMinimapMode` / `saveMinimapMode`). `M` toggles the full-screen city map on and off, restoring the saved minimap style when closed. Both keys do nothing in touch mode, even with a keyboard attached (`runCommand` checks `isTouchMode()`), and touch mode always uses `mini`.

- **Mini**: a sat-nav disc of 600 m that follows the cab. It is heading-up, so the driving direction is up, and tilted 50° away from the driver (`DISC_TILT` in `client/src/game/minimapMode.ts`, eye distance `DISC_DEPTH` = 2 view radii). The cab sits in the centre, and ground further ahead is drawn smaller (`stretchAt`): the far edge of the disc is about 4× smaller than the near edge, and a dark haze covers the top 42 % of the disc. Customers, cabs, Chaos Orbs and timed surge zones shrink and grow with the ground under them, between 0.5× and 1.2× (`depthScale`). The N badge rides the rim at north's bearing (`northAngle`, `--minimap-north` set on the minimap's parent, `.hud-minimap-compass` in `client/src/styles.css`).
- **Standard** (default): the same sat-nav disc at 1000 m, sized `clamp(240px, 26vw, 340px)` (`.hud[data-map="standard"]`).
- **Full**: the whole city, north up, in a rectangle inset 20 px from each screen edge, toggled with `M`. The N badge sits on the top edge, and a legend (`createMapLegend` in `client/src/ui/mapLegend.ts`) appears in the bottom-left corner.
- **See-through**: the same sat-nav disc at 1200 m, centred on the screen and `min(60vh, 50vw)` across (`.hud[data-map="overlay"] .hud-minimap`), with no fill, border or shadow. Only roads, events and shortcuts are drawn, at 70 % opacity (`seeThroughLayer`), so the game shows through. The far edge fades out instead of the dark haze (`destination-out` in `drawHaze`). The N badge rides the rim as on the mini disc.

Ground outside the city bounds is hatched with diagonal stripes, so the edge of the map reads as "no map here" and not as a blank bug. The ground pass paints off-map ground flat (`OFF_MAP`). The stripes are then painted in screen space over everything outside the city outline (`hatchOffMap` in `client/src/ui/minimap.ts`, even-odd fill). The outline is the bounds rectangle projected through the frame and cut at the disc's near edge (`boundsOnFrame` in `client/src/game/minimapMode.ts`). Screen space keeps the stripes clean diagonals: a world-space pattern breaks into steps through the 2 px rows of the tilted ground pass. On mini and standard they are lighter stripes on the dark fill, on see-through translucent dark stripes with no fill, and on full they fill the padding around the city rectangle.

The minimap draws the remaining route (from the cab's projection to the target) with the same colours, stopping at the rim; while carrying, the checkered flag sits at the destination or where the route leaves the disc. On a disc the flag is pulled towards the centre until its whole glyph is at least 4 px inside the rim (`pinFlag` in `client/src/game/minimapRoute.ts`). On the sat-nav discs, a route point nearer than the disc's near edge (`nearestForward`) is slid onto that edge (`inFront` in `client/src/game/minimapRoute.ts`), so a waypoint behind the cab never draws over it.

Standard places (landmarks) come from the [[Game Rules#Passport]] state (`landmarkMarks` in `client/src/game/landmarkMarks.ts`): ○ not stamped, ● stamped, ★ gold. Mini and standard hide standard places so Chaos Orbs, customers, destination and timed events stand out; see-through shows landmark glyphs inside the disc; full shows the glyphs and landmark names. The crown is not drawn on the minimap. It shows on the name tags and the live board.

The day's shut streets (red, end marks) and roadworks (dashed amber) are painted into the city layer of every size, under the markers ([[Client#Daily events]]).
