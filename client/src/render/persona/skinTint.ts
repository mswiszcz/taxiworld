import { Color, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from "three";

const MAP = "#include <map_fragment>";
const COMMON = "#include <common>";
const TWO_TINTS = `#ifdef USE_MAP
	vec4 skinTexel = texture2D( map, vMapUv );
	diffuseColor.rgb = skinTexel.r * mix( diffuseColor.rgb, secondTint, skinTexel.g );
#endif`;

/**
 * Makes a material read its map as a painted skin: red is the shade and green the share of the
 * second colour, so a texel draws as shade × mix(the material's colour, `second`, share).
 */
export function tintTwice(material: MeshStandardMaterial, second: string): void {
  const secondTint = { value: new Color(second) };
  material.customProgramCacheKey = () => "skin-two-tints";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    if (!shader.fragmentShader.includes(MAP) || !shader.fragmentShader.includes(COMMON)) {
      throw new Error("MeshStandardMaterial no longer matches the anchors the skin tint uses");
    }
    shader.uniforms.secondTint = secondTint;
    shader.fragmentShader = shader.fragmentShader
      .replace(COMMON, `${COMMON}\nuniform vec3 secondTint;`)
      .replace(MAP, TWO_TINTS);
  };
}
