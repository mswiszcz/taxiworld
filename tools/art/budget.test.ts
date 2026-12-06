import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
} from "three";
import { describe, expect, it } from "vitest";
import {
  checkModels,
  checkTextures,
  describeModel,
  ktx2Header,
  type Budgets,
  type ModelReport,
  type TextureReport,
} from "./budget.ts";

function budgets(overrides: Partial<Budgets> = {}): Budgets {
  return {
    totalBytes: 1000,
    families: {
      cab: {
        assets: ["cab.glb"],
        trisPerRoot: 6000,
        nodes: ["wheel_fl", "door_l"],
        materials: ["paint_*", "glass"],
      },
      traffic: { assets: ["traffic.glb"], trisPerRoot: 3000, nodes: ["*_wheel_fl"] },
    },
    groups: { vehicles: { families: ["cab", "traffic"], maxBytes: 800 } },
    textures: { profiles: { desktop: 4096, phone: 2048, low: 1024 }, strips: { maps: 10 } },
    ...overrides,
  };
}

function cab(overrides: Partial<ModelReport> = {}): ModelReport {
  return {
    file: "cab.glb",
    bytes: 300,
    roots: [{ name: "cabbie", tris: 5400, nodes: ["cabbie", "wheel_fl", "door_l"] }],
    materials: ["paint_#FFC21A", "glass"],
    ...overrides,
  };
}

function traffic(nodes = ["sedan", "sedan_wheel_fl"]): ModelReport {
  return {
    file: "traffic.glb",
    bytes: 300,
    roots: [{ name: "sedan", tris: 1456, nodes }],
    materials: [],
  };
}

function header(width: number, height: number, levels: number): Uint8Array {
  const bytes = new Uint8Array(48);
  bytes.set([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(20, width, true);
  view.setUint32(24, height, true);
  view.setUint32(40, levels, true);
  return bytes;
}

function texture(file: string, width: number, height = width, levels?: number): TextureReport {
  const chain = Math.floor(Math.log2(Math.max(width, height))) + 1;
  return { file, header: { width, height, levels: levels ?? chain } };
}

describe("ktx2Header", () => {
  it("reads width, height and levels", () => {
    expect(ktx2Header(header(4096, 2048, 13))).toEqual({ width: 4096, height: 2048, levels: 13 });
  });

  it("reads a header inside a larger buffer", () => {
    const file = new Uint8Array(64);
    file.set(header(256, 256, 9), 16);
    expect(ktx2Header(file.subarray(16)).width).toBe(256);
  });

  describe("without the KTX2 identifier", () => {
    it("throws", () => {
      const bytes = header(256, 256, 9);
      bytes[1] = 0;
      expect(() => ktx2Header(bytes)).toThrow("not a KTX2 file");
    });
  });

  describe("with a truncated header", () => {
    it("throws", () => {
      expect(() => ktx2Header(header(256, 256, 9).subarray(0, 40))).toThrow("not a KTX2 file");
    });
  });
});

describe("describeModel", () => {
  it("counts indexed tris per root", () => {
    const scene = new Group();
    const body = new Group();
    body.name = "cabbie";
    body.add(new Mesh(new BoxGeometry()), new Mesh(new BoxGeometry()));
    scene.add(body);
    expect(describeModel("cab.glb", 10, scene).roots[0]!.tris).toBe(24);
  });

  it("counts non-indexed tris", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(new Array(18).fill(0), 3));
    const scene = new Group().add(new Group().add(new Mesh(geometry)));
    expect(describeModel("cab.glb", 10, scene).roots[0]!.tris).toBe(2);
  });

  it("lists nested node and material names", () => {
    const wheel = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: "tyre" }));
    wheel.name = "wheel_fl";
    const root = new Group().add(new Group().add(wheel));
    root.name = "cabbie";
    const report = describeModel("cab.glb", 10, new Group().add(root));
    expect(report.roots[0]!.nodes).toContain("wheel_fl");
    expect(report.materials).toEqual(["tyre"]);
  });

  describe("with part variants", () => {
    function named<T extends { name: string }>(node: T, name: string): T {
      node.name = name;
      return node;
    }

    function kitScene() {
      const root = named(new Group(), "cabbie");
      root.add(named(new Mesh(new BoxGeometry()), "body"));
      root.add(named(new Mesh(new BoxGeometry()), "hood_0"));
      root.add(
        named(new Group().add(new Mesh(new BoxGeometry()), new Mesh(new BoxGeometry())), "hood_1"),
      );
      for (const tag of ["fl", "fr"]) {
        const wheel = named(new Group(), `wheel_${tag}`);
        wheel.add(named(new Mesh(new BoxGeometry()), `rims_0_${tag}`));
        wheel.add(named(new Mesh(new BoxGeometry()), `rims_2_${tag}`));
        root.add(wheel);
      }
      return new Group().add(root);
    }

    it("counts the default kit", () => {
      expect(describeModel("cab.glb", 10, kitScene()).roots[0]!.kit?.stock).toBe(48);
    });

    it("counts the heaviest kit", () => {
      expect(describeModel("cab.glb", 10, kitScene()).roots[0]!.kit?.heaviest).toBe(60);
    });

    it("still reports every triangle", () => {
      expect(describeModel("cab.glb", 10, kitScene()).roots[0]!.tris).toBe(96);
    });
  });

  describe("without part variants", () => {
    it("has no kit", () => {
      const scene = new Group().add(new Group().add(new Mesh(new BoxGeometry())));
      expect(describeModel("cab.glb", 10, scene).roots[0]!.kit).toBeUndefined();
    });
  });

  describe("with an empty scene", () => {
    it("has no roots", () => {
      expect(describeModel("cab.glb", 0, new Group()).roots).toEqual([]);
    });
  });
});

describe("checkModels", () => {
  it("passes models within budget", () => {
    expect(checkModels([cab(), traffic()], budgets())).toEqual([]);
  });

  describe("with a 7k-tri cab", () => {
    it("names the root and the budget", () => {
      const heavy = cab({ roots: [{ ...cab().roots[0]!, tris: 7000 }] });
      expect(checkModels([heavy, traffic()], budgets())).toEqual([
        'cab.glb: root "cabbie" has 7000 tris, over the cab budget of 6000',
      ]);
    });
  });

  it("allows tris exactly at budget", () => {
    const exact = cab({ roots: [{ ...cab().roots[0]!, tris: 6000 }] });
    expect(checkModels([exact, traffic()], budgets())).toEqual([]);
  });

  describe("with a kit budget", () => {
    const kitBudgets = () => {
      const base = budgets();
      base.families.cab!.heaviestTris = 7500;
      return base;
    };
    const kitCab = (stock: number, heaviest: number) =>
      cab({ roots: [{ ...cab().roots[0]!, tris: 9000, kit: { stock, heaviest } }] });

    it("judges the default kit, not every variant", () => {
      expect(checkModels([kitCab(6000, 7500), traffic()], kitBudgets())).toEqual([]);
    });

    it("names an over-budget default kit", () => {
      expect(checkModels([kitCab(6100, 7000), traffic()], kitBudgets())).toEqual([
        'cab.glb: root "cabbie" has 6100 tris with the default kit, over the cab budget of 6000',
      ]);
    });

    it("names an over-budget heaviest kit", () => {
      expect(checkModels([kitCab(5000, 7600), traffic()], kitBudgets())).toEqual([
        'cab.glb: root "cabbie" has 7600 tris with the heaviest kit, over the cab budget of 7500',
      ]);
    });

    describe("without part nodes", () => {
      it("judges every triangle", () => {
        const plain = cab({ roots: [{ ...cab().roots[0]!, tris: 6100 }] });
        expect(checkModels([plain, traffic()], kitBudgets())).toEqual([
          'cab.glb: root "cabbie" has 6100 tris, over the cab budget of 6000',
        ]);
      });
    });
  });

  describe("without a required node", () => {
    it("names the root and the node", () => {
      const doorless = cab({ roots: [{ name: "cabbie", tris: 10, nodes: ["wheel_fl"] }] });
      expect(checkModels([doorless, traffic()], budgets())).toEqual([
        'cab.glb: root "cabbie" lacks node "door_l"',
      ]);
    });
  });

  describe("with a wildcard node pattern", () => {
    it("matches a prefixed node", () => {
      expect(checkModels([cab(), traffic(["bus", "bus_wheel_fl"])], budgets())).toEqual([]);
    });

    it("rejects a lookalike suffix", () => {
      expect(checkModels([cab(), traffic(["bus", "bus_wheel_flx"])], budgets())).toEqual([
        'traffic.glb: root "sedan" lacks node "*_wheel_fl"',
      ]);
    });
  });

  describe("without a required material", () => {
    it("names the material pattern", () => {
      expect(checkModels([cab({ materials: ["glass"] }), traffic()], budgets())).toEqual([
        'cab.glb: lacks material "paint_*"',
      ]);
    });
  });

  describe("with an unlisted model", () => {
    it("asks for a family", () => {
      const stray = { ...traffic(), file: "stray.glb" };
      expect(checkModels([cab(), traffic(), stray], budgets())).toEqual([
        "stray.glb: not listed in any family of tools/art/budgets.json",
      ]);
    });
  });

  describe("without a listed model", () => {
    it("reports it missing", () => {
      expect(checkModels([cab()], budgets())).toEqual([
        "traffic.glb: listed in the traffic family but missing",
      ]);
    });
  });

  describe("when a group is over its bytes", () => {
    it("names the group", () => {
      expect(checkModels([cab({ bytes: 600 }), traffic()], budgets())).toEqual([
        "vehicles: 0.9 KB of models, over 0.8 KB",
      ]);
    });
  });

  describe("when the total is over budget", () => {
    it("reports the total", () => {
      expect(checkModels([cab(), traffic()], budgets({ totalBytes: 500 }))).toEqual([
        "models: 0.6 KB in total, over 0.5 KB",
      ]);
    });
  });
});

describe("checkTextures", () => {
  const variants = [texture("sky-4096.ktx2", 4096, 2048), texture("sky-1024.ktx2", 1024, 512)];

  it("passes full-chain power-of-two textures", () => {
    expect(checkTextures(variants, budgets())).toEqual([]);
  });

  describe("with a declared strip", () => {
    it("accepts a stack of square tiles", () => {
      expect(checkTextures([texture("maps-512.ktx2", 512, 5120)], budgets())).toEqual([]);
    });
  });

  describe("without a declared strip", () => {
    it("rejects a non-power-of-two height", () => {
      expect(checkTextures([texture("walls-512.ktx2", 512, 5120)], budgets())).toEqual([
        "walls-512.ktx2: 512×5120 is not a power of two",
      ]);
    });
  });

  describe("with a short mip chain", () => {
    it("reports the expected levels", () => {
      expect(checkTextures([texture("walls-512.ktx2", 512, 512, 1)], budgets())).toEqual([
        "walls-512.ktx2: 1 mip levels, a full chain is 10",
      ]);
    });
  });

  describe("when the name disagrees with the width", () => {
    it("reports both sizes", () => {
      expect(checkTextures([texture("walls-512.ktx2", 256)], budgets())).toEqual([
        "walls-512.ktx2: 256 px wide, but its name says 512",
      ]);
    });
  });

  describe("without a size in the name", () => {
    it("asks for one", () => {
      expect(checkTextures([texture("walls.ktx2", 256)], budgets())).toEqual([
        "walls.ktx2: name must end in -<size>.ktx2",
      ]);
    });
  });

  describe("when larger than every profile", () => {
    it("reports the largest cap", () => {
      const huge = [texture("sky-8192.ktx2", 8192), texture("sky-1024.ktx2", 1024)];
      expect(checkTextures(huge, budgets())).toEqual([
        "sky-8192.ktx2: 8192 px, over the largest profile's 4096",
      ]);
    });
  });

  describe("without a variant for a profile", () => {
    it("names the profile and cap", () => {
      expect(checkTextures([texture("sky-2048.ktx2", 2048)], budgets())).toEqual([
        "sky: no variant within the low maximum of 1024 px",
      ]);
    });
  });
});
