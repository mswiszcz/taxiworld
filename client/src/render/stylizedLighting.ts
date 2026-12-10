import { ShaderChunk, type Material } from "three";

const DIRECT_DOT_NL = "float dotNL = saturate( dot( geometryNormal, directLight.direction ) );";

/** Enables a sky-weighted grazing Fresnel rim on `MeshStandardMaterial`. */
export function withHeroRim<T extends Material>(material: T): T {
  material.defines = { ...material.defines, USE_HERO_RIM: "" };
  return material;
}

/** Enables soft half-Lambert wrap lighting in `RE_Direct_Physical`. */
export function withStylizedWrap<T extends Material>(material: T): T {
  material.defines = { ...material.defines, USE_STYLIZED_WRAP: "" };
  return material;
}

/** Patches `RE_Direct_Physical` with an opt-in wrap-lighting `dotNL` branch. */
export function stylizedWrapBrdf(chunk: string): string {
  if (!chunk.includes(DIRECT_DOT_NL)) {
    throw new Error("Physical lighting chunk no longer computes dotNL as stylizedLighting expects");
  }
  return chunk.replace(
    DIRECT_DOT_NL,
    `#ifdef USE_STYLIZED_WRAP
\tfloat dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + 0.32 ) / 1.32 );
#else
\t${DIRECT_DOT_NL}
#endif`,
  );
}

/** Appends warm-cool shadow hue shift, terminator warmth, and opt-in hero rim to `aomap_fragment`. */
export function stylizedShadeChunk(chunk: string): string {
  return `${chunk}
#ifdef STANDARD
\t{
\t\tconst vec3 styleLuma = vec3( 0.2126, 0.7152, 0.0722 );
\t\tfloat albedoLuma = max( dot( material.diffuseColor, styleLuma ), 0.015 );
\t\tfloat directLuma = dot( reflectedLight.directDiffuse, styleLuma );
\t\tfloat litRatio = saturate( directLuma / ( albedoLuma * 0.55 ) );
\t\tfloat inShadow = 1.0 - smoothstep( 0.04, 0.52, litRatio );
\t\treflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), vec3( 0.95, 0.96, 1.05 ), inShadow * 0.35 );
\t\tfloat terminator = smoothstep( 0.03, 0.26, litRatio ) * ( 1.0 - smoothstep( 0.26, 0.72, litRatio ) );
\t\treflectedLight.directDiffuse *= mix( vec3( 1.0 ), vec3( 1.10, 0.99, 0.84 ), terminator * 0.50 );
\t\t#ifdef USE_HERO_RIM
\t\t\tfloat heroNdotV = saturate( dot( geometryNormal, geometryViewDir ) );
\t\t\tfloat heroUp = saturate( transformNormalByInverseViewMatrix( geometryNormal, viewMatrix ).y * 0.5 + 0.5 );
\t\t\tfloat heroRim = pow( 1.0 - heroNdotV, 3.0 ) * mix( 0.25, 1.0, heroUp );
\t\t\treflectedLight.indirectSpecular += vec3( 0.65, 0.82, 1.0 ) * heroRim * 0.22;
\t\t#endif
\t}
#endif`;
}

ShaderChunk.lights_physical_pars_fragment = stylizedWrapBrdf(
  ShaderChunk.lights_physical_pars_fragment,
);
ShaderChunk.aomap_fragment = stylizedShadeChunk(ShaderChunk.aomap_fragment);
