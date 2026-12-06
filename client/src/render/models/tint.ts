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
} from "three";
import { bakedAo, withVertexAo } from "../vertexAo.ts";
import { REFLECTION, reflectSky } from "./parts.ts";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const BRAKE_LAMP = "light_brake";
const BRAKE_BOOST = 3.4;

export const tintMaterial = withVertexAo(
  reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.6,
      flatShading: true,
    }),
    REFLECTION.baked,
  ),
);
tintMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nattribute float tint;\nattribute vec2 glow;\nattribute float brake;\nvarying float vGlow;",
    )
    .replace(
      "#include <color_vertex>",
      `${ShaderChunk.color_vertex.replace(
        "vColor.rgb *= instanceColor.rgb;",
        "vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, tint);",
      )}
      vGlow = glow.x + glow.y * brake;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vGlow;")
    .replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;",
    );
};

function glowOf(material: MeshStandardMaterial, color: Color): [number, number] {
  const emission =
    material.emissiveIntensity *
    Math.max(material.emissive.r, material.emissive.g, material.emissive.b);
  const albedo = Math.max(color.r, color.g, color.b);
  return [albedo > 0 ? emission / albedo : 0, material.name === BRAKE_LAMP ? BRAKE_BOOST : 0];
}

function tinted(name: string): boolean {
  return name === "shirt" || name.startsWith("paint");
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
  root.traverse((object) => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const material = swap(object.material.name) ?? object.material;
    const geometry = (object.geometry as BufferGeometry).clone();
    geometry.applyMatrix4(matrix.multiplyMatrices(toRoot, object.matrixWorld));
    const ao = bakedAo(geometry);
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== "position") geometry.deleteAttribute(name);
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
    parts.push(geometry);
  });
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
  return box;
}
