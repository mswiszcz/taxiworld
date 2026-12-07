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

While carrying a fare, the cab is guided along real roads to the drop-off point: a route is planned on the road graph and drawn on the road and on the minimap. The guide arrow, off by default, looks ahead along it. While empty there is no target, no route and no arrow: the player finds fares by spotting interested people along the roads (see [[Game Rules#Interested people around empty cabs]]).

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

## Guide arrow

- Shown only when the player turns it on: off by default, toggled with `G` or in Settings (`GuideArrow.shown`). The route ribbon and minimap route do not depend on it.
- Aim: the point 32 m further along the route than the cab's projection on it; within 40 m of the target, the target itself.
- Yaw: `atan2(dy, dx)` in world space (0 = east, counter-clockwise), mapped to three.js as `(cos, -sin)` on `x/z`; the shown yaw eases toward it at rate 9/s (`approachAngle`) so replans never snap it.
- Hidden while fogged, with GPS off ([[#GPS]]) and while the cab is empty; green while carrying.

## Route ribbon (`client/src/render/routeRibbon.ts`)

- One mesh rebuilt only when the route changes. The route is subdivided every 2 m (desktop), 3 m (phone) or 4 m (low), 3.2 m wide, 0.22 m above `CollisionWorld.groundHeight`. Each vertex asks for the ground below the previous height + 1.5 m, so a route under a bridge stays on the lower road.
- Shader: chevrons every 4.5 m pointing toward the target and flowing toward it at 1.4 periods/s, solid arrowheads with a dark `#1B1B1F` outline of about 12 % and a brighter core, a faint glow across the width (alpha 0.1, so the asphalt shows through and the colour never mixes to brown), alpha fading from 110 to 150 m ahead of and behind the cab (`cab` uniform = distance along the route). With `prefers-reduced-motion` the chevrons are static.
- Transparent, no depth writes, drawn after the road layers (see [[Client#Render pipeline]]).

## Turn signs (`client/src/render/turnSigns.ts`)

- `routeTurns` (`game/navigation.ts`) finds the turns of a route: a bend sharper than 35° (`TURN_MIN_ANGLE`). Bends in one direction within 8 m of each other (`TURN_BLEND`) and within a 22 m span from the first (`TURN_SPAN`) add up to one turn, so a rounded corner drawn as many small vertices is one turn and a long gentle arc is none. An opposite bend under 5° (`TURN_JITTER`) inside a corner is subtracted, not a split. Two turns closer than 8 m keep only the sharper.
- `turnSignSpots` puts each sign on the outside of its turn: 6 m, then 9 m, then 12 m from the road vertex along the outer bisector, at the first spot `CollisionWorld.isBlocked` reports clear (2 m radius). A turn with no clear spot gets no sign, on purpose. The sign faces the approaching cab.
- `TurnSigns` is one `InstancedMesh` pooled at 3 (`SIGN_COUNT`), one draw call, 48 triangles each: a 3.2 × 1.6 × 0.3 m chamfered, bevelled slab, flat shaded. The front face carries the canvas texture (yellow board, black border, three black `>` chevrons) as an emissive map, so it reads without bloom; the back and edges sample the black border texel and are lit dark grey. A left turn rolls the instance 180° about its normal: the board is point symmetric, `>` becomes `<`, and no mirroring or negative scale is involved. It floats 3.5 m above the ground and bobs 0.12 m, still under reduced motion. No shadows.
- Ground height: `routeLevels` walks the route the way `RouteRibbon` does (2 m drape steps, each height sampled from the previous one plus 1.5 m), so a route on the road under a bridge puts its signs over that road and a route on a deck puts them over the deck.
- `signsAhead` shows the next three turns between 8 m (`SIGN_MIN_RANGE`, which also drops the kink where a route leaves the cab) and 40 m (`SIGN_RANGE`) ahead of the cab along the route. `Match.showRoute` rebuilds the signs with the ribbon when the route revision changes.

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

`M` cycles four sizes: small → medium → full → see-through → small (`nextMinimapMode` in `client/src/game/minimapMode.ts`). The size is not saved, and `M` does nothing in touch mode, even with a keyboard attached (`runCommand` checks `isTouchMode()`).

- **Small**: a sat-nav disc of 600 m that follows the cab. It is heading-up, so the driving direction is up, and tilted 50° away from the driver (`DISC_TILT` in `client/src/game/minimapMode.ts`, eye distance `DISC_DEPTH` = 2 view radii). The cab sits in the centre, and ground further ahead is drawn smaller (`stretchAt`): the far edge of the disc is about 4× smaller than the near edge, and a dark haze covers the top 42 % of the disc. Landmark glyphs, customers and cabs shrink and grow with the ground under them, between 0.5× and 1.2× (`depthScale`). The N badge rides the rim at north's bearing (`northAngle`, `--minimap-north` set on the minimap's parent, `.hud-minimap-compass` in `client/src/styles.css`).
- **Medium**: the same sat-nav disc at 1000 m, sized `clamp(240px, 26vw, 340px)` (`.hud[data-map="medium"]`).
- **Full**: the whole city, north up, in a rectangle inset 20 px from each screen edge. The N badge sits on the top edge.
- **See-through**: the full map with no fill behind it, its roads and areas at 70 % opacity, so the game shows through. The map is a box half the screen's width and height, centred (`.hud[data-map="overlay"] .hud-minimap`, `inset: 25%`), with no border or shadow. The N badge is hidden (`.hud[data-map="overlay"] .hud-minimap-compass`).

The minimap draws the remaining route (from the cab's projection to the target) with the same colours, stopping at the rim; while carrying, the checkered flag sits at the destination or where the route leaves the disc. On a disc the flag is pulled towards the centre until its whole glyph is at least 4 px inside the rim (`pinFlag` in `client/src/game/minimapRoute.ts`). On the sat-nav discs, a route point nearer than the disc's near edge (`nearestForward`) is slid onto that edge (`inFront` in `client/src/game/minimapRoute.ts`), so a waypoint behind the cab never draws over it.

Landmarks come from the [[Game Rules#Passport]] state (`landmarkMarks` in `client/src/game/landmarkMarks.ts`): ○ not stamped, ● stamped, ★ gold. Small and medium show the glyphs inside the disc; full and see-through also show the landmark names. The crown is not drawn on the minimap. It shows on the name tags and the live board.

The day's shut streets (red, end marks) and roadworks (dashed amber) are painted into the city layer of every size, under the markers ([[Client#Daily events]]).
