import type { CityOverlay, DebugMarker, LandmarkEstate } from "../overlay.ts";

export const LONDON_KEEP_WAYS: readonly number[] = [
  4244999, // Downing Street
  31117149, // Richmond Terrace
  184276460, // Belvedere Road (County Hall canyon, south link)
  507442567, // Belvedere Road (County Hall canyon, north bend)
  507442568, // Belvedere Road (County Hall canyon)
];

export const LONDON_PROTECTED_DEAD_ENDS: readonly string[] = ["Downing Street", "Richmond Terrace"];

export const LONDON_DEBUG_MARKERS: readonly DebugMarker[] = [
  { label: "Cam1", point: [503.2, 536.4] },
  { label: "Cam2", point: [463.2, 620.3] },
  { label: "Cam3", point: [321.5, 496.6] },
  { label: "Cam4", point: [204.8, 72.8] },
  { label: "Cam5", point: [-127.0, -298.1] },
  { label: "Cam6", point: [110.5, -324.5] },
  { label: "Cam7", point: [582.5, -354.5] },
  { label: "Abbey", point: [-116.8, -709.4] },
];

export const LONDON_ESTATES: readonly LandmarkEstate[] = [
  {
    landmark: "westminster-abbey",
    minHeight: 6,
    polygon: [
      { lat: 51.49985, lon: -0.1288 },
      { lat: 51.49985, lon: -0.1266 },
      { lat: 51.49875, lon: -0.1266 },
      { lat: 51.49875, lon: -0.1288 },
    ],
  },
  {
    landmark: "palace-of-westminster",
    minHeight: 6,
    polygon: [
      { lat: 51.50094, lon: -0.12604 },
      { lat: 51.50094, lon: -0.1234 },
      { lat: 51.49782, lon: -0.12354 },
      { lat: 51.49782, lon: -0.12604 },
    ],
  },
  {
    landmark: "national-gallery",
    minHeight: 6,
    polygon: [
      { lat: 51.5094, lon: -0.1296 },
      { lat: 51.5094, lon: -0.1274 },
      { lat: 51.5084, lon: -0.1274 },
      { lat: 51.5084, lon: -0.1296 },
    ],
  },
  {
    landmark: "st-martin-in-the-fields",
    minHeight: 6,
    polygon: [
      { lat: 51.50915, lon: -0.12715 },
      { lat: 51.50915, lon: -0.1261 },
      { lat: 51.50855, lon: -0.1261 },
      { lat: 51.50855, lon: -0.12715 },
    ],
  },
];

export const LONDON_OVERLAY: CityOverlay = {
  keepWays: LONDON_KEEP_WAYS,
  protectedDeadEnds: LONDON_PROTECTED_DEAD_ENDS,
  landmarkEstates: LONDON_ESTATES,
  debugMarkers: LONDON_DEBUG_MARKERS,
  bridges: [
    { osmWay: 23713786, width: 3 },
    {
      name: "Jubilee Leap South",
      line: [
        [465.8, -229.5],
        [353.9, -200.9],
      ],
      width: 5,
      cantilever: "end",
      cantileverHeight: 25,
    },
    {
      name: "Jubilee Leap North",
      line: [
        [209.1, -163.8],
        [315.2, -190.9],
      ],
      width: 5,
      cantilever: "end",
      cantileverHeight: 25,
    },
    {
      name: "Temple Leap North",
      line: [
        [885, 529],
        [917.2, 411.3],
      ],
      width: 5,
      cantilever: "end",
      cantileverHeight: 24,
    },
    {
      name: "Temple Leap South",
      line: [
        [961.6, 249.3],
        [927.8, 372.8],
      ],
      width: 5,
      cantilever: "end",
      cantileverHeight: 24,
    },
    {
      name: "Duck Island Pier",
      line: [
        [-431.5, -408.7],
        [-450.7, -362.5],
      ],
      width: 5,
      cantilever: "end",
    },
  ],
  roads: [
    {
      name: "Jubilee South Approach",
      kind: "pedestrian",
      width: 8,
      line: [
        [605.3, -265.2],
        [465.8, -229.5],
      ],
    },
    {
      name: "Jubilee North Approach",
      kind: "pedestrian",
      width: 8,
      line: [
        [190.4, -159],
        [209.1, -163.8],
      ],
    },
    {
      name: "Temple North Approach",
      kind: "pedestrian",
      width: 8,
      line: [
        [880.6, 545.4],
        [885, 529],
      ],
    },
    {
      name: "Temple South Approach",
      kind: "pedestrian",
      width: 8,
      line: [
        [1001.7, 102.7],
        [961.6, 249.3],
      ],
    },
    {
      name: "Duck Island Approach",
      kind: "pedestrian",
      width: 5,
      line: [
        [-427.0, -419.5],
        [-431.5, -408.7],
      ],
    },
  ],
  passages: [
    { osmWay: 195406730, width: 6 },
    { osmWay: 372845797, width: 6 },
    { osmWay: 372846668, width: 6 },
    { osmWay: 652441797, width: 6 },
  ],
  props: [
    {
      kind: "ramp",
      style: "plaza",
      position: [359.3, -202.2],
      heading: 2.891,
      length: 10,
      width: 6.8,
      height: 5,
    },
    {
      kind: "ramp",
      style: "plaza",
      position: [309.8, -189.6],
      heading: -0.251,
      length: 10,
      width: 6.8,
      height: 5,
    },
    {
      kind: "ramp",
      style: "plaza",
      position: [915.8, 416.6],
      heading: -1.304,
      length: 10,
      width: 6.8,
      height: 5,
    },
    {
      kind: "ramp",
      style: "plaza",
      position: [929.2, 367.5],
      heading: 1.838,
      length: 10,
      width: 6.8,
      height: 5,
    },
    {
      kind: "ramp",
      style: "park",
      position: [-789.7, -436.5],
      heading: -1.173,
      length: 10,
      width: 6.8,
      height: 4.8,
    },
    {
      kind: "ramp",
      style: "plaza",
      position: [-448.6, -367.6],
      heading: 1.965,
      length: 10,
      width: 6.8,
      height: 5,
    },
    {
      kind: "ramp",
      style: "bump",
      position: [222.1, 243.1],
      heading: -0.45,
      length: 7,
      width: 4,
      height: 1.35,
    },
    { kind: "barrier", position: [-398.8, 614.4], heading: 0.54 },
    { kind: "barrier", position: [-398, 613], heading: 0.54 },
    { kind: "barrier", position: [-397.2, 611.6], heading: 0.54 },
    { kind: "barrier", position: [-372.1, 632.1], heading: 0.54 },
    { kind: "barrier", position: [-373, 633.5], heading: 0.54 },
    { kind: "barrier", position: [-373.8, 634.9], heading: 0.54 },
    { kind: "barrier", position: [-343.7, 646.9], heading: 0.52 },
    { kind: "barrier", position: [-342.9, 645.5], heading: 0.52 },
    { kind: "barrier", position: [-342.1, 644.1], heading: 0.52 },
    { kind: "barrier", position: [-317.1, 664.7], heading: 0.52 },
    { kind: "barrier", position: [-317.9, 666.1], heading: 0.52 },
    { kind: "barrier", position: [-318.7, 667.5], heading: 0.52 },
  ],
  excludeRamps: [
    { position: [-777.2, -351.1], radius: 8 },
    { position: [-737.2, -321.1], radius: 8 },
  ],
  excludeAdSlots: [
    { position: [2, -598], radius: 17 },
    { position: [-10.5, -599.6], radius: 12 },
    { position: [24, -594.5], radius: 11 },
  ],
  shortcuts: [
    {
      id: "jubilee-leap",
      name: "Jubilee Leap",
      path: [
        [585, -260],
        [372, -205.5],
        [297, -186.3],
        [193, -159.7],
      ],
      gateWidth: 7,
      checkpoints: [1, 2],
      jump: true,
    },
    {
      id: "temple-leap",
      name: "Temple Leap",
      path: [
        [882.4, 538.6],
        [912.3, 429.2],
        [932.7, 354.9],
        [995, 127],
      ],
      gateWidth: 7,
      checkpoints: [1, 2],
      jump: true,
    },
    {
      id: "mall-leap",
      name: "Mall Leap",
      path: [
        [-808.2, -392.3],
        [-792, -431],
        [-759.1, -509.4],
      ],
      gateWidth: 8,
      checkpoints: [1],
      oneWay: true,
      jump: true,
    },
    {
      id: "birdcage-cut",
      name: "Birdcage Cut",
      path: [
        [-648, -234],
        [-652.6, -364.6],
        [-644.6, -388.3],
        [-637.3, -409.9],
        [-630, -431.5],
        [-622, -455.2],
        [-613, -567],
      ],
      gateWidth: 8,
      checkpoints: [3],
    },
    {
      id: "duck-island-leap",
      name: "Duck Island Leap",
      path: [
        [-421.5, -432.7],
        [-445.3, -375.5],
        [-479.1, -294.2],
      ],
      gateWidth: 7,
      checkpoints: [1],
      oneWay: true,
      jump: true,
    },
    {
      id: "horse-guards-arch",
      name: "Horse Guards Arch",
      path: [
        [-42, -127.5],
        [-73.3, -133.6],
        [-84.8, -135.9],
        [-96.3, -138.2],
        [-220.5, -145],
      ],
      gateWidth: 6,
      checkpoints: [2],
    },
    {
      id: "somerset-court",
      name: "Somerset Court",
      path: [
        [573.8, 643.4],
        [579.9, 628.8],
        [583.6, 619.6],
        [587.5, 610.5],
        [583, 599.5],
        [534.7, 577.1],
        [516.9, 568.5],
        [497.6, 559.2],
      ],
      gateWidth: 6,
      checkpoints: [1, 6],
    },
    {
      id: "beadle-run",
      name: "Beadle Run",
      path: [
        [-933.1, 255.4],
        [-982.9, 334.2],
        [-1031.7, 411.6],
      ],
      gateWidth: 6,
      checkpoints: [1],
    },
    {
      id: "embankment-steps",
      name: "Embankment Steps",
      path: [
        [152.4, 291.8],
        [206.5, 241.8],
        [211.4, 244.6],
        [214, 247],
        [222.1, 243.1],
        [262, 224.6],
        [288, 204.5],
        [306.5, 195.3],
      ],
      gateWidth: 8,
      checkpoints: [4],
    },
    {
      id: "chinatown-gate",
      name: "Chinatown Gate",
      path: [
        [-419.5, 604.2],
        [-406, 614.7],
        [-395.7, 620.8],
        [-375.3, 625.8],
        [-365, 631.8],
        [-350.8, 647.2],
        [-340.5, 653.4],
        [-320.1, 658.6],
        [-310, 664.4],
        [-285.8, 685.9],
      ],
      gateWidth: 8,
      checkpoints: [5],
      noSmash: true,
    },
  ],
};
