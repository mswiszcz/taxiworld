import { ShaderChunk } from "three";

const FLAT_NORMAL = "vec3 normal = normalize( cross( fdx, fdy ) );";
const SMALLEST_CROSS_SQ = "1e-20";
const LARGEST_CROSS_SQ = "1e30";

export function guardedFlatNormal(chunk: string): string {
  if (!chunk.includes(FLAT_NORMAL)) {
    throw new Error("Flat-shading chunk no longer builds the normal this patch expects");
  }
  return chunk.replace(
    FLAT_NORMAL,
    `vec3 flatCross = cross( fdx, fdy );
    float flatCrossSq = dot( flatCross, flatCross );
    bool flatUsable = flatCrossSq > ${SMALLEST_CROSS_SQ} && flatCrossSq < ${LARGEST_CROSS_SQ};
    vec3 normal = flatUsable ? flatCross * inversesqrt( flatCrossSq ) : vec3( 0.0, 0.0, 1.0 );`,
  );
}

ShaderChunk.normal_fragment_begin = guardedFlatNormal(ShaderChunk.normal_fragment_begin);
