import { ShaderChunk } from "three";
import type { PostLevel } from "./quality.ts";
import { FAR_BEYOND_FOG } from "./sky.ts";

const FOG_MIX = "gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );";
const THREE_FOG = ShaderChunk.fog_fragment;
const CLIP_FADE = 60;
const WALL_HAZE: Record<PostLevel, number> = { full: 0.85, light: 0.85, off: 0.92 };
let wallHazeNow = WALL_HAZE.full;

export function wallHazedFog(chunk: string, haze: number): string {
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
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );`,
  );
}

export function hazeWalls(post: PostLevel): void {
  wallHazeNow = WALL_HAZE[post];
  ShaderChunk.fog_fragment = wallHazedFog(THREE_FOG, wallHazeNow);
}

export function wallHaze(): number {
  return wallHazeNow;
}

hazeWalls("full");
