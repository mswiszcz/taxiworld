import { Color, ShaderChunk, SRGBColorSpace } from "three";
import type { PostLevel } from "./quality.ts";
import { FAR_BEYOND_FOG } from "./sky.ts";
import { gradedToneMapped } from "./toneCurve.ts";

const FOG_MIX = "gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );";
const THREE_FOG = ShaderChunk.fog_fragment;
const CLIP_FADE = 60;
const WALL_HAZE: Record<PostLevel, number> = { full: 0.85, off: 0.92 };
const AERIAL = { color: "#B4CCF2", near: 150, far: 650, strength: 0.32 } as const;

let wallHazeNow = WALL_HAZE.full;

export type Rgb = readonly [number, number, number];

export function aerialTint(post: PostLevel): Rgb {
  const linear = new Color(AERIAL.color);
  if (post === "full") return [linear.r, linear.g, linear.b];
  const { r, g, b } = gradedToneMapped(linear).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
  return [r, g, b];
}

export function wallHazedFog(chunk: string, haze: number, aerial: Rgb): string {
  if (!chunk.includes(FOG_MIX)) {
    throw new Error("Fog chunk no longer mixes in the fog colour this patch expects");
  }
  return chunk.replace(
    FOG_MIX,
    `vec3 fogTint = fogColor;
    #if defined( STANDARD ) || defined( PHONG ) || defined( LAMBERT ) || defined( TOON )
      float fogFlat = abs( dot( normal, normalize( viewMatrix[ 1 ].xyz ) ) );
      #ifndef FOG_EXP2
        fogFlat = max( fogFlat, smoothstep( fogFar + ${(FAR_BEYOND_FOG - CLIP_FADE).toFixed(1)}, fogFar + ${FAR_BEYOND_FOG.toFixed(1)}, vFogDepth ) );
      #endif
      fogTint *= mix( ${haze.toFixed(3)}, 1.0, fogFlat );
      float aerial = ${AERIAL.strength.toFixed(3)} * smoothstep( ${AERIAL.near.toFixed(1)}, ${AERIAL.far.toFixed(1)}, vFogDepth );
      aerial *= 1.0 - saturate( max( totalEmissiveRadiance.r, max( totalEmissiveRadiance.g, totalEmissiveRadiance.b ) ) );
      gl_FragColor.rgb = mix( gl_FragColor.rgb, vec3( ${aerial.map((value) => value.toFixed(4)).join(", ")} ), aerial );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );`,
  );
}

export function hazeWalls(post: PostLevel): void {
  wallHazeNow = WALL_HAZE[post];
  ShaderChunk.fog_fragment = wallHazedFog(THREE_FOG, wallHazeNow, aerialTint(post));
}

export function wallHaze(): number {
  return wallHazeNow;
}

hazeWalls("full");
