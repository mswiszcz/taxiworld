import {
  MeshStandardMaterial,
  ShaderLib,
  Vector3,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from "three";
import { describe, expect, it } from "vitest";
import {
  LOCAL_REBAKE_DISTANCE,
  LOCAL_STATIC_EXTENT,
  STATIC_SHADOW_SIZE,
  StaticSunShadow,
} from "./staticShadow.ts";

const BOUNDS = { minX: -1000, maxX: 1200, minY: -800, maxY: 900 };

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
    expect(shadow.uniforms.uStaticShadowBias.value.toArray()).toEqual([0.16, 0.12, 0.0012]);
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
    shadow.bake(mockRenderer, {} as never);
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
      "vStaticWorldNormal = normalize(mat3(modelMatrix) * staticWn + vec3(0.0, 1e-6, 0.0));",
    );
    expect(shader.fragmentShader).toContain("float unpackStaticShadowDepth(const in vec4 v)");
    expect(shader.fragmentShader).toContain(
      "float sampleStaticShadow(vec3 worldPos, vec3 worldNorm)",
    );
    expect(shader.fragmentShader).toContain("unpackStaticShadowDepth(texture2D(uStaticShadowMap");
    expect(shader.fragmentShader).toContain("vec2 f = fract(texelPos);");
    expect(shader.fragmentShader).toContain("mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y)");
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
});
