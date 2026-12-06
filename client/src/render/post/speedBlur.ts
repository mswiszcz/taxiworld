import { OutputShader } from "three/examples/jsm/shaders/OutputShader.js";
import type { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export const BLUR_FROM_SHARE = 0.7;
const BLUR_FULL_SHARE = 1;
const UNTOUCHED_CENTRE = 0.4;
const TAPS = 6;
const REACH = 0.12;

const SAMPLE = "gl_FragColor = texture2D( tDiffuse, vUv );";

const BLURRED_SAMPLE = /* glsl */ `
	gl_FragColor = texture2D( tDiffuse, vUv );
	if ( speedBlur > 0.0 ) {
		vec2 fromCentre = vUv - 0.5;
		float edge = smoothstep( ${UNTOUCHED_CENTRE.toFixed(2)}, 1.0, length( fromCentre ) * 1.4142 );
		vec2 stride = fromCentre * edge * speedBlur * ${REACH.toFixed(2)} / ${(TAPS - 1).toFixed(1)};
		vec4 sum = gl_FragColor;
		for ( int tap = 1; tap < ${TAPS}; tap ++ ) {
			sum += texture2D( tDiffuse, vUv - stride * float( tap ) );
		}
		gl_FragColor = sum / ${TAPS.toFixed(1)};
	}
`;

export function speedBlurStrength(speedShare: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  const t = Math.min(
    1,
    Math.max(0, (speedShare - BLUR_FROM_SHARE) / (BLUR_FULL_SHARE - BLUR_FROM_SHARE)),
  );
  return t * t * (3 - 2 * t);
}

export function foldSpeedBlur(pass: OutputPass): void {
  if (!OutputShader.fragmentShader.includes(SAMPLE)) {
    throw new Error("OutputShader no longer samples the scene the way the speed blur expects");
  }
  pass.uniforms.speedBlur = { value: 0 };
  pass.material.fragmentShader = OutputShader.fragmentShader
    .replace(SAMPLE, BLURRED_SAMPLE)
    .replace("uniform sampler2D tDiffuse;", "uniform sampler2D tDiffuse;\nuniform float speedBlur;");
}
