/* World dimensions and level configuration live here so new stages stay data-driven. */
(() => {
  const ground = (x, width) => ({ x, y: 468, width, height: 72, kind: "ground" });
  const ledge = (x, y, width) => ({ x, y, width, height: 18, kind: "ledge" });
  const valve = (x, y, name) => ({ x, y, name });
  const scoring = (twoStars, threeStars) => ({
    completion: 1000,
    exactMatch: 100,
    moveBonus: 500,
    timeBonus: 500,
    starThresholds: [0, twoStars, threeStars]
  });

  window.AQUEDUCT_LEVELS = [
    {
      name: "THE QUIET DELTA",
      subtitle: "A calm first braid",
      spawn: { x: 54, y: 426 },
      platforms: [
        ground(0, 390), ground(456, 504),
        ledge(282, 388, 112), ledge(430, 388, 112)
      ],
      water: [{ x: 390, width: 66 }],
      valves: [valve(265, 426, "The East Wheel")],
      gateX: 858,
      exitX: 916,
      exitLabel: "THE OUTLET",
      detail: "Select a bead, follow an open canal, and balance three columns.",
      puzzle: {
        columnNames: ["SOURCE", "BRAID", "OUTLET"],
        trackNames: ["LOWER", "MIDDLE", "UPPER"],
        targets: [4, 4, 3],
        moveLimit: 8,
        timeLimit: 180,
        scoring: scoring(1500, 2200),
        junctions: [1],
        obstacles: [
          { id: "first-closed-gate", type: "floodgate", row: 1, column: 0, connection: "east" }
        ],
        beads: [
          { id: "l1-a", value: 1, row: 0, column: 0 },
          { id: "l1-b", value: 3, row: 0, column: 2 },
          { id: "l1-c", value: 2, row: 1, column: 1 },
          { id: "l1-d", value: 4, row: 2, column: 0 },
          { id: "l1-e", value: 1, row: 2, column: 2 }
        ]
      },
      scene: {
        braidCount: 1,
        aqueducts: [
          { x: 16, y: 322, width: 430, arches: 4 },
          { x: 500, y: 336, width: 420, arches: 4 }
        ],
        abacuses: [{ x: 54, y: 185, seed: 3 }],
        ledgers: [{ x: 744, y: 229, title: "QUIET DELTA", mark: "01 / BEGIN" }],
        floodgates: []
      }
    },
    {
      name: "THE SPLIT CHANNELS",
      subtitle: "Two braids, one ledger",
      spawn: { x: 46, y: 426 },
      platforms: [
        ground(0, 240), ground(310, 648),
        ledge(180, 388, 126), ledge(402, 354, 150), ledge(642, 388, 132)
      ],
      water: [{ x: 240, width: 70 }],
      valves: [valve(142, 426, "The Reed Wheel"), valve(477, 312, "The High Wheel")],
      gateX: 858,
      exitX: 916,
      exitLabel: "THE OUTLET",
      detail: "Balance the west and east channel targets.",
      puzzle: {
        columnNames: ["WEST", "REED", "TWIN", "EAST"],
        trackNames: ["LOWER", "INNER", "MIDDLE", "UPPER"],
        targets: [2, 4, 5, 2],
        targetGroups: [
          { name: "WEST", columns: [0, 1] },
          { name: "EAST", columns: [2, 3] }
        ],
        moveLimit: 6,
        timeLimit: 110,
        scoring: scoring(1650, 2300),
        junctions: [1, 2],
        obstacles: [
          { id: "twin-north-gate", type: "floodgate", row: 0, column: 2, connection: "east" },
          { id: "reed-silt-bank", type: "silt", row: 3, column: 1, connection: "east" },
          { id: "inner-restriction", type: "restricted", row: 1, column: 0, connection: "east" },
          { id: "twin-blocked-junction", type: "blocked-junction", row: 2, column: 2, connection: "south" }
        ],
        beads: [
          { id: "l2-a", value: 2, row: 0, column: 0 },
          { id: "l2-b", value: 3, row: 0, column: 2 },
          { id: "l2-c", value: 2, row: 1, column: 1 },
          { id: "l2-d", value: 1, row: 1, column: 3 },
          { id: "l2-e", value: 1, row: 2, column: 0 },
          { id: "l2-f", value: 1, row: 2, column: 2 },
          { id: "l2-g", value: 1, row: 3, column: 1 },
          { id: "l2-h", value: 2, row: 3, column: 3 }
        ]
      },
      scene: {
        braidCount: 2,
        aqueducts: [
          { x: 14, y: 324, width: 310, arches: 3 },
          { x: 337, y: 338, width: 280, arches: 3 },
          { x: 632, y: 318, width: 300, arches: 3 }
        ],
        abacuses: [{ x: 34, y: 183, seed: 5 }, { x: 568, y: 177, seed: 9 }],
        ledgers: [{ x: 765, y: 230, title: "SPLIT CHANNELS", mark: "02 / WEST · EAST" }],
        floodgates: [{ x: 330, y: 315, scale: 0.62 }]
      }
    },
    {
      name: "THE SILTED FLOODGATES",
      subtitle: "A strategic crossing through silt and stone",
      spawn: { x: 44, y: 426 },
      platforms: [
        ground(0, 170), ground(235, 200), ground(500, 205), ground(785, 175),
        ledge(130, 378, 128), ledge(360, 338, 172), ledge(626, 378, 154)
      ],
      water: [{ x: 170, width: 65 }, { x: 435, width: 65 }, { x: 705, width: 80 }],
      valves: [valve(108, 426, "The Lower Wheel"), valve(441, 296, "The Bridge Wheel"), valve(685, 336, "The West Wheel")],
      gateX: 858,
      exitX: 916,
      exitLabel: "THE OUTLET",
      detail: "Balance four columns around silted canals and closed floodgates.",
      puzzle: {
        columnNames: ["SILT", "REED", "BASIN", "GATE"],
        trackNames: ["LOWER", "INNER", "CROSSING", "UPPER"],
        targets: [4, 4, 3, 5],
        moveLimit: 4,
        timeLimit: 85,
        scoring: scoring(1650, 2250),
        junctions: [1, 2],
        obstacles: [
          { id: "silted-north-gate", type: "floodgate", row: 0, column: 1, connection: "east" },
          { id: "reed-silt-bank", type: "silt", row: 3, column: 1, connection: "east" },
          { id: "inner-silt-crossing", type: "silt", row: 1, column: 1, connection: "east" },
          { id: "basin-floodgate", type: "floodgate", row: 2, column: 2, connection: "east" },
          { id: "upper-junction-block", type: "blocked-junction", row: 2, column: 1, connection: "south" },
          { id: "crossing-restriction", type: "restricted", row: 0, column: 2, connection: "south" }
        ],
        beads: [
          { id: "l3-a", value: 2, row: 0, column: 0 },
          { id: "l3-b", value: 1, row: 1, column: 0 },
          { id: "l3-c", value: 1, row: 2, column: 0 },
          { id: "l3-d", value: 2, row: 3, column: 0 },
          { id: "l3-e", value: 3, row: 0, column: 1 },
          { id: "l3-f", value: 2, row: 0, column: 2 },
          { id: "l3-g", value: 3, row: 3, column: 2 },
          { id: "l3-h", value: 2, row: 2, column: 3 }
        ]
      },
      scene: {
        braidCount: 3,
        aqueducts: [
          { x: 8, y: 322, width: 225, arches: 2 },
          { x: 250, y: 340, width: 205, arches: 2 },
          { x: 476, y: 316, width: 230, arches: 2 },
          { x: 722, y: 334, width: 232, arches: 2 }
        ],
        abacuses: [{ x: 28, y: 180, seed: 11 }, { x: 566, y: 177, seed: 4 }],
        ledgers: [
          { x: 280, y: 225, title: "SILT LEDGER", mark: "03 / FLOODGATES" },
          { x: 756, y: 210, title: "FOUR TARGETS", mark: "03 / ROUTE" }
        ],
        floodgates: [
          { x: 248, y: 309, scale: 0.64 },
          { x: 686, y: 316, scale: 0.7 }
        ]
      }
    },
    {
      name: "THE DELTA HEART",
      subtitle: "Where every channel meets",
      spawn: { x: 40, y: 426 },
      platforms: [
        ground(0, 150), ground(220, 170), ground(470, 170), ground(720, 240),
        ledge(96, 378, 132), ledge(294, 338, 148), ledge(526, 360, 144), ledge(758, 384, 140)
      ],
      water: [{ x: 150, width: 70 }, { x: 390, width: 80 }, { x: 640, width: 80 }],
      valves: [
        valve(78, 426, "The South Wheel"),
        valve(347, 296, "The Stone Wheel"),
        valve(602, 318, "The North Wheel"),
        valve(824, 342, "The Delta Wheel")
      ],
      gateX: 858,
      exitX: 916,
      exitLabel: "THE OPEN DELTA",
      detail: "Four channels. Bring the whole delta into rhythm.",
      puzzle: {
        columnNames: ["DELTA", "SOUTH", "HEART", "NORTH", "SEA"],
        trackNames: ["LOWER", "REED", "STONE", "BRIDGE", "UPPER"],
        targets: [3, 4, 2, 5, 3],
        moveLimit: 12,
        timeLimit: 100,
        scoring: scoring(1600, 2150),
        junctions: [0, 2, 4],
        obstacles: [
          { id: "delta-sea-gate", type: "floodgate", row: 0, column: 3, connection: "east" },
          { id: "south-silt-bank", type: "silt", row: 1, column: 0, connection: "east" },
          { id: "heart-restriction", type: "restricted", row: 2, column: 0, connection: "east" },
          { id: "north-gate", type: "floodgate", row: 3, column: 2, connection: "east" },
          { id: "upper-silt-bank", type: "silt", row: 4, column: 1, connection: "east" },
          { id: "delta-junction-block", type: "blocked-junction", row: 1, column: 2, connection: "south" },
          { id: "sea-junction-block", type: "blocked-junction", row: 3, column: 4, connection: "south" }
        ],
        beads: [
          { id: "l4-a", value: 1, row: 0, column: 0 },
          { id: "l4-b", value: 2, row: 0, column: 2 },
          { id: "l4-c", value: 2, row: 1, column: 1 },
          { id: "l4-d", value: 1, row: 1, column: 3 },
          { id: "l4-e", value: 2, row: 2, column: 0 },
          { id: "l4-f", value: 1, row: 2, column: 2 },
          { id: "l4-g", value: 1, row: 2, column: 4 },
          { id: "l4-h", value: 1, row: 3, column: 1 },
          { id: "l4-i", value: 2, row: 3, column: 3 },
          { id: "l4-j", value: 1, row: 4, column: 0 },
          { id: "l4-k", value: 1, row: 4, column: 2 },
          { id: "l4-l", value: 2, row: 4, column: 4 }
        ]
      },
      scene: {
        braidCount: 4,
        aqueducts: [
          { x: -12, y: 322, width: 205, arches: 2 },
          { x: 208, y: 338, width: 194, arches: 2 },
          { x: 416, y: 314, width: 190, arches: 2 },
          { x: 620, y: 334, width: 182, arches: 2 },
          { x: 816, y: 318, width: 166, arches: 2 }
        ],
        abacuses: [
          { x: 16, y: 178, seed: 14 },
          { x: 412, y: 174, seed: 7 },
          { x: 808, y: 179, seed: 18 }
        ],
        ledgers: [
          { x: 224, y: 216, title: "DELTA LEDGER", mark: "04 / HEART" },
          { x: 620, y: 214, title: "FOUR SOURCES", mark: "04 / FLOW" }
        ],
        floodgates: [
          { x: 210, y: 310, scale: 0.58 },
          { x: 620, y: 306, scale: 0.62 }
        ]
      }
    }
  ];

  window.AQUEDUCT_WORLD = { width: 960, height: 540, groundY: 468 };
})();
