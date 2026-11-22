import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { OutputShader } from "three/examples/jsm/shaders/OutputShader.js";
import type { GradeSettings } from "./postSettings.ts";

const GRADE_FRAGMENT = OutputShader.fragmentShader
  .replace(
    "varying vec2 vUv;",
    `varying vec2 vUv;
    uniform float saturation;
    uniform float contrast;
    uniform float vignette;
    uniform float aspect;`,
  )
  .replace(
    /}\s*$/,
    `  vec3 graded = gl_FragColor.rgb;
      float luma = dot(graded, vec3(0.2126, 0.7152, 0.0722));
      graded = mix(vec3(luma), graded, saturation);
      graded = (graded - 0.5) * contrast + 0.5;
      vec2 offset = (vUv - 0.5) * vec2(aspect, 1.0);
      float edge = smoothstep(0.45, 1.05, length(offset) * 1.25);
      graded *= 1.0 - vignette * edge;
      gl_FragColor.rgb = clamp(graded, 0.0, 1.0);
    }`,
  );

export class GradePass extends OutputPass {
  constructor(grade: GradeSettings) {
    super();
    Object.assign(this.uniforms, {
      saturation: { value: grade.saturation },
      contrast: { value: grade.contrast },
      vignette: { value: grade.vignette },
      aspect: { value: 1 },
    });
    this.material.fragmentShader = GRADE_FRAGMENT;
    this.material.needsUpdate = true;
  }

  override setSize(width: number, height: number): void {
    this.uniforms.aspect!.value = width / Math.max(1, height);
  }
}
