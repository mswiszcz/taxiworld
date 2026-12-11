import {
  AdditiveBlending,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
} from "three";

const CAPACITY = 12;
const KIND_STAR = 0;
const KIND_SLASH = 1;
const KIND_HALO = 2;

const VERTEX_SHADER = /* glsl */ `
attribute vec3 aAxis;
attribute vec2 aSize;
attribute vec3 aColor;
attribute vec4 aMeta;

varying vec2 vUv;
varying vec3 vColor;
varying vec4 vMeta;

void main() {
  vUv = uv;
  vColor = aColor;
  vMeta = aMeta;

  vec3 worldCenter = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
  if (abs(aMeta.y - 1.0) < 0.5) {
    vec3 axis = normalize(aAxis);
    vec3 toEye = cameraPosition - worldCenter;
    vec3 side = cross(axis, toEye);
    float sideLen = length(side);
    side = sideLen > 1e-4 ? side / sideLen : vec3(0.0, 1.0, 0.0);
    vec3 worldPos = worldCenter + axis * (position.x * aSize.x) + side * (position.y * aSize.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  } else {
    vec2 spun = vec2(
      position.x * aAxis.x - position.y * aAxis.y,
      position.x * aAxis.y + position.y * aAxis.x
    ) * aSize;
    vec4 mvPos = viewMatrix * vec4(worldCenter, 1.0);
    mvPos.xy += spun;
    gl_Position = projectionMatrix * mvPos;
  }
}
`;

const FRAGMENT_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;
varying vec4 vMeta;

void main() {
  float age = vMeta.x;
  float kind = vMeta.y;
  float seed = vMeta.z;

  vec3 rgb = vColor;
  float alpha = 0.0;

  if (kind < 0.5) {
    vec2 p = (vUv - 0.5) * 2.0;
    float pop = smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.45, 1.0, age));
    p /= max(0.18, 0.55 + 0.55 * pop);
    float cross4 = pow(abs(p.x), 0.55) + pow(abs(p.y), 0.55);
    vec2 q = vec2(p.x - p.y, p.x + p.y) * 0.7071;
    float crossDiag = pow(abs(q.x), 0.62) + pow(abs(q.y), 0.62);
    float star = min(cross4, crossDiag * 1.25);
    float spikes = smoothstep(0.95, 0.25, star);
    float core = exp(-dot(p, p) * 7.5);
    float fade = (1.0 - smoothstep(0.35, 1.0, age)) * smoothstep(0.0, 0.08, age);
    rgb = mix(vColor * 1.6, vec3(2.8, 2.75, 2.5), clamp(core * 1.2, 0.0, 1.0));
    alpha = clamp((spikes * 0.85 + core * 0.95) * fade, 0.0, 1.0);
  } else if (kind < 1.5) {
    float curve = sin(vUv.x * 3.14159265) * 0.16 * (seed > 0.5 ? 1.0 : -1.0);
    float head = smoothstep(0.0, 0.35, age) * 1.15;
    float tail = smoothstep(0.22, 1.0, age) * 1.05;
    float s = (vUv.x - tail) / max(0.02, head - tail);
    if (s <= 0.0 || s >= 1.0) discard;
    float profile = sin(s * 3.14159265);
    float edge = abs((vUv.y - 0.5 - curve) * 2.0) / max(0.08, profile);
    if (edge > 1.0) discard;
    float blade = pow(1.0 - edge, 1.25);
    float core = pow(clamp(1.0 - edge * 2.1, 0.0, 1.0), 1.8);
    float fade = 1.0 - smoothstep(0.55, 1.0, age);
    rgb = mix(vColor * 1.5, vec3(2.5, 2.45, 2.2), core);
    alpha = clamp((blade * 0.78 + core * 0.7) * fade, 0.0, 1.0);
  } else {
    vec2 p = (vUv - 0.5) * 2.0;
    float expand = 0.45 + 0.55 * smoothstep(0.0, 0.7, age);
    float r = length(p) / expand;
    float ring = exp(-pow((r - 0.62) * 5.2, 2.0));
    float glint = smoothstep(0.85, 0.15, pow(abs(p.x), 0.65) + pow(abs(p.y), 0.65));
    float fade = (1.0 - smoothstep(0.25, 1.0, age)) * smoothstep(0.0, 0.1, age);
    rgb = mix(vColor * 1.5, vec3(2.2, 2.2, 2.2), glint * 0.65);
    alpha = clamp((ring * 0.85 + glint * 0.55) * fade, 0.0, 1.0);
  }

  if (alpha <= 0.01) discard;
  gl_FragColor = vec4(rgb, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class ActionFlashes {
  readonly mesh: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly kinds: Uint8Array;
  private readonly seeds: Float32Array;
  private readonly angles: Float32Array;
  private readonly spins: Float32Array;

  private readonly axisArray: Float32Array;
  private readonly sizeArray: Float32Array;
  private readonly colorArray: Float32Array;
  private readonly metaArray: Float32Array;

  private readonly axisAttr: InstancedBufferAttribute;
  private readonly sizeAttr: InstancedBufferAttribute;
  private readonly colorAttr: InstancedBufferAttribute;
  private readonly metaAttr: InstancedBufferAttribute;

  private readonly matrix = new Matrix4();
  private readonly tempColor = new Color();
  private alive = 0;

  constructor(
    private readonly random: () => number,
    private readonly reducedMotion: boolean,
    private readonly capacity = CAPACITY,
  ) {
    this.px = new Float32Array(capacity);
    this.py = new Float32Array(capacity);
    this.pz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity).fill(0.2);
    this.kinds = new Uint8Array(capacity);
    this.seeds = new Float32Array(capacity);
    this.angles = new Float32Array(capacity);
    this.spins = new Float32Array(capacity);

    this.axisArray = new Float32Array(capacity * 3);
    this.sizeArray = new Float32Array(capacity * 2);
    this.colorArray = new Float32Array(capacity * 3);
    this.metaArray = new Float32Array(capacity * 4);

    this.axisAttr = new InstancedBufferAttribute(this.axisArray, 3).setUsage(DynamicDrawUsage);
    this.sizeAttr = new InstancedBufferAttribute(this.sizeArray, 2).setUsage(DynamicDrawUsage);
    this.colorAttr = new InstancedBufferAttribute(this.colorArray, 3).setUsage(DynamicDrawUsage);
    this.metaAttr = new InstancedBufferAttribute(this.metaArray, 4).setUsage(DynamicDrawUsage);

    const geometry = new PlaneGeometry(1, 1);
    geometry.setAttribute("aAxis", this.axisAttr);
    geometry.setAttribute("aSize", this.sizeAttr);
    geometry.setAttribute("aColor", this.colorAttr);
    geometry.setAttribute("aMeta", this.metaAttr);

    const material = new ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      fog: false,
      toneMapped: true,
    });

    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    this.mesh.count = 0;
  }

  get count(): number {
    return this.alive;
  }

  emitStar(x: number, y: number, z: number, color: string, size: number, life = 0.17): void {
    const slot = this.alloc(x, y, z, color, life, KIND_STAR);
    const szIdx = slot * 2;
    const dim = this.reducedMotion ? size * 0.75 : size;
    this.sizeArray[szIdx] = dim;
    this.sizeArray[szIdx + 1] = dim;
    this.angles[slot] = this.random() * Math.PI * 2;
    this.spins[slot] = this.reducedMotion ? 0 : (this.random() - 0.5) * 6;
    this.writeSlot(slot);
    this.syncMesh();
  }

  emitSlash(
    x: number,
    y: number,
    z: number,
    heading: number,
    color: string,
    length = 4.2,
    width = 0.55,
    life = 0.24,
  ): void {
    const slot = this.alloc(x, y, z, color, life, KIND_SLASH);
    const axIdx = slot * 3;
    this.axisArray[axIdx] = Math.cos(heading);
    this.axisArray[axIdx + 1] = 0;
    this.axisArray[axIdx + 2] = -Math.sin(heading);
    const szIdx = slot * 2;
    this.sizeArray[szIdx] = length;
    this.sizeArray[szIdx + 1] = width;
    this.writeSlot(slot);
    this.syncMesh();
  }

  emitHalo(x: number, y: number, z: number, color: string, size = 2.6, life = 0.18): void {
    const slot = this.alloc(x, y, z, color, life, KIND_HALO);
    const szIdx = slot * 2;
    const dim = this.reducedMotion ? size * 0.8 : size;
    this.sizeArray[szIdx] = dim;
    this.sizeArray[szIdx + 1] = dim;
    this.angles[slot] = this.random() * Math.PI * 2;
    this.spins[slot] = this.reducedMotion ? 0 : (this.random() - 0.5) * 4;
    this.writeSlot(slot);
    this.syncMesh();
  }

  update(dt: number): void {
    if (this.alive === 0) return;
    let i = 0;
    while (i < this.alive) {
      const remaining = this.life[i]! - dt;
      if (remaining <= 0) {
        this.remove(i);
        continue;
      }
      this.life[i] = remaining;
      if (this.kinds[i] !== KIND_SLASH) {
        this.angles[i]! += this.spins[i]! * dt;
      }
      this.writeSlot(i);
      i++;
    }
    this.syncMesh();
  }

  expire(): void {
    this.alive = 0;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }

  private alloc(
    x: number,
    y: number,
    z: number,
    color: string,
    life: number,
    kind: number,
  ): number {
    const slot = this.alive < this.capacity ? this.alive++ : this.shortestLived();
    this.px[slot] = x;
    this.py[slot] = z;
    this.pz[slot] = -y;
    const duration = this.reducedMotion ? Math.min(life, 0.14) : life;
    this.life[slot] = duration;
    this.maxLife[slot] = duration;
    this.kinds[slot] = kind;
    this.seeds[slot] = this.random();
    this.tempColor.set(color);
    const cIdx = slot * 3;
    this.colorArray[cIdx] = this.tempColor.r;
    this.colorArray[cIdx + 1] = this.tempColor.g;
    this.colorArray[cIdx + 2] = this.tempColor.b;
    return slot;
  }

  private writeSlot(slot: number): void {
    const e = this.matrix.elements;
    e[0] = 1;
    e[1] = 0;
    e[2] = 0;
    e[3] = 0;
    e[4] = 0;
    e[5] = 1;
    e[6] = 0;
    e[7] = 0;
    e[8] = 0;
    e[9] = 0;
    e[10] = 1;
    e[11] = 0;
    e[12] = this.px[slot]!;
    e[13] = this.py[slot]!;
    e[14] = this.pz[slot]!;
    e[15] = 1;
    this.mesh.setMatrixAt(slot, this.matrix);

    const kind = this.kinds[slot]!;
    if (kind !== KIND_SLASH) {
      const axIdx = slot * 3;
      const angle = this.angles[slot]!;
      this.axisArray[axIdx] = Math.cos(angle);
      this.axisArray[axIdx + 1] = Math.sin(angle);
      this.axisArray[axIdx + 2] = 0;
    }

    const age = Math.min(1, Math.max(0, 1 - this.life[slot]! / this.maxLife[slot]!));
    const mIdx = slot * 4;
    this.metaArray[mIdx] = age;
    this.metaArray[mIdx + 1] = kind;
    this.metaArray[mIdx + 2] = this.seeds[slot]!;
    this.metaArray[mIdx + 3] = 0;
  }

  private syncMesh(): void {
    this.mesh.count = this.alive;
    this.mesh.visible = this.alive > 0;
    if (this.alive === 0) return;
    this.upload(this.mesh.instanceMatrix, 16);
    this.upload(this.axisAttr, 3);
    this.upload(this.sizeAttr, 2);
    this.upload(this.colorAttr, 3);
    this.upload(this.metaAttr, 4);
  }

  private shortestLived(): number {
    let shortest = 0;
    for (let i = 1; i < this.alive; i++) {
      if (this.life[i]! < this.life[shortest]!) shortest = i;
    }
    return shortest;
  }

  private remove(index: number): void {
    const last = --this.alive;
    if (index === last) return;
    this.px[index] = this.px[last]!;
    this.py[index] = this.py[last]!;
    this.pz[index] = this.pz[last]!;
    this.life[index] = this.life[last]!;
    this.maxLife[index] = this.maxLife[last]!;
    this.kinds[index] = this.kinds[last]!;
    this.seeds[index] = this.seeds[last]!;
    this.angles[index] = this.angles[last]!;
    this.spins[index] = this.spins[last]!;
    this.axisArray.copyWithin(index * 3, last * 3, last * 3 + 3);
    this.sizeArray.copyWithin(index * 2, last * 2, last * 2 + 2);
    this.colorArray.copyWithin(index * 3, last * 3, last * 3 + 3);
    this.metaArray.copyWithin(index * 4, last * 4, last * 4 + 4);
  }

  private upload(attr: InstancedBufferAttribute, itemSize: number): void {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, this.alive * itemSize);
    attr.needsUpdate = true;
  }
}
