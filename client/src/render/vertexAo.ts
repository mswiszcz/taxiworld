import { BufferAttribute, ShaderChunk, type BufferGeometry, type Material } from "three";

const AO_BEGIN = "#ifdef USE_AOMAP";
const AO_READ =
  "float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;";
const BAKED_ATTRIBUTE = "_ao";

export function guardedAoMap(chunk: string): string {
  if (!chunk.includes(AO_BEGIN) || !chunk.includes(AO_READ)) {
    throw new Error("Ambient-occlusion chunk no longer reads the map this patch expects");
  }
  return chunk.replace(AO_BEGIN, "#if defined( USE_AOMAP ) || defined( USE_VERTEX_AO )").replace(
    AO_READ,
    `#ifdef USE_VERTEX_AO
      float ambientOcclusion = vAo;
    #else
      ${AO_READ}
    #endif`,
  );
}

function whenVertexAo(code: string): string {
  return `\n#ifdef USE_VERTEX_AO\n${code}\n#endif\n`;
}

ShaderChunk.color_pars_vertex += whenVertexAo("attribute float ao;\nvarying float vAo;");
ShaderChunk.color_vertex += whenVertexAo("vAo = ao;");
ShaderChunk.color_pars_fragment += whenVertexAo("varying float vAo;");
ShaderChunk.aomap_fragment = guardedAoMap(ShaderChunk.aomap_fragment);

export function withVertexAo<T extends Material>(material: T): T {
  material.defines = { ...material.defines, USE_VERTEX_AO: "" };
  return material;
}

export function bakedAo(geometry: BufferGeometry): BufferAttribute {
  const baked = geometry.getAttribute(BAKED_ATTRIBUTE);
  if (baked)
    return new BufferAttribute(
      Float32Array.from({ length: baked.count }, (_, i) => baked.getX(i)),
      1,
    );
  return new BufferAttribute(new Float32Array(geometry.getAttribute("position").count).fill(1), 1);
}
