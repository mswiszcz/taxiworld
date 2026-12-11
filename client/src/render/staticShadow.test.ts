import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Scene,
  ShaderLib,
  SkinnedMesh,
  Vector3,
  type Material,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from "three";
import { describe, expect, it } from "vitest";
import {
  LOCAL_REBAKE_DISTANCE,
  LOCAL_STATIC_EXTENT,
  SHARED_UNIFORMS,
  STATIC_FAR_SHADOW_SIZE,
  STATIC_SHADOW_EXTENT,
  STATIC_SHADOW_REBAKE,
  STATIC_SHADOW_SIZE,
  StaticSunShadow,
  applySharedStaticShadow,
  applySharedStaticShadowMaterial,
} from "./staticShadow.ts";

const BOUNDS = { minX: -1000, maxX: 1200, minY: -800, maxY: 900 };

function mockRenderer() {
  return {
    getContext: () => ({ isContextLost: () => false }),
    getRenderTarget: () => null,
    getClearColor: () => {},
    getClearAlpha: () => 1,
    setRenderTarget: () => {},
    setClearColor: () => {},
    render: () => {},
  } as unknown as WebGLRenderer;
}

function compile(material: MeshStandardMaterial) {
  const shader = {
    uniforms: {},
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
  } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as WebGLRenderer);
  return shader;
}

describe("StaticSunShadow", () => {
  it("exposes per-quality shadow sizes", () => {
    expect(STATIC_SHADOW_SIZE).toEqual({ desktop: 2048, phone: 1024, low: 1024 });
  });

  it("fits all city box corners in the frustum", () => {
    const shadow = new StaticSunShadow(BOUNDS, 1024, 0);
    expect(shadow.camera.near).toBe(1);
    expect(shadow.camera.far).toBeGreaterThan(1);
    for (const x of [BOUNDS.minX, BOUNDS.maxX]) {
      for (const y of [-40, 160]) {
        for (const z of [-BOUNDS.maxY, -BOUNDS.minY]) {
          const projected = new Vector3(x, y, z).project(shadow.camera);
          const eps = 1e-6;
          expect(projected.x).toBeGreaterThanOrEqual(-1 - eps);
          expect(projected.x).toBeLessThanOrEqual(1 + eps);
          expect(projected.y).toBeGreaterThanOrEqual(-1 - eps);
          expect(projected.y).toBeLessThanOrEqual(1 + eps);
          expect(projected.z).toBeGreaterThanOrEqual(-1 - eps);
          expect(projected.z).toBeLessThanOrEqual(1 + eps);
        }
      }
    }
    // Tight-ish in x/y: some corner lies near each frustum edge.
    const projected: Vector3[] = [];
    for (const x of [BOUNDS.minX, BOUNDS.maxX]) {
      for (const y of [-40, 160]) {
        for (const z of [-BOUNDS.maxY, -BOUNDS.minY]) {
          projected.push(new Vector3(x, y, z).project(shadow.camera));
        }
      }
    }
    expect(Math.min(...projected.map((p) => p.x))).toBeLessThan(-0.99);
    expect(Math.max(...projected.map((p) => p.x))).toBeGreaterThan(0.99);
    expect(Math.min(...projected.map((p) => p.y))).toBeLessThan(-0.99);
    expect(Math.max(...projected.map((p) => p.y))).toBeGreaterThan(0.99);
    shadow.dispose();
  });

  it("shares uniforms and tracks the focus point", () => {
    const shadow = new StaticSunShadow(BOUNDS, 512, 90);
    expect(shadow.uniforms.uStaticShadowMap.value).toBe(shadow.target.texture);
    expect(shadow.uniforms.uStaticShadowTexel.value.x).toBeCloseTo(1 / 512);
    expect(shadow.uniforms.uStaticShadowTexel.value.y).toBeCloseTo(1 / 512);
    expect(shadow.uniforms.uStaticShadowDynamicExtent.value).toBe(90);
    expect(shadow.uniforms.uStaticShadowActive.value).toBe(0);
    expect(shadow.uniforms.uStaticShadowBias.value.toArray()).toEqual([0.65, 0.35, 0.0018]);
    const point = new Vector3(10, 20, -30);
    shadow.updateFocus(point);
    expect(shadow.uniforms.uStaticShadowCenter.value).toEqual(point);
    expect(shadow.uniforms.uStaticShadowCenter.value).not.toBe(point);
    expect(shadow.needsBake).toBe(false);
    shadow.dispose();
    expect(shadow.uniforms.uStaticShadowActive.value).toBe(0);
  });

  it("frames a rolling local window and rebakes past the hysteresis distance", () => {
    const shadow = new StaticSunShadow(BOUNDS, 1024, 0, LOCAL_STATIC_EXTENT);
    expect(shadow.camera.left).toBe(-LOCAL_STATIC_EXTENT);
    expect(shadow.camera.right).toBe(LOCAL_STATIC_EXTENT);
    expect(shadow.camera.top).toBe(LOCAL_STATIC_EXTENT);
    expect(shadow.camera.bottom).toBe(-LOCAL_STATIC_EXTENT);
    expect(shadow.uniforms.uStaticShadowBias.value.toArray()).toEqual([0.09, 0.06, 0.0008]);
    shadow.updateFocus(new Vector3(0, 0, 0));
    expect(shadow.needsBake).toBe(true);
    const mockRenderer = {
      getContext: () => ({ isContextLost: () => false }),
      getRenderTarget: () => null,
      getClearColor: () => {},
      getClearAlpha: () => 1,
      setRenderTarget: () => {},
      setClearColor: () => {},
      render: () => {},
    } as unknown as WebGLRenderer;
    shadow.bake(mockRenderer, new Scene());
    expect(shadow.needsBake).toBe(false);
    shadow.updateFocus(new Vector3(LOCAL_REBAKE_DISTANCE - 5, 0, 0));
    expect(shadow.needsBake).toBe(false);
    shadow.updateFocus(new Vector3(LOCAL_REBAKE_DISTANCE + 5, 0, 0));
    expect(shadow.needsBake).toBe(true);
    shadow.dispose();
  });

  it("chains an existing onBeforeCompile and cache key", () => {
    const shadow = new StaticSunShadow(BOUNDS, 512, 0);
    const material = new MeshStandardMaterial();
    let chained = false;
    material.onBeforeCompile = (shader) => {
      chained = true;
      shader.vertexShader = `${shader.vertexShader}\n// chained-marker`;
    };
    material.customProgramCacheKey = () => "orig-key";
    shadow.apply(material);
    expect(material.customProgramCacheKey()).toBe("orig-key|static-shadow");
    const shader = compile(material);
    expect(chained).toBe(true);
    expect(shader.vertexShader).toContain("// chained-marker");
    expect(shader.vertexShader).toContain("vStaticWorldPos");
    shadow.dispose();
  });

  it("patches the standard shader with batching and instancing support", () => {
    const shadow = new StaticSunShadow(BOUNDS, 512, 70);
    const material = new MeshStandardMaterial();
    shadow.apply(material);
    const shader = compile(material);
    expect(shader.vertexShader).toContain("#ifdef USE_BATCHING");
    expect(shader.vertexShader).toContain("batchingMatrix * staticWp");
    expect(shader.vertexShader).toContain("#ifdef USE_INSTANCING");
    expect(shader.vertexShader).toContain("instanceMatrix * staticWp");
    expect(shader.vertexShader).toContain(
      "vStaticWorldNormal = dot(staticNormRaw, staticNormRaw) > 1e-6 ? normalize(staticNormRaw) : vec3(0.0, 1.0, 0.0);",
    );
    expect(shader.fragmentShader).toContain("float unpackStaticShadowDepth(const in vec4 v)");
    expect(shader.fragmentShader).toContain(
      "float sampleStaticShadow(vec3 worldPos, vec3 worldNorm)",
    );
    expect(shader.fragmentShader).toContain("unpackStaticShadowDepth(texture2D(uStaticShadowMap");
    expect(shader.fragmentShader).toContain("for (int i = 0; i < 8; i++)");
    expect(shader.fragmentShader).toContain("pcf *= 0.125;");
    expect(shader.fragmentShader).not.toContain("unpackRGBAToDepth(");
    expect(shader.fragmentShader).toContain("reflectedLight.directDiffuse *= staticFactor;");
    expect(shader.fragmentShader).toContain("reflectedLight.directSpecular *= staticFactor;");
    expect(shader.fragmentShader).toContain("staticSunBox");
    expect(shader.fragmentShader).toContain("dot(staticRel, vec3(");
    expect(shader.fragmentShader).toContain(
      "smoothstep(uStaticShadowDynamicExtent - 14.0, uStaticShadowDynamicExtent - 2.0, staticSunBox)",
    );
    expect(shader.uniforms.uStaticShadowMap).toBe(shadow.uniforms.uStaticShadowMap);
    expect(shader.uniforms.uStaticShadowMatrix).toBe(shadow.uniforms.uStaticShadowMatrix);
    expect(shader.uniforms.uStaticShadowActive).toBe(shadow.uniforms.uStaticShadowActive);
    expect(shader.uniforms.uStaticShadowBias).toBe(shadow.uniforms.uStaticShadowBias);
    expect(shader.uniforms.uFarStaticShadowMap).toBe(shadow.uniforms.uFarStaticShadowMap);
    expect(shader.uniforms.uFarStaticShadowMatrix).toBe(shadow.uniforms.uFarStaticShadowMatrix);
    expect(shader.uniforms.uFarStaticShadowActive).toBe(shadow.uniforms.uFarStaticShadowActive);
    expect(shader.uniforms.uFarStaticShadowBias).toBe(shadow.uniforms.uFarStaticShadowBias);
    expect(shader.fragmentShader).toContain("sampleFarStaticShadow(");
    expect(shader.fragmentShader).toContain("mix(farShadow, localPcf, localWeight)");
    shadow.dispose();
  });

  it("throws a descriptive error when a shader anchor is missing", () => {
    const shadow = new StaticSunShadow(BOUNDS, 512, 0);
    const material = new MeshStandardMaterial();
    shadow.apply(material);
    const broken = {
      uniforms: {},
      vertexShader: ShaderLib.standard.vertexShader.replace("#include <project_vertex>", ""),
      fragmentShader: ShaderLib.standard.fragmentShader,
    } as unknown as WebGLProgramParametersWithUniforms;
    expect(() => material.onBeforeCompile(broken, {} as WebGLRenderer)).toThrow(/project_vertex/);
    const brokenFragment = {
      uniforms: {},
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader.replace(
        "#include <lights_fragment_end>",
        "",
      ),
    } as unknown as WebGLProgramParametersWithUniforms;
    expect(() => material.onBeforeCompile(brokenFragment, {} as WebGLRenderer)).toThrow(
      /lights_fragment_end/,
    );
    shadow.dispose();
  });

  it("exposes per-quality extents and rebake distances", () => {
    expect(STATIC_SHADOW_EXTENT).toEqual({ desktop: 72, phone: 56, low: 56 });
    expect(STATIC_SHADOW_REBAKE).toEqual({ desktop: 26, phone: 22, low: 22 });
    expect(LOCAL_STATIC_EXTENT).toBe(56);
    expect(LOCAL_REBAKE_DISTANCE).toBe(22);
  });

  it("uses the 72m bias at desktop extent", () => {
    const shadow = new StaticSunShadow(
      BOUNDS,
      2048,
      0,
      STATIC_SHADOW_EXTENT.desktop,
      STATIC_SHADOW_REBAKE.desktop,
    );
    expect(shadow.camera.left).toBe(-72);
    expect(shadow.camera.right).toBe(72);
    expect(shadow.uniforms.uStaticShadowBias.value.toArray()).toEqual([0.1, 0.07, 0.0009]);
    shadow.dispose();
  });

  it("honours a custom rebake distance", () => {
    const shadow = new StaticSunShadow(BOUNDS, 1024, 0, LOCAL_STATIC_EXTENT, 45);
    shadow.updateFocus(new Vector3(0, 0, 0));
    expect(shadow.needsBake).toBe(true);
    shadow.bake(mockRenderer(), new Scene());
    expect(shadow.needsBake).toBe(false);
    shadow.updateFocus(new Vector3(40, 0, 0));
    expect(shadow.needsBake).toBe(false);
    shadow.updateFocus(new Vector3(50, 0, 0));
    expect(shadow.needsBake).toBe(true);
    shadow.dispose();
  });

  it("patches standard materials on mesh kinds and skips basic", () => {
    const shadow = new StaticSunShadow(BOUNDS, 512, 0, LOCAL_STATIC_EXTENT);
    const geometry = new BoxGeometry(1, 1, 1);
    const std = new MeshStandardMaterial();
    const basic = new MeshBasicMaterial();
    const instancedStd = new MeshStandardMaterial();
    const skinnedStd = new MeshStandardMaterial();
    const arrayStd = new MeshStandardMaterial();
    const root = new Group();
    root.add(new Mesh(geometry, std));
    root.add(new Mesh(geometry, basic));
    root.add(new InstancedMesh(geometry, instancedStd, 1));
    root.add(new SkinnedMesh(geometry, skinnedStd));
    root.add(new Mesh(geometry, [arrayStd, basic]));
    shadow.applyToTree(root);
    for (const material of [std, instancedStd, skinnedStd, arrayStd]) {
      expect(material.customProgramCacheKey()).toContain("|static-shadow");
      const shader = compile(material);
      expect(shader.uniforms.uStaticShadowMap).toBe(SHARED_UNIFORMS.uStaticShadowMap);
      expect(shader.uniforms.uStaticShadowMatrix).toBe(SHARED_UNIFORMS.uStaticShadowMatrix);
      expect(shader.vertexShader).toContain("vStaticWorldPos");
    }
    expect(basic.customProgramCacheKey()).not.toContain("static-shadow");
    shadow.dispose();
  });

  it("is idempotent when applied twice to the same material", () => {
    const shadow = new StaticSunShadow(BOUNDS, 512, 0);
    const material = new MeshStandardMaterial();
    let chained = 0;
    material.onBeforeCompile = () => {
      chained += 1;
    };
    material.customProgramCacheKey = () => "orig";
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(1, 1, 1), material));
    applySharedStaticShadow(root);
    const patchedVersion = material.version;
    applySharedStaticShadow(root);
    expect(material.version).toBe(patchedVersion);
    shadow.applyToTree(root);
    shadow.apply(material);
    expect(material.version).toBe(patchedVersion);
    const key = material.customProgramCacheKey();
    expect(key).toBe("orig|static-shadow");
    expect(key.split("|static-shadow")).toHaveLength(2);
    compile(material);
    expect(chained).toBe(1);

    const direct = new MeshStandardMaterial();
    const initialDirectVersion = direct.version;
    applySharedStaticShadowMaterial(direct);
    const patchedDirectVersion = direct.version;
    expect(patchedDirectVersion).toBeGreaterThan(initialDirectVersion);
    applySharedStaticShadowMaterial(direct);
    expect(direct.version).toBe(patchedDirectVersion);

    shadow.dispose();
  });

  it("syncs shared uniforms on bake and updateFocus, clears on dispose", () => {
    const shadow = new StaticSunShadow(BOUNDS, 512, 90, LOCAL_STATIC_EXTENT);
    const material = new MeshStandardMaterial();
    const root = new Group();
    root.add(new Mesh(new BoxGeometry(1, 1, 1), material));
    shadow.applyToTree(root);
    expect(SHARED_UNIFORMS.uStaticShadowActive.value).toBe(0);
    const point = new Vector3(10, 0, -20);
    shadow.updateFocus(point);
    expect(SHARED_UNIFORMS.uStaticShadowCenter.value).toEqual(point);
    shadow.bake(mockRenderer(), new Scene());
    expect(SHARED_UNIFORMS.uStaticShadowActive.value).toBe(1);
    expect(SHARED_UNIFORMS.uStaticShadowMap.value).toBe(shadow.target.texture);
    expect(SHARED_UNIFORMS.uStaticShadowMatrix.value.elements).toEqual(
      shadow.uniforms.uStaticShadowMatrix.value.elements,
    );
    expect(SHARED_UNIFORMS.uStaticShadowCenter.value).toEqual(point);
    expect(SHARED_UNIFORMS.uStaticShadowDynamicExtent.value).toBe(90);
    const shader = compile(material);
    expect(shader.uniforms.uStaticShadowActive).toBe(SHARED_UNIFORMS.uStaticShadowActive);
    expect(shader.uniforms.uStaticShadowActive?.value).toBe(1);
    shadow.dispose();
    expect(SHARED_UNIFORMS.uStaticShadowActive.value).toBe(0);
    expect(shadow.uniforms.uStaticShadowActive.value).toBe(0);
  });

  it("clears scene.background and forces autoClear during bake, restoring both", () => {
    const shadow = new StaticSunShadow(BOUNDS, 512, 0, LOCAL_STATIC_EXTENT);
    const background = new Color("#8CD6FE");
    const scene = new Scene();
    scene.background = background;
    const originalOverride = new MeshBasicMaterial();
    scene.overrideMaterial = originalOverride;

    let seenBackground: unknown;
    let seenOverride: Material | null = null;
    let seenAutoClear: boolean | undefined;
    const clearCalls: [number, number][] = [];

    const renderer = {
      autoClear: false,
      getContext: () => ({ isContextLost: () => false }),
      getRenderTarget: () => null,
      getClearColor: () => {},
      getClearAlpha: () => 1,
      setRenderTarget: () => {},
      setClearColor: (color: number, alpha: number) => {
        clearCalls.push([color, alpha]);
      },
      render: (targetScene: Scene) => {
        seenBackground = targetScene.background;
        seenOverride = targetScene.overrideMaterial;
        seenAutoClear = renderer.autoClear;
        expect(clearCalls).toContainEqual([0xffffff, 1.0]);
      },
    } as unknown as WebGLRenderer;

    shadow.bake(renderer, scene);

    expect(seenBackground).toBeNull();
    expect(seenOverride).toBe(shadow.depthMaterial);
    expect(seenAutoClear).toBe(true);
    expect(scene.background).toBe(background);
    expect(scene.overrideMaterial).toBe(originalOverride);
    expect(renderer.autoClear).toBe(false);

    const throwingRenderer = {
      ...renderer,
      autoClear: false,
      render: () => {
        throw new Error("render boom");
      },
    } as unknown as WebGLRenderer;

    expect(() => shadow.bake(throwingRenderer, scene)).toThrow("render boom");
    expect(scene.background).toBe(background);
    expect(scene.overrideMaterial).toBe(originalOverride);
    expect(throwingRenderer.autoClear).toBe(false);

    originalOverride.dispose();
    shadow.dispose();
  });

  it("hides transparent meshes during bake and restores them", () => {
    const shadow = new StaticSunShadow(BOUNDS, 512, 0, LOCAL_STATIC_EXTENT);
    const scene = new Scene();
    const cone = new Mesh(
      new BoxGeometry(1, 1, 1),
      new MeshBasicMaterial({ transparent: true, opacity: 0.5 }),
    );
    const solid = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
    scene.add(cone, solid);

    const seen: [boolean, boolean] = [true, true];
    const renderer = {
      getContext: () => ({ isContextLost: () => false }),
      getRenderTarget: () => null,
      getClearColor: () => {},
      getClearAlpha: () => 1,
      setRenderTarget: () => {},
      setClearColor: () => {},
      render: () => {
        seen[0] = cone.visible;
        seen[1] = solid.visible;
      },
    } as unknown as WebGLRenderer;

    shadow.bake(renderer, scene);
    expect(seen).toEqual([false, true]);
    expect(cone.visible).toBe(true);

    const throwingRenderer = {
      ...renderer,
      render: () => {
        throw new Error("render boom");
      },
    } as unknown as WebGLRenderer;
    expect(() => shadow.bake(throwingRenderer, scene)).toThrow("render boom");
    expect(cone.visible).toBe(true);

    cone.geometry.dispose();
    solid.geometry.dispose();
    shadow.dispose();
  });

  it("bakes a city-wide far cascade once, skips it on rolling rebakes, and resets on invalidate/dispose", () => {
    const shadow = new StaticSunShadow(
      BOUNDS,
      STATIC_SHADOW_SIZE.desktop,
      0,
      STATIC_SHADOW_EXTENT.desktop,
      STATIC_SHADOW_REBAKE.desktop,
      STATIC_FAR_SHADOW_SIZE.desktop,
    );
    expect(shadow.farCamera).toBeDefined();
    expect(shadow.farTarget).toBeDefined();
    expect(shadow.needsFarBake).toBe(true);
    expect(shadow.uniforms.uFarStaticShadowActive.value).toBe(0);

    // Every corner of the city bounds box projects inside the far cascade frustum.
    for (const x of [BOUNDS.minX, BOUNDS.maxX]) {
      for (const y of [-40, 160]) {
        for (const z of [-BOUNDS.maxY, -BOUNDS.minY]) {
          const projected = new Vector3(x, y, z).project(shadow.farCamera!);
          const eps = 1e-6;
          expect(projected.x).toBeGreaterThanOrEqual(-1 - eps);
          expect(projected.x).toBeLessThanOrEqual(1 + eps);
          expect(projected.y).toBeGreaterThanOrEqual(-1 - eps);
          expect(projected.y).toBeLessThanOrEqual(1 + eps);
          expect(projected.z).toBeGreaterThanOrEqual(-1 - eps);
          expect(projected.z).toBeLessThanOrEqual(1 + eps);
        }
      }
    }

    const renderedTargets: unknown[] = [];
    let currentTarget: unknown = null;
    const renderer = {
      getContext: () => ({ isContextLost: () => false }),
      getRenderTarget: () => null,
      getClearColor: () => {},
      getClearAlpha: () => 1,
      setRenderTarget: (target: unknown) => {
        currentTarget = target;
      },
      setClearColor: () => {},
      render: () => {
        renderedTargets.push(currentTarget);
      },
    } as unknown as WebGLRenderer;

    const scene = new Scene();
    // Explicit CityView path: bakeFar first (architectural casters), then bake (local casters).
    shadow.updateFocus(new Vector3(0, 0, 0));
    shadow.bakeFar(renderer, scene);
    expect(shadow.needsFarBake).toBe(false);
    expect(shadow.uniforms.uFarStaticShadowActive.value).toBe(1);
    expect(SHARED_UNIFORMS.uFarStaticShadowActive.value).toBe(1);
    expect(SHARED_UNIFORMS.uFarStaticShadowMap.value).toBe(shadow.farTarget!.texture);
    shadow.bake(renderer, scene);
    expect(renderedTargets).toEqual([shadow.farTarget, shadow.target]);

    // Rolling local rebake must only re-render the local target, never the city-wide far target.
    renderedTargets.length = 0;
    shadow.updateFocus(new Vector3(STATIC_SHADOW_REBAKE.desktop + 5, 0, 0));
    expect(shadow.needsBake).toBe(true);
    expect(shadow.needsFarBake).toBe(false);
    shadow.bake(renderer, scene);
    expect(renderedTargets).toEqual([shadow.target]);

    // Context-loss invalidation marks both cascades stale so the next bake restores both.
    renderedTargets.length = 0;
    shadow.invalidate();
    expect(shadow.needsBake).toBe(true);
    expect(shadow.needsFarBake).toBe(true);
    shadow.bake(renderer, scene);
    expect(renderedTargets).toEqual([shadow.farTarget, shadow.target]);

    const farTexture = shadow.farTarget!.texture;
    shadow.dispose();
    expect(shadow.uniforms.uFarStaticShadowActive.value).toBe(0);
    expect(SHARED_UNIFORMS.uFarStaticShadowActive.value).toBe(0);
    expect(SHARED_UNIFORMS.uFarStaticShadowMap.value).not.toBe(farTexture);
  });
});
