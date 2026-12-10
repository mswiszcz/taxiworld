import {
  BoxGeometry,
  BufferAttribute,
  Color,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  ShaderChunk,
  type BufferGeometry,
  type Object3D,
  type Texture,
} from "three";
import { bakedAo, withVertexAo } from "../vertexAo.ts";
import { withHeroRim } from "../stylizedLighting.ts";
import { REFLECTION, reflectSky } from "./parts.ts";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const BRAKE_LAMP = "light_brake";
const BRAKE_BOOST = 3.4;
const WHEEL_NODE = /_wheel_/;

export function createTintMaterial(map?: Texture): MeshStandardMaterial {
  const material = withHeroRim(
    withVertexAo(
      reflectSky(
        new MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.6,
          flatShading: true,
        }),
        REFLECTION.baked,
      ),
    ),
  );
  material.map = map ?? null;
  material.customProgramCacheKey = () => "vehicle-tint";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float tint;\nattribute vec2 glow;\nattribute float brake;\nattribute float wheel;\nvarying float vGlow;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ntransformed *= 1.0 - wheel * step(1.5, brake);",
      )
      .replace(
        "#include <color_vertex>",
        `${ShaderChunk.color_vertex.replace(
          "vColor.rgb *= instanceColor.rgb;",
          "vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, tint);",
        )}
      vGlow = glow.x + glow.y * mod(brake, 2.0);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vGlow;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;",
      );
  };
  return material;
}

export const tintMaterial = createTintMaterial();

function glowOf(material: MeshStandardMaterial, color: Color): [number, number] {
  const emission =
    material.emissiveIntensity *
    Math.max(material.emissive.r, material.emissive.g, material.emissive.b);
  const albedo = Math.max(color.r, color.g, color.b);
  return [albedo > 0 ? emission / albedo : 0, material.name === BRAKE_LAMP ? BRAKE_BOOST : 0];
}

function tinted(name: string): boolean {
  return name.startsWith("paint");
}

function onWheel(object: Object3D, root: Object3D): boolean {
  for (let node: Object3D | null = object; node && node !== root; node = node.parent) {
    if (WHEEL_NODE.test(node.name)) return true;
  }
  return false;
}

type StandardMesh = Mesh<BufferGeometry, MeshStandardMaterial>;

function isStandardMesh(object: Object3D): object is StandardMesh {
  return object instanceof Mesh && object.material instanceof MeshStandardMaterial;
}

export function bakeTinted(
  root: Object3D,
  swap: (name: string) => MeshStandardMaterial | undefined = () => undefined,
): BufferGeometry {
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const matrix = new Matrix4();
  const parts: BufferGeometry[] = [];
  const color = new Color();
  const meshes: StandardMesh[] = [];
  root.traverse((object) => {
    if (isStandardMesh(object)) meshes.push(object);
  });
  const keep = meshes.every((mesh) => mesh.geometry.hasAttribute("uv"))
    ? ["position", "uv"]
    : ["position"];
  for (const object of meshes) {
    const material = swap(object.material.name) ?? object.material;
    const geometry = object.geometry.clone();
    geometry.applyMatrix4(matrix.multiplyMatrices(toRoot, object.matrixWorld));
    const ao = bakedAo(geometry);
    for (const name of Object.keys(geometry.attributes)) {
      if (!keep.includes(name)) geometry.deleteAttribute(name);
    }
    const tint = tinted(material.name) ? 1 : 0;
    color.set(tint ? "#ffffff" : material.color);
    const count = geometry.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    const glows = new Float32Array(count * 2);
    const lamp = glowOf(material, color);
    for (let i = 0; i < glows.length; i += 2) glows.set(lamp, i);
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    geometry.setAttribute("tint", new BufferAttribute(new Float32Array(count).fill(tint), 1));
    geometry.setAttribute("glow", new BufferAttribute(glows, 2));
    geometry.setAttribute("ao", ao);
    const wheel = onWheel(object, root) ? 1 : 0;
    geometry.setAttribute("wheel", new BufferAttribute(new Float32Array(count).fill(wheel), 1));
    parts.push(geometry);
  }
  const merged = parts.length > 0 ? mergeGeometries(parts, false) : null;
  for (const part of parts) part.dispose();
  return merged ?? standIn();
}

function standIn(): BufferGeometry {
  const box = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const count = box.getAttribute("position").count;
  box.deleteAttribute("normal");
  box.deleteAttribute("uv");
  box.setAttribute("color", new BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  box.setAttribute("tint", new BufferAttribute(new Float32Array(count).fill(1), 1));
  box.setAttribute("glow", new BufferAttribute(new Float32Array(count * 2), 2));
  box.setAttribute("ao", new BufferAttribute(new Float32Array(count).fill(1), 1));
  box.setAttribute("wheel", new BufferAttribute(new Float32Array(count), 1));
  return box;
}
