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
    .replace("#include <common>", "#include <common>\nattribute float tint;")
    .replace(
      "#include <color_vertex>",
      `${ShaderChunk.color_vertex.replace(
        "vColor.rgb *= instanceColor.rgb;",
        "vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, tint);",
      )}`,
    );
};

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
    color.add(material.emissive.clone().multiplyScalar(material.emissiveIntensity * 0.5));
    const count = geometry.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    geometry.setAttribute("tint", new BufferAttribute(new Float32Array(count).fill(tint), 1));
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
  box.setAttribute("ao", new BufferAttribute(new Float32Array(count).fill(1), 1));
  return box;
}
