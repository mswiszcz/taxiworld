import { Color, ShaderChunk, SRGBColorSpace } from "three";
import type { PostLevel } from "./quality.ts";
import { SUN_DIRECTION } from "./shadowSnap.ts";
import { FAR_BEYOND_FOG } from "./sky.ts";
import { gradedToneMapped, type Rgb } from "./toneCurve.ts";

const FOG_MIX = "gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );";
const THREE_FOG = ShaderChunk.fog_fragment;
const CLIP_FADE = 60;
const WALL_HAZE: Record<PostLevel, number> = { full: 0.85, off: 0.92 };
const AERIAL = { color: "#B4CCF2", near: 150, far: 650, strength: 0.32 } as const;
const MIE = { color: "#FFD8A8", power: 4, strength: 0.4 } as const;
const HEIGHT_FOG = { baseY: 8, falloff: 0.012, minFloor: 0.42 } as const;
const SUN_DIR_GLSL = `vec3(${SUN_DIRECTION.x.toFixed(6)}, ${SUN_DIRECTION.y.toFixed(6)}, ${SUN_DIRECTION.z.toFixed(6)})`;

let wallHazeNow = WALL_HAZE.full;

function linearOrGraded(hex: string, post: PostLevel): Rgb {
  const linear = new Color(hex);
  if (post === "full") return [linear.r, linear.g, linear.b];
  const { r, g, b } = gradedToneMapped(linear).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
  return [r, g, b];
}

export function aerialTint(post: PostLevel): Rgb {
  return linearOrGraded(AERIAL.color, post);
}

export function mieTint(post: PostLevel): Rgb {
  return linearOrGraded(MIE.color, post);
}

ShaderChunk.fog_pars_vertex = `${ShaderChunk.fog_pars_vertex}
#ifdef USE_FOG
  varying vec3 vFogWorldDelta;
  varying float vFogWorldY;
#endif`;

ShaderChunk.fog_vertex = `${ShaderChunk.fog_vertex}
#ifdef USE_FOG
  vFogWorldDelta = vec3(
    dot( viewMatrix[ 0 ].xyz, mvPosition.xyz ),
    dot( viewMatrix[ 1 ].xyz, mvPosition.xyz ),
    dot( viewMatrix[ 2 ].xyz, mvPosition.xyz )
  );
  vFogWorldY = cameraPosition.y + vFogWorldDelta.y;
#endif`;

ShaderChunk.fog_pars_fragment = `${ShaderChunk.fog_pars_fragment}
#ifdef USE_FOG
  varying vec3 vFogWorldDelta;
  varying float vFogWorldY;
#endif`;

export function wallHazedFog(chunk: string, haze: number, aerial: Rgb, mie: Rgb = aerial): string {
  if (!chunk.includes(FOG_MIX)) {
    throw new Error("Fog chunk no longer mixes in the fog colour this patch expects");
  }
  return chunk.replace(
    FOG_MIX,
    `vec3 fogTint = fogColor;
    float fogLuma = clamp( dot( fogColor, vec3( 0.25, 0.55, 0.20 ) ) / 0.56, 0.28, 1.0 );
    vec3 fogViewDir = normalize( vFogWorldDelta + vec3( 0.0, 0.0, 1e-5 ) );
    float fogMie = pow( max( dot( fogViewDir, normalize( ${SUN_DIR_GLSL} ) ), 0.0 ), ${MIE.power.toFixed(1)} ) * ${MIE.strength.toFixed(2)} * fogLuma;
    fogTint = mix( fogTint, vec3( ${mie.map((value) => value.toFixed(4)).join(", ")} ), fogMie );
    float fogHeight = exp( - max( vFogWorldY - ${HEIGHT_FOG.baseY.toFixed(1)}, 0.0 ) * ${HEIGHT_FOG.falloff.toFixed(4)} );
    #ifndef FOG_EXP2
      float fogClip = smoothstep( fogFar + ${(FAR_BEYOND_FOG - CLIP_FADE).toFixed(1)}, fogFar + ${FAR_BEYOND_FOG.toFixed(1)}, vFogDepth );
      fogFactor *= mix( mix( ${HEIGHT_FOG.minFloor.toFixed(2)}, 1.0, fogHeight ), 1.0, fogClip );
    #else
      fogFactor *= mix( ${HEIGHT_FOG.minFloor.toFixed(2)}, 1.0, fogHeight );
    #endif
    #if defined( STANDARD ) || defined( PHONG ) || defined( LAMBERT ) || defined( TOON )
      float fogFlat = abs( dot( normal, normalize( viewMatrix[ 1 ].xyz ) ) );
      #ifndef FOG_EXP2
        fogFlat = max( fogFlat, fogClip );
      #endif
      fogTint *= mix( ${haze.toFixed(3)}, 1.0, fogFlat );
      float aerial = ${AERIAL.strength.toFixed(3)} * smoothstep( ${AERIAL.near.toFixed(1)}, ${AERIAL.far.toFixed(1)}, vFogDepth );
      aerial *= 1.0 - saturate( max( totalEmissiveRadiance.r, max( totalEmissiveRadiance.g, totalEmissiveRadiance.b ) ) );
      gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( ${aerial.map((value) => value.toFixed(4)).join(", ")} ) * fogLuma, aerial );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );`,
  );
}

export function hazeWalls(post: PostLevel): void {
  wallHazeNow = WALL_HAZE[post];
  ShaderChunk.fog_fragment = wallHazedFog(THREE_FOG, wallHazeNow, aerialTint(post), mieTint(post));
}

export function wallHaze(): number {
  return wallHazeNow;
}

hazeWalls("full");
