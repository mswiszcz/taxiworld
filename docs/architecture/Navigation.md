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

The cab is guided along real roads: a route is planned on the road graph, the guide arrow looks ahead along it, and the route is drawn on the road and on the minimap.

## Road graph (`shared/src/roadGraph.ts`)

`RoadGraph` is pure and deterministic, shared by server bots ([[Server]]) and the client.

- Nodes are road points of major, minor and service roads, snapped to 0.5 m so junctions join. An edge links consecutive points unless a 1.5 m probe every 2 m hits a wall or water (`CollisionWorld.isBlocked || isInWater`). Bridges are ordinary edges, so routes cross the river where a bridge is.
- Only the largest connected component is kept.
- **Blockades are dead ends**: a blockade is a wall, so the edge crossing it fails the probe. Mapgen inserts a road vertex 6 m before every blockade, so the dead end sits right in front of the barrier, and the stub behind it falls out with the smaller components. Bots route only to customers and landmarks, which are never within 15 m of a blockade, so they turn round before it and the route ribbon never leads into one.
- Server traffic (`RoadNetwork`) cuts each lane at segments crossing a blockade span and drops cut pieces shorter than 25 m (the stubs behind the barrier); traffic U-turns at the cut, 6 m before the barrier.
- `route(from, to)`: bots. Nearest node to nearest node, A* with a binary heap, cached per node pair.
- `snap(x, y)`: the nearest point on any edge (edges are bucketed in a 50 m grid).
- `path(from, to)`: the client. Snaps both ends to their edges and runs `search` from both ends of the start edge to both ends of the goal edge, each seeded with its distance along the edge. The result starts and ends on the road; when both ends share an edge it is a straight run.

## Planning (`client/src/game/navigation.ts`)

`Navigator` runs every frame and is given the graph once it is built.

| Rule                  | Value                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------- |
| Graph build           | once, right after the first rendered frame (≈ 115 ms on London, 2367 nodes)                 |
| Target while empty    | of the 3 nearest waiting customers in a straight line, the one with the shortest road route |
| Target while carrying | the fare's destination landmark                                                             |
| Replan at once        | target gone (picked up by someone else), fare starts or ends                                |
| Replan off route      | cab more than 25 m from the route, at most every 0.5 s                                      |
| Refresh               | every 1.5 s                                                                                 |
| Cost of a replan      | ≈ 0.1–0.2 ms per candidate path                                                             |

The route is `[snapped start, …graph nodes, snapped goal, target]`. Before the graph exists, or when no path is found, guidance falls back to the straight line to the nearest target.

## Guide arrow

- Aim: the point 32 m further along the route than the cab's projection on it; within 40 m of the target, the target itself.
- Yaw: `atan2(dy, dx)` in world space (0 = east, counter-clockwise), mapped to three.js as `(cos, -sin)` on `x/z`; the shown yaw eases toward it at rate 9/s (`approachAngle`) so replans never snap it.
- Hidden while fogged; yellow hunting, green carrying.

## Route ribbon (`client/src/render/routeRibbon.ts`)

- One mesh rebuilt only when the route changes. The route is subdivided every 2 m (desktop), 3 m (phone) or 4 m (low), 3.2 m wide, 0.22 m above `CollisionWorld.groundHeight`. Each vertex asks for the ground below the previous height + 1.5 m, so a route under a bridge stays on the lower road.
- Shader: chevrons every 4.5 m pointing toward the target and flowing toward it at 1.4 periods/s, a soft glow across the width, alpha fading from 110 to 150 m ahead of and behind the cab (`cab` uniform = distance along the route). With `prefers-reduced-motion` the chevrons are static.
- Transparent, no depth writes, drawn after the road layers (see [[Client#Render pipeline]]).

## Minimap

The minimap draws the remaining route (from the cab's projection to the target) with the same colours, stopping at the rim; while carrying, the checkered flag sits at the destination or where the route leaves the disc.
