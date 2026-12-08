import { OutputShader } from "three/examples/jsm/shaders/OutputShader.js";
import type { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

const BLUR_FROM_SHARE = 0.7;
const BLUR_FULL_SHARE = 1;
const UNTOUCHED_CENTRE = 0.4;
const TAPS = 6;
const REACH = 0.06;
const BOOST_BLUR_FLOOR = 0.35;
const RISE_PER_SECOND = 5;
const FALL_PER_SECOND = 1;
const GRADE_FULL_REACH = 0.85;
const SATURATION_LIFT = 0.5;
const TINT = [0.6, 0.9, 1.5] as const;

const UNIFORM_ANCHOR = "uniform sampler2D tDiffuse;";
const SAMPLE = "gl_FragColor = texture2D( tDiffuse, vUv );";

const GRADED_SAMPLE = /* glsl */ `
	gl_FragColor = texture2D( tDiffuse, vUv );
	if ( speedBlur > 0.0 || boostGrade > 0.0 ) {
		vec2 fromCentre = vUv - 0.5;
		float edge = smoothstep( ${UNTOUCHED_CENTRE.toFixed(2)}, 1.0, length( fromCentre ) * 1.4142 );
		if ( speedBlur > 0.0 && edge > 0.001 ) {
			vec2 stride = fromCentre * edge * speedBlur * ${REACH.toFixed(2)} / ${TAPS.toFixed(1)};
			float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
			vec4 sum = vec4( 0.0 );
			for ( int tap = 0; tap < ${TAPS}; tap ++ ) {
				sum += texture2D( tDiffuse, vUv - stride * ( float( tap ) + grain ) );
			}
			gl_FragColor = sum / ${TAPS.toFixed(1)};
		}
		if ( boostGrade > 0.0 ) {
			float weight = smoothstep( ${UNTOUCHED_CENTRE.toFixed(2)}, ${GRADE_FULL_REACH.toFixed(2)}, length( fromCentre ) * 1.4142 ) * boostGrade;
			float luma = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
			gl_FragColor.rgb = max( vec3( 0.0 ), mix( vec3( luma ), gl_FragColor.rgb, 1.0 + ${SATURATION_LIFT.toFixed(2)} * weight ) );
			gl_FragColor.rgb *= mix( vec3( 1.0 ), vec3( ${TINT.map((c) => c.toFixed(2)).join(", ")} ), weight );
		}
	}
`;

export function speedBlurStrength(
  speedShare: number,
  reducedMotion: boolean,
  boostGrade = 0,
): number {
  if (reducedMotion) return 0;
  const t = Math.min(
    1,
    Math.max(0, (speedShare - BLUR_FROM_SHARE) / (BLUR_FULL_SHARE - BLUR_FROM_SHARE)),
  );
  return Math.max(t * t * (3 - 2 * t), BOOST_BLUR_FLOOR * boostGrade);
}

export class BoostGrade {
  value = 0;

  update(boost: boolean, dt: number, reducedMotion: boolean): number {
    if (reducedMotion) {
      this.value = 0;
      return 0;
    }
    const target = boost ? 1 : 0;
    const step = (target > this.value ? RISE_PER_SECOND : FALL_PER_SECOND) * dt;
    this.value =
      this.value < target
        ? Math.min(target, this.value + step)
        : Math.max(target, this.value - step);
    return this.value;
  }
}

export class SpeedFeel {
  blur = 0;
  grade = 0;
  private readonly boost = new BoostGrade();

  update(speedShare: number, boost: boolean, dt: number, reducedMotion: boolean): void {
    this.grade = this.boost.update(boost, dt, reducedMotion);
    this.blur = speedBlurStrength(speedShare, reducedMotion, this.grade);
  }
}

export function patchOutputShader(source: string): string {
  if (!source.includes(SAMPLE) || !source.includes(UNIFORM_ANCHOR)) {
    throw new Error("OutputShader no longer matches the anchors the speed blur patches");
  }
  return source
    .replace(SAMPLE, GRADED_SAMPLE)
    .replace(
      UNIFORM_ANCHOR,
      `${UNIFORM_ANCHOR}\nuniform float speedBlur;\nuniform float boostGrade;`,
    );
}

export function foldSpeedBlur(pass: OutputPass): void {
  pass.uniforms.speedBlur = { value: 0 };
  pass.uniforms.boostGrade = { value: 0 };
  pass.material.fragmentShader = patchOutputShader(OutputShader.fragmentShader);
}
