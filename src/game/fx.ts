// Visual effects: the scan traces (the heart of the game), the scan pulse, tracers, bolts and flashes.
import * as THREE from "three";
import type { Channel } from "./story";
import { heightAt, mulberry } from "./world";

const PALETTE: Record<Channel, [number, number, number][]> = {
  particles: [
    [1.0, 0.58, 0.16],
    [0.25, 0.85, 1.0],
    [1.0, 0.8, 0.45],
  ],
  scent: [
    [1.0, 0.2, 0.62],
    [0.62, 0.32, 1.0],
    [1.0, 0.78, 0.2],
    [0.2, 0.95, 0.75],
  ],
  heat: [
    [1.0, 0.25, 0.1],
    [1.0, 0.55, 0.1],
  ],
};

export const CHANNEL_HEX: Record<Channel, number> = {
  particles: 0xffb347,
  scent: 0xff4fa8,
  heat: 0xff5a2a,
};

export interface TraceDef {
  id: string;
  channel: Channel;
  /** 0 = minutes old and sharp, 1 = the deepest layer, faint and broken up */
  age: number;
  node: THREE.Vector3;
  clue?: string;
  flavor?: string;
  build: (b: TraceBuilder) => void;
}

export class TraceBuilder {
  pos: number[] = [];
  dir: number[] = [];
  par: number[] = [];
  col: number[] = [];
  private rnd: () => number;
  constructor(private channel: Channel, seed: number) {
    this.rnd = mulberry(seed);
  }
  private push(x: number, y: number, z: number, dx: number, dy: number, dz: number, speed: number, len: number, size: number) {
    const pal = PALETTE[this.channel];
    const c = pal[Math.floor(this.rnd() * pal.length)];
    this.pos.push(x, y, z);
    this.dir.push(dx, dy, dz);
    this.par.push(this.rnd(), speed, len, size);
    this.col.push(c[0], c[1], c[2]);
  }
  /** Particles flowing along a path on the ground. */
  trail(path: [number, number][], width: number, count: number, opts: { lift?: number; speed?: number; len?: number; size?: number } = {}) {
    const { lift = 0.9, speed = 0.18, len = 3, size = 1 } = opts;
    const segs: { ax: number; az: number; bx: number; bz: number; l: number }[] = [];
    let total = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const l = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
      segs.push({ ax: path[i][0], az: path[i][1], bx: path[i + 1][0], bz: path[i + 1][1], l });
      total += l;
    }
    for (let i = 0; i < count; i++) {
      let d = this.rnd() * total;
      let s = segs[0];
      for (const seg of segs) {
        s = seg;
        if (d <= seg.l) break;
        d -= seg.l;
      }
      const t = d / s.l;
      const tx = (s.bx - s.ax) / s.l, tz = (s.bz - s.az) / s.l;
      const off = (this.rnd() + this.rnd() - 1) * width;
      const x = s.ax + (s.bx - s.ax) * t - tz * off;
      const z = s.az + (s.bz - s.az) * t + tx * off;
      const y = heightAt(x, z) + 0.06 + Math.pow(this.rnd(), 2.2) * lift;
      this.push(x, y, z, tx, 0, tz, speed * (0.6 + this.rnd() * 0.8), len, size * (0.6 + this.rnd()));
    }
    return this;
  }
  /** Particles thrown outward from a point. */
  burst(cx: number, cy: number, cz: number, radius: number, count: number, opts: { up?: number; speed?: number; size?: number } = {}) {
    const { up = 0.3, speed = 0.22, size = 1.2 } = opts;
    for (let i = 0; i < count; i++) {
      const a = this.rnd() * Math.PI * 2;
      const e = (this.rnd() - 0.5 + up) * 1.4;
      const dx = Math.cos(a) * Math.cos(e), dy = Math.sin(e), dz = Math.sin(a) * Math.cos(e);
      const r0 = this.rnd() * radius * 0.2;
      this.push(cx + dx * r0, cy + dy * r0, cz + dz * r0, dx, dy, dz, speed * (0.5 + this.rnd()), radius * (0.5 + this.rnd() * 0.5), size * (0.6 + this.rnd()));
    }
    return this;
  }
  /** A slow swirling cloud, used for scent. */
  cloud(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, count: number, opts: { speed?: number; size?: number } = {}) {
    const { speed = 0.08, size = 1.8 } = opts;
    for (let i = 0; i < count; i++) {
      const a = this.rnd() * Math.PI * 2;
      const r = Math.sqrt(this.rnd());
      const x = cx + Math.cos(a) * r * rx, z = cz + Math.sin(a) * r * rz;
      const y = cy + (this.rnd() - 0.3) * ry;
      this.push(x, y, z, -Math.sin(a), 0.25 * (this.rnd() - 0.5), Math.cos(a), speed * (0.5 + this.rnd()), 1.6 + r * 2.5, size * (0.6 + this.rnd()));
    }
    return this;
  }
  /** A ribbon: a thin, dense, wavering trail that rises off the ground. */
  ribbon(path: [number, number][], height: number, count: number) {
    return this.trail(path, 0.35, count, { lift: height, speed: 0.1, len: 4, size: 1.5 });
  }
}

const traceVert = /* glsl */ `
  attribute vec3 aDir;
  attribute vec4 aPar; // phase, speed, length, size
  attribute vec3 aCol;
  uniform float uTime;
  uniform float uReveal;
  uniform float uAge;
  uniform float uScale;
  uniform vec3 uOrigin;
  uniform float uFront;
  varying vec3 vCol;
  varying float vA;
  void main() {
    float f = fract(uTime * aPar.y + aPar.x);
    vec3 p = position + aDir * f * aPar.z;
    p += vec3(sin(uTime * 0.7 + aPar.x * 20.0), cos(uTime * 0.9 + aPar.x * 31.0), sin(uTime * 0.5 + aPar.x * 17.0)) * 0.14;
    float a = sin(f * 3.14159);
    // old layers are fragmentary: whole patches are missing and the rest flickers
    float gap = fract(sin(floor(position.x * 0.3) * 12.9898 + floor(position.z * 0.3) * 78.233) * 43758.5453);
    a *= step(uAge * 0.55, gap);
    a *= mix(1.0, 0.45 + 0.55 * sin(uTime * 5.0 + aPar.x * 40.0), uAge);
    a *= mix(1.0, 0.6, uAge);
    // the pulse front sweeps outward and wakes the trace as it passes
    float d = distance(position, uOrigin);
    a *= 1.0 - smoothstep(uFront - 6.0, uFront, d);
    vA = a * uReveal;
    vCol = aCol;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vA *= smoothstep(0.8, 3.5, -mv.z);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aPar.w * uScale * 0.14 / max(-mv.z, 0.5), 1.5, 24.0);
  }
`;
const traceFrag = /* glsl */ `
  varying vec3 vCol;
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float core = smoothstep(0.5, 0.0, r);
    float a = core * core * vA;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol * (0.55 + core * 0.75) * a, a);
    #include <colorspace_fragment>
  }
`;

export class Trace {
  points: THREE.Points;
  marker: THREE.Mesh;
  reveal = 0;
  /** seconds of visibility left */
  timer = 0;
  recorded = false;
  private mat: THREE.ShaderMaterial;
  constructor(public def: TraceDef, seed: number) {
    const b = new TraceBuilder(def.channel, seed);
    def.build(b);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute("aDir", new THREE.Float32BufferAttribute(b.dir, 3));
    geo.setAttribute("aPar", new THREE.Float32BufferAttribute(b.par, 4));
    geo.setAttribute("aCol", new THREE.Float32BufferAttribute(b.col, 3));
    geo.computeBoundingSphere();
    if (geo.boundingSphere) geo.boundingSphere.radius += 8;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: traceVert,
      fragmentShader: traceFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: {
        uTime: { value: 0 },
        uReveal: { value: 0 },
        uAge: { value: def.age },
        uScale: { value: 800 },
        uOrigin: { value: new THREE.Vector3() },
        uFront: { value: 0 },
      },
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.visible = false;
    this.points.renderOrder = 5;

    this.marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32),
      new THREE.MeshBasicMaterial({ color: CHANNEL_HEX[def.channel], wireframe: true, transparent: true, opacity: 0 }),
    );
    this.marker.position.copy(def.node);
    this.marker.position.y = heightAt(def.node.x, def.node.z) + 1.5;
    this.marker.visible = false;
  }
  wake(origin: THREE.Vector3, duration: number) {
    this.timer = duration;
    this.mat.uniforms.uOrigin.value.copy(origin);
    this.mat.uniforms.uFront.value = 0;
    this.points.visible = true;
    this.marker.visible = !!(this.def.clue || this.def.flavor) && !this.recorded;
  }
  update(dt: number, t: number, scale: number) {
    if (!this.points.visible) return;
    this.timer -= dt;
    const target = this.timer > 0 ? 1 : 0;
    this.reveal += (target - this.reveal) * Math.min(1, dt * (target ? 3 : 1.2));
    const u = this.mat.uniforms;
    u.uTime.value = t;
    u.uReveal.value = this.reveal;
    u.uScale.value = scale;
    u.uFront.value += dt * 38;
    const m = this.marker.material as THREE.MeshBasicMaterial;
    m.opacity = this.recorded ? 0 : this.reveal * (0.6 + 0.4 * Math.sin(t * 4));
    this.marker.rotation.y = t * 1.2;
    if (this.recorded) this.marker.visible = false;
    if (this.timer <= 0 && this.reveal < 0.01) {
      this.points.visible = false;
      this.marker.visible = false;
    }
  }
  get readable() {
    return this.points.visible && this.reveal > 0.5 && !this.recorded;
  }
}

/** The expanding scan shell. */
export class Pulse {
  mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private r = 0;
  private max = 0;
  active = false;
  constructor() {
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(0xffb347) }, uFade: { value: 0 } },
      vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vY = position.y; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uFade; varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          float band = 0.5 + 0.5 * sin(vY * 40.0);
          float a = (pow(rim, 2.5) * 0.9 + band * 0.05) * uFade;
          gl_FragColor = vec4(uColor * a, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20), this.mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
  }
  fire(at: THREE.Vector3, radius: number, color: number) {
    this.mesh.position.copy(at);
    this.r = 0.5;
    this.max = radius;
    this.active = true;
    this.mesh.visible = true;
    (this.mat.uniforms.uColor.value as THREE.Color).setHex(color);
  }
  update(dt: number) {
    if (!this.active) return;
    this.r += dt * 38;
    this.mesh.scale.setScalar(this.r);
    this.mat.uniforms.uFade.value = Math.max(0, 1 - this.r / this.max);
    if (this.r >= this.max) {
      this.active = false;
      this.mesh.visible = false;
    }
  }
}

interface Streak {
  mesh: THREE.Mesh;
  life: number;
  max: number;
}

/** Pooled short-lived effects: rifle tracers, impact flashes. */
export class Sparks {
  group = new THREE.Group();
  private tracers: Streak[] = [];
  private flashes: Streak[] = [];
  private ti = 0;
  private fi = 0;
  constructor() {
    const tGeo = new THREE.BoxGeometry(0.05, 0.05, 1);
    for (let i = 0; i < 20; i++) {
      const mesh = new THREE.Mesh(
        tGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      mesh.visible = false;
      this.group.add(mesh);
      this.tracers.push({ mesh, life: 0, max: 1 });
    }
    const fGeo = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(
        fGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      mesh.visible = false;
      this.group.add(mesh);
      this.flashes.push({ mesh, life: 0, max: 1 });
    }
  }
  tracer(a: THREE.Vector3, b: THREE.Vector3, color: number) {
    const s = this.tracers[this.ti++ % this.tracers.length];
    const len = a.distanceTo(b);
    s.mesh.position.copy(a).lerp(b, 0.5);
    s.mesh.lookAt(b);
    s.mesh.scale.set(1, 1, len);
    (s.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    s.mesh.visible = true;
    s.life = s.max = 0.07;
  }
  flash(at: THREE.Vector3, size: number, color: number, life = 0.16) {
    const s = this.flashes[this.fi++ % this.flashes.length];
    s.mesh.position.copy(at);
    s.mesh.scale.setScalar(size);
    s.mesh.userData.size = size;
    (s.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    s.mesh.visible = true;
    s.life = s.max = life;
  }
  update(dt: number) {
    for (const s of this.tracers) {
      if (!s.mesh.visible) continue;
      s.life -= dt;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, s.life / s.max);
      if (s.life <= 0) s.mesh.visible = false;
    }
    for (const s of this.flashes) {
      if (!s.mesh.visible) continue;
      s.life -= dt;
      const k = Math.max(0, s.life / s.max);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = k;
      s.mesh.scale.setScalar(s.mesh.userData.size * (1.6 - k * 0.6));
      if (s.life <= 0) s.mesh.visible = false;
    }
  }
}
