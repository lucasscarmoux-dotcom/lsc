// Builds the landing site: terrain, ruins, the lander, the hall, the breach and the cradle.
// Everything is procedural so the slice ships with no downloaded assets.
import * as THREE from "three";
import { metal } from "./materials";

export interface Aabb {
  minX: number; maxX: number;
  minY: number; maxY: number;
  minZ: number; maxZ: number;
}

export const SITES = {
  lander: new THREE.Vector3(0, 0, 92),
  board: new THREE.Vector3(5.5, 0, 86),
  plaza: new THREE.Vector3(0, 0, 20),
  tower: new THREE.Vector3(-25, 0, 6),
  hall: new THREE.Vector3(72, 0, -5),
  module: new THREE.Vector3(86, 0, -5),
  tracks: new THREE.Vector3(-34, 0, -30),
  breach: new THREE.Vector3(-75, 0, -78),
  cradle: new THREE.Vector3(65, 0, -95),
};

export const BOUNDS = { minX: -135, maxX: 135, minZ: -135, maxZ: 112 };

const FLAT_ZONES: [number, number, number][] = [
  [0, 90, 16],
  [0, 20, 30],
  [72, -5, 28],
  [65, -95, 24],
  [-75, -80, 18],
];

function smooth(a: number, b: number, v: number) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function heightAt(x: number, z: number) {
  let h =
    1.6 * Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.027) +
    0.7 * Math.sin(x * 0.083 + z * 0.061) +
    0.25 * Math.sin(x * 0.31) * Math.sin(z * 0.27);
  let w = 1;
  for (const [cx, cz, r] of FLAT_ZONES) {
    const d = Math.hypot(x - cx, z - cz);
    w = Math.min(w, smooth(r, r * 1.7, d));
  }
  h *= w;
  // the land rises into a rim at the edge of the playable area
  const edge = Math.max(Math.abs(x) - 120, Math.abs(z + 10) - 115, 0);
  return h + Math.min(16, edge * edge * 0.02);
}

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


/** Direction the sunlight comes from. Shared by the sky, the planet and the scene light. */
export const SUN_DIR = new THREE.Vector3(-0.78, 0.42, 0.46).normalize();

let surfaceTextures: Record<string, { value: THREE.Texture }> | null = null;
/** Photo-scanned concrete, pavement and ash maps (Poly Haven, CC0), sampled in world space. */
function surfaces() {
  if (surfaceTextures) return surfaceTextures;
  const loader = new THREE.TextureLoader();
  const load = (file: string, srgb: boolean) => {
    const t = loader.load(`/textures/${file}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return { value: t };
  };
  surfaceTextures = {
    lfWallD: load("wall_diff", true), lfWallN: load("wall_nor", false),
    lfPaveD: load("pave_diff", true), lfPaveN: load("pave_nor", false),
    lfAshD: load("ash_diff", true), lfAshN: load("ash_nor", false),
  };
  return surfaceTextures;
}

/** Adds world-space detail to a standard material: façades on tall walls, paving and ash on the ground. */
function weather(mat: THREE.MeshStandardMaterial, ground: boolean) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaces());
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying float vTall;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          mat4 wm = modelMatrix * instanceMatrix;
        #else
          mat4 wm = modelMatrix;
        #endif
        vWP = (wm * vec4(position, 1.0)).xyz;
        vWN = normalize(mat3(wm) * normal);
        vTall = step(4.0, length(wm[1].xyz)) * step(4.0, max(length(wm[0].xyz), length(wm[2].xyz)));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vWP; varying vec3 vWN; varying float vTall;
        float lfGloss = 0.0;
        float lfPave = 0.0;
        uniform sampler2D lfWallD; uniform sampler2D lfWallN;
        uniform sampler2D lfPaveD; uniform sampler2D lfPaveN;
        uniform sampler2D lfAshD; uniform sampler2D lfAshN;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
        float fbm(vec2 p){ return vnoise(p) * 0.5 + vnoise(p * 2.1 + 7.0) * 0.3 + vnoise(p * 4.7 + 19.0) * 0.2; }`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, lfGloss);")
      .replace("#include <normal_fragment_maps>", ground ? `#include <normal_fragment_maps>
          {
            vec3 wn = normalize(vWN);
            vec3 na = mix(texture2D(lfAshN, vWP.xz / 6.0).xyz, texture2D(lfAshN, vWP.xz / 27.0 + 0.37).xyz, 0.45) * 2.0 - 1.0;
            vec3 np = texture2D(lfPaveN, vWP.xz / 4.5).xyz * 2.0 - 1.0;
            vec3 nm = mix(na * vec3(1.6, 1.6, 1.0), np * vec3(1.2, 1.2, 1.0), lfPave);
            vec3 pw = normalize(vec3(1.0, 0.0, 0.0) * nm.x + vec3(0.0, 0.0, 1.0) * nm.y + wn * nm.z);
            normal = normalize((viewMatrix * vec4(pw, 0.0)).xyz);
          }` : `#include <normal_fragment_maps>
          {
            vec3 wn = normalize(vWN);
            bool flatF = abs(wn.y) > 0.7;
            bool xF = abs(wn.x) > abs(wn.z);
            vec3 T = flatF ? vec3(1.0, 0.0, 0.0) : (xF ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));
            vec3 Bt = flatF ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
            vec2 nuv = flatF ? vWP.xz / 5.0 : vec2(xF ? vWP.z : vWP.x, vWP.y) / 5.0;
            vec3 nm = texture2D(lfWallN, nuv).xyz * 2.0 - 1.0;
            nm.xy *= 1.4 * (1.0 - lfGloss);
            vec3 pw = normalize(T * nm.x + Bt * nm.y + wn * nm.z);
            normal = normalize((viewMatrix * vec4(pw, 0.0)).xyz);
          }`)
      .replace(
        "#include <color_fragment>",
        ground
          ? `#include <color_fragment>
          {
            vec2 p = vWP.xz;
            // paved ground: the plaza, the hall forecourt, the cradle and two avenues
            float pave = 1.0 - smoothstep(27.0, 33.0, distance(p, vec2(0.0, 20.0)));
            pave = max(pave, 1.0 - smoothstep(26.0, 31.0, distance(p, vec2(72.0, -5.0))));
            pave = max(pave, 1.0 - smoothstep(22.0, 27.0, distance(p, vec2(65.0, -95.0))));
            pave = max(pave, (1.0 - smoothstep(5.5, 7.0, abs(p.x))) * step(-112.0, p.y) * step(p.y, 96.0));
            pave = max(pave, (1.0 - smoothstep(4.5, 6.0, abs(p.y + 5.0))) * step(-105.0, p.x) * step(p.x, 95.0));
            float drift = fbm(p * 0.07 + 3.0);
            pave *= smoothstep(0.34, 0.5, drift + 0.12 * vnoise(p * 0.9));
            // ash: soft dunes and fine grain
            float dune = 0.5 + 0.5 * sin(p.x * 0.55 + fbm(p * 0.12) * 9.0 + p.y * 0.2);
            float ash = 0.8 + 0.3 * fbm(p * 0.25) + 0.12 * dune + 0.1 * vnoise(p * 3.1);
            // slabs: seams, per-slab tone, cracks, stains
            vec2 cell = p / 3.0; vec2 id = floor(cell); vec2 f = fract(cell);
            float seam = smoothstep(0.0, 0.025, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
            float cn = vnoise(p * 1.1 + 40.0);
            float crack = smoothstep(0.014, 0.0, abs(cn - 0.5)) * step(0.5, vnoise(p * 0.13 + 9.0));
            float slab = (0.5 + 0.22 * h21(id)) * (0.55 + 0.45 * seam) * (1.0 - 0.0 * crack) * (0.8 + 0.3 * fbm(p * 0.6));
            lfPave = pave;
            vec3 ashT = mix(texture2D(lfAshD, p / 6.0).rgb, texture2D(lfAshD, p / 27.0 + 0.37).rgb, 0.45);
            vec3 paveT = texture2D(lfPaveD, p / 4.5).rgb;
            float ag = dot(ashT, vec3(0.333));
            diffuseColor.rgb = mix(vec3(0.62, 0.65, 0.7) * (0.3 + 1.9 * ag) * (0.75 + 0.35 * ash), vec3(dot(paveT, vec3(0.333))) * 2.3 * slab * vec3(0.93, 0.97, 1.06), pave);
          }`
          : `#include <color_fragment>
          {
            vec3 n = normalize(vWN);
            float vert = 1.0 - smoothstep(0.4, 0.7, abs(n.y));
            float wall = vert * vTall;
            float u = abs(n.x) > abs(n.z) ? vWP.z : vWP.x;
            float side = floor(n.x * 2.0) * 7.0 + floor(n.z * 2.0) * 13.0;
            vec2 cell = vec2(u / 2.6, vWP.y / 3.3);
            vec2 id = floor(cell); vec2 f = fract(cell);
            float r = h21(id + side);
            float r2 = h21(id * 1.7 + side + 3.1);
            float bay = step(0.5, mod(id.x + side, 5.0));          // every fifth bay is a blank pier
            vec2 d = min(f - vec2(0.17, 0.27), vec2(0.83, 0.85) - f); // > 0 inside the opening
            float dm = min(d.x, d.y);
            float has = bay * step(0.1, r);
            float open = smoothstep(0.0, 0.012, dm) * has;
            float frame = smoothstep(-0.05, -0.035, dm) * (1.0 - smoothstep(0.0, 0.012, dm)) * has;
            float glass = step(0.72, r) * step(vnoise(vec2(u, vWP.y) * 1.3 + r * 9.0), 0.62);
            // inside an opening: dark, darker toward the head, with a mullion and sometimes surviving glass
            float inner = 0.1 + 0.16 * (1.0 - f.y) + 0.05 * r2;
            float mull = step(0.5, r2) * step(abs(f.x - 0.5), 0.018) + step(0.75, r2) * step(abs(f.y - 0.6), 0.012);
            inner = mix(inner, 0.42, clamp(mull, 0.0, 1.0));
            vec2 wuv = abs(n.y) > 0.7 ? vWP.xz / 5.0 : vec2(u, vWP.y) / 5.0;
            vec3 wt = texture2D(lfWallD, wuv).rgb;
            vec3 base = diffuseColor.rgb * mix(vec3(dot(wt, vec3(0.333))), wt, 0.12) * 3.0;
            float sill = smoothstep(0.27, 0.25, f.y) * smoothstep(0.2, 0.22, f.y) * step(0.14, f.x) * step(f.x, 0.86) * has;
            float streak = smoothstep(0.55, 0.9, vnoise(vec2(u * 1.6, vWP.y * 0.07) + side)) * (0.4 + 0.6 * smoothstep(0.27, 0.0, f.y) * has);
            float band = step(f.y, 0.045);
            float seamV = step(f.x, 0.012) * (1.0 - bay) + step(f.x, 0.008);
            float grime = fbm(vec2(u, vWP.y) * 0.33 + side);
            float scorch = smoothstep(0.56, 0.74, fbm(vec2(u, vWP.y) * 0.055 + side * 0.37));
            float foot = mix(0.55, 1.0, smoothstep(-0.5, 3.0, vWP.y));
            vec3 wallCol = base * (0.72 + 0.5 * grime) * (1.0 + 0.16 * frame + 0.2 * sill) * (1.0 - 0.3 * band) * (1.0 - 0.25 * seamV)
              * (1.0 - 0.4 * streak) * (1.0 - 0.5 * scorch) * foot;
            vec3 glassCol = vec3(0.2, 0.25, 0.31) * (0.7 + 0.5 * f.y);
            vec3 openCol = mix(base * inner, glassCol, glass);
            lfGloss = wall * open * glass;
            // everything else: fine grain, dust on upward faces, soot near the ground
            float dust = smoothstep(0.6, 0.95, n.y);
            vec3 plain = base * (0.74 + 0.42 * fbm(vWP.xz * 0.7 + vWP.y * 0.9)) * (1.0 + 0.22 * dust) * mix(0.72, 1.0, smoothstep(-0.3, 1.6, vWP.y));
            diffuseColor.rgb = mix(plain, mix(wallCol, openCol, open), wall);
          }`,
      );
  };
}

interface BoxSpec {
  x: number; y: number; z: number;
  sx: number; sy: number; sz: number;
  rx?: number; ry?: number; rz?: number;
  shade: number; // 0..1 grey level
  tint?: number; // optional hex tint
}

export interface World {
  group: THREE.Group;
  colliders: Aabb[];
  /** Ray against the solid boxes. Returns the hit distance, or Infinity. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number;
  /** Pushes a circle out of the solid boxes. Mutates and returns the position. */
  resolve(p: THREE.Vector3, radius: number): THREE.Vector3;
  update(t: number, cam: THREE.Vector3): void;
  markerGlow: THREE.Mesh;
  /** The sky dome, also used to build the reflection environment. */
  sky: THREE.Mesh;
  modulePedestal: THREE.Group;
  boardConsole: THREE.Group;
}

export function buildWorld(lowSpec: boolean): World {
  const group = new THREE.Group();
  const rnd = mulberry(4107);
  const boxes: BoxSpec[] = [];
  const rocks: BoxSpec[] = [];
  const colliders: Aabb[] = [];

  const solid = (x: number, z: number, sx: number, sz: number, h: number, shade: number, tint?: number) => {
    const g = heightAt(x, z);
    boxes.push({ x, y: g + h / 2 - 1, z, sx, sy: h + 2, sz, shade, tint });
    colliders.push({
      minX: x - sx / 2, maxX: x + sx / 2,
      minZ: z - sz / 2, maxZ: z + sz / 2,
      minY: g - 2, maxY: g + h,
    });
  };
  const debris = (x: number, z: number, r: number, n: number, scale = 1) => {
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * r;
      const px = x + Math.cos(a) * d;
      const pz = z + Math.sin(a) * d;
      const s = (0.4 + rnd() * 1.6) * scale;
      (rnd() < 0.62 ? rocks : boxes).push({
        x: px, y: heightAt(px, pz) + s * 0.15, z: pz,
        sx: s * (0.6 + rnd()), sy: s * (0.3 + rnd() * 0.5), sz: s * (0.6 + rnd()),
        rx: (rnd() - 0.5) * 0.9, ry: rnd() * 3, rz: (rnd() - 0.5) * 0.9,
        shade: 0.25 + rnd() * 0.3,
      });
    }
  };
  const tower = (x: number, z: number, w: number, d: number, h: number, lean = 0) => {
    const shade = 0.3 + rnd() * 0.18;
    const g = heightAt(x, z);
    const fh = 3.3, th = 0.38;
    const floors = Math.max(3, Math.round(h / fh));
    const intact = Math.max(2, Math.round(floors * 0.55));
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: g - 2, maxY: g + intact * fh });
    // a dark core stands in for the interior of the lower floors
    boxes.push({ x, y: g + (intact * fh) / 2 - 1, z, sx: w - 1.6, sy: intact * fh + 2, sz: d - 1.6, shade: 0.05 });
    // each floor is real structure: a band at every slab line, piers between the openings, corner columns
    for (let k = 0; k <= floors; k++) {
      const ruin = k <= intact ? 0.03 : 0.22 + 0.6 * ((k - intact) / Math.max(1, floors - intact));
      const ox = x + (k > intact ? lean * (k - intact) * 1.4 : 0);
      const y0 = g + k * fh;
      const sh = shade + (rnd() - 0.5) * 0.05;
      if (k > intact && rnd() > ruin * 0.6) {
        const part = rnd() < ruin ? 0.55 + rnd() * 0.3 : 1;
        boxes.push({ x: ox + (1 - part) * w * 0.5 * (rnd() < 0.5 ? -1 : 1), y: y0 - 0.15, z, sx: (w - 0.5) * part, sy: 0.3, sz: d - 0.5, shade: sh - 0.08 });
      }
      for (let side = 0; side < 4; side++) {
        const alongX = side < 2;
        const len = alongX ? w : d;
        const off = (side % 2 ? 1 : -1) * ((alongX ? d : w) / 2 - th / 2);
        const bays = Math.max(2, Math.round(len / 2.75));
        const bw = len / bays;
        const put = (t: number, y: number, sl: number, sy: number, tilt = 0) => {
          boxes.push({
            x: alongX ? ox + t : ox + off, y, z: alongX ? z + off : z + t,
            sx: alongX ? sl : th, sy, sz: alongX ? th : sl,
            rz: alongX ? tilt : 0, rx: alongX ? 0 : tilt, shade: sh,
          });
        };
        // band: lintel of the floor below, slab edge, sill of this floor
        const bandH = k === 0 ? 2.9 : 1.75, bandY = k === 0 ? y0 - 0.5 : y0 + 0.075;
        if (ruin < 0.1) put(0, bandY, len, bandH);
        else {
          for (let i = 0; i < bays; i++) {
            if (rnd() < ruin) continue;
            put(-len / 2 + (i + 0.5) * bw, bandY - (rnd() < ruin ? rnd() * 0.5 : 0), bw + 0.02, bandH * (rnd() < ruin ? 0.5 + rnd() * 0.4 : 1), rnd() < ruin * 0.5 ? (rnd() - 0.5) * 0.3 : 0);
          }
        }
        if (k === floors) continue;
        // piers and corner columns frame the openings of this floor
        for (let i = 0; i <= bays; i++) {
          if (i > 0 && i < bays && rnd() < ruin + 0.04) continue;
          if ((i === 0 || i === bays) && (side % 2 === 1 || rnd() < ruin * 0.6)) { if (i === bays || side % 2 === 1) continue; }
          const broken = rnd() < ruin;
          const ph = broken ? 0.4 + rnd() * 0.8 : 1.6;
          put(-len / 2 + i * bw + (i === 0 ? th / 2 : i === bays ? -th / 2 : 0), y0 + 0.93 + ph / 2, i === 0 || i === bays ? th : 0.6, ph, broken ? (rnd() - 0.5) * 0.2 : 0);
        }
      }
    }
    const y = g + (floors + 0.3) * fh * 0.94;
    const cw = w * 0.62, cd = d * 0.62;
    // the top floors are stripped to the frame: columns, beams and bent reinforcement
    const fx = x + (rnd() - 0.5) * 2, fz = z + (rnd() - 0.5) * 2;
    const fw = cw * 1.25, fd = cd * 1.25;
    const levels = lowSpec ? 1 : 1 + Math.floor(rnd() * 2);
    for (let l = 0; l < levels; l++) {
      const by = y + l * 3.3;
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          if (rnd() < 0.3 + l * 0.25) continue;
          const ch = 3.3 * (rnd() < 0.25 ? 0.4 + rnd() * 0.4 : 1);
          boxes.push({
            x: fx + (i - 1) * fw * 0.5, y: by + ch / 2, z: fz + (j - 1) * fd * 0.5,
            sx: 0.5, sy: ch, sz: 0.5, rz: (rnd() - 0.5) * 0.08, rx: (rnd() - 0.5) * 0.08, shade: shade - 0.08,
          });
        }
      }
      for (let i = 0; i < 3; i++) {
        if (rnd() < 0.35) continue;
        const along = rnd() < 0.5;
        boxes.push({
          x: fx + (along ? 0 : (i - 1) * fw * 0.5), y: by + 3.3, z: fz + (along ? (i - 1) * fd * 0.5 : 0),
          sx: along ? fw * (0.6 + rnd() * 0.5) : 0.45, sy: 0.45, sz: along ? 0.45 : fd * (0.6 + rnd() * 0.5),
          rz: along ? (rnd() - 0.5) * 0.25 : 0, rx: along ? 0 : (rnd() - 0.5) * 0.25, shade: shade - 0.1,
        });
      }
    }
    for (let i = 0; i < (lowSpec ? 3 : 8); i++) {
      const len = 1.2 + rnd() * 2.6;
      boxes.push({
        x: fx + (rnd() - 0.5) * fw * 1.1, y: y + len * 0.4 + rnd() * 2, z: fz + (rnd() - 0.5) * fd * 1.1,
        sx: 0.07, sy: len, sz: 0.07, rx: (rnd() - 0.5) * 1.1, rz: (rnd() - 0.5) * 1.1, shade: 0.14,
      });
    }
    // a floor slab that has dropped at one end and hangs off the face
    const hs = rnd() < 0.5 ? -1 : 1, onX = rnd() < 0.5;
    boxes.push({
      x: x + (onX ? hs * (w / 2 + 1.6) : (rnd() - 0.5) * w * 0.4), y: heightAt(x, z) + h * (0.36 + rnd() * 0.14),
      z: z + (onX ? (rnd() - 0.5) * d * 0.4 : hs * (d / 2 + 1.6)),
      sx: onX ? 4.6 : w * 0.55, sy: 0.32, sz: onX ? d * 0.55 : 4.6,
      rz: onX ? -hs * (0.5 + rnd() * 0.4) : 0, rx: onX ? 0 : hs * (0.5 + rnd() * 0.4), shade: shade - 0.06,
    });
    // rubble banked against the foot of the walls
    for (let i = 0; i < (lowSpec ? 4 : 10); i++) {
      const onXs = rnd() < 0.5, sgn = rnd() < 0.5 ? -1 : 1;
      const px = x + (onXs ? sgn * (w / 2 + 0.6 + rnd() * 1.4) : (rnd() - 0.5) * w);
      const pz = z + (onXs ? (rnd() - 0.5) * d : sgn * (d / 2 + 0.6 + rnd() * 1.4));
      const sc = 0.9 + rnd() * 1.7;
      rocks.push({
        x: px, y: heightAt(px, pz) + sc * 0.12, z: pz, sx: sc * (1 + rnd()), sy: sc * (0.5 + rnd() * 0.5), sz: sc * (1 + rnd()),
        ry: rnd() * 3, rx: (rnd() - 0.5) * 0.5, shade: 0.24 + rnd() * 0.2,
      });
    }
    debris(x, z, Math.max(w, d) * 1.1, lowSpec ? 6 : 14);
  };

  // --- plaza ring ---
  tower(-25, 6, 11, 11, 46, 0.05); // the tower with the charges
  tower(-33, 36, 13, 10, 30);
  tower(-16, 52, 9, 9, 22);
  tower(27, 44, 12, 12, 34, -0.04);
  tower(36, 14, 10, 14, 26);
  tower(-12, -22, 12, 9, 38);
  tower(16, -26, 9, 9, 18);
  tower(-52, 12, 14, 14, 52, 0.03);
  tower(-58, 52, 10, 12, 24);
  tower(56, 56, 14, 10, 28);
  tower(-8, -60, 12, 12, 30);
  tower(24, -62, 10, 10, 44, 0.04);
  tower(-40, -62, 9, 13, 20);
  tower(100, 40, 12, 12, 36);
  tower(108, -50, 11, 11, 26);
  tower(-100, 20, 12, 12, 40);
  tower(-96, -30, 10, 10, 22);
  tower(20, -110, 12, 10, 26);
  // low cover on the plaza
  solid(-6, 26, 5, 1.2, 1.3, 0.38);
  solid(8, 14, 1.2, 6, 1.3, 0.36);
  solid(4, 34, 4, 1.2, 1.1, 0.4);
  solid(-14, 16, 1.4, 5, 1.5, 0.34);
  debris(0, 20, 26, lowSpec ? 20 : 45, 0.8);

  // --- archive hall (east): a roofless box with two doors and rows of columns ---
  {
    const c = SITES.hall;
    const hx = 19, hz = 13, wh = 7, th = 1.4;
    const tint = 0x807e78;
    // north wall
    solid(c.x, c.z - hz, hx * 2, th, wh, 0.42, tint);
    // south wall with a door gap near the west end
    solid(c.x + 5, c.z + hz, hx * 2 - 10, th, wh, 0.42, tint);
    solid(c.x - hx + 1, c.z + hz, 2, th, wh, 0.42, tint);
    // east wall
    solid(c.x + hx, c.z, th, hz * 2, wh, 0.42, tint);
    // west wall with a centre door
    solid(c.x - hx, c.z - 8, th, hz * 2 - 16, wh, 0.42, tint);
    solid(c.x - hx, c.z + 8, th, hz * 2 - 16, wh, 0.42, tint);
    // columns
    for (let i = -2; i <= 2; i++) {
      for (const s of [-1, 1]) {
        const px = c.x + i * 6.5, pz = c.z + s * 6;
        const broken = rnd() < 0.4;
        solid(px, pz, 1.5, 1.5, broken ? 2 + rnd() * 2 : 8, 0.5, tint);
      }
    }
    // toppled shelves as cover
    solid(c.x - 9, c.z, 1.2, 5, 1.4, 0.3);
    solid(c.x + 2, c.z - 1.5, 5, 1.2, 1.4, 0.3);
    solid(c.x + 9, c.z + 2, 1.2, 5, 1.4, 0.3);
    debris(c.x, c.z, 16, lowSpec ? 10 : 24, 0.6);
    // approach cover outside the west door
    solid(c.x - 27, c.z + 5, 6, 1.3, 1.5, 0.36);
    solid(c.x - 31, c.z - 6, 1.3, 6, 1.5, 0.36);
    solid(c.x - 38, c.z + 1, 4, 1.3, 1.3, 0.36);
  }

  // --- the western breach: a long wall with a gap ---
  {
    const z = -80, h = 16, th = 5;
    solid(-112, z, 60, th, h, 0.28);
    solid(-52.5, z, 35, th, h, 0.28);
    solid(-22, z, 26, th, h * 0.6, 0.3);
    debris(-75, z, 11, lowSpec ? 14 : 30, 1.6);
    solid(-68, z + 12, 5, 1.4, 1.5, 0.34);
    solid(-82, z + 15, 1.4, 5, 1.5, 0.34);
    solid(-76, z + 22, 5, 1.4, 1.4, 0.34);
  }

  // --- cradle surroundings: pylons and cover ---
  {
    const c = SITES.cradle;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      solid(c.x + Math.cos(a) * 21, c.z + Math.sin(a) * 21, 2.4, 2.4, i % 2 ? 14 : 5, 0.46, 0x7d8894);
    }
    solid(c.x - 9, c.z + 13, 5, 1.3, 1.5, 0.36);
    solid(c.x + 6, c.z + 15, 1.3, 5, 1.5, 0.36);
    solid(c.x - 2, c.z + 26, 6, 1.3, 1.5, 0.36);
    solid(c.x + 15, c.z + 6, 1.3, 5, 1.5, 0.36);
    debris(c.x, c.z, 24, lowSpec ? 12 : 30, 0.9);
  }

  // --- street furniture along the two avenues: lamp posts, some standing, some down ---
  for (let i = 0; i < 22; i++) {
    const ns = i < 12;
    const t = ns ? -100 + (i % 6) * 34 + 8 : -92 + ((i - 12) % 5) * 38;
    const sgn = (ns ? i < 6 : i < 17) ? -1 : 1;
    const x = ns ? sgn * 7.6 : t, z = ns ? t : -5 + sgn * 6.8;
    if (Math.hypot(x, z - 20) < 12 || Math.hypot(x - 72, z + 5) < 30) continue;
    const g = heightAt(x, z);
    if (rnd() < 0.4) {
      boxes.push({ x, y: g + 0.14, z, sx: 0.22, sy: 6.5, sz: 0.22, rx: Math.PI / 2, ry: rnd() * 3, rz: 0.03, shade: 0.2 });
      continue;
    }
    solid(x, z, 0.26, 0.26, 6.2, 0.2);
    boxes.push({ x: ns ? x - sgn * 0.8 : x, y: g + 6.1, z: ns ? z : z - sgn * 0.8, sx: ns ? 1.8 : 0.16, sy: 0.14, sz: ns ? 0.16 : 1.8, shade: 0.2 });
  }

  // scattered far rubble so the open ground is never empty
  for (let i = 0; i < (lowSpec ? 30 : 70); i++) {
    const x = (rnd() - 0.5) * 250, z = (rnd() - 0.5) * 240 - 10;
    debris(x, z, 5, 3, 0.9 + rnd());
  }

  // --- instanced boxes ---
  {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0.05 });
    weather(mat, false);
    const mesh = new THREE.InstancedMesh(geo, mat, boxes.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    boxes.forEach((b, i) => {
      e.set(b.rx ?? 0, b.ry ?? 0, b.rz ?? 0);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz));
      mesh.setMatrixAt(i, m);
      if (b.tint !== undefined) col.setHex(b.tint).multiplyScalar(0.4 + b.shade);
      else col.setRGB(b.shade * 0.98, b.shade * 1.04, b.shade * 1.16);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = !lowSpec;
    mesh.receiveShadow = !lowSpec;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  // --- instanced rubble: faceted chunks rather than cubes ---
  {
    const geo = new THREE.IcosahedronGeometry(0.62, 1);
    const gp = geo.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i);
      const k = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
      const f = 0.72 + 0.5 * (k - Math.floor(k));
      gp.setXYZ(i, x * f, y * f, z * f);
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0.02 });
    weather(mat, false);
    const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const col = new THREE.Color();
    rocks.forEach((b, i) => {
      e.set(b.rx ?? 0, b.ry ?? 0, b.rz ?? 0);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz));
      mesh.setMatrixAt(i, m);
      col.setRGB(b.shade * 0.98, b.shade * 1.03, b.shade * 1.14);
      mesh.setColorAt(i, col);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = !lowSpec;
    mesh.receiveShadow = !lowSpec;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  // --- terrain ---
  {
    const size = 420, seg = lowSpec ? 96 : 160;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i) - 10;
      pos.setZ(i, z);
      const h = heightAt(x, z);
      pos.setY(i, h);
      const n = 0.5 + 0.5 * Math.sin(x * 0.4 + Math.sin(z * 0.23) * 2) * Math.cos(z * 0.37);
      const g = 0.2 + 0.07 * n + Math.min(0.08, Math.max(-0.05, h * 0.03));
      colors[i * 3] = g * 0.98;
      colors[i * 3 + 1] = g * 1.03;
      colors[i * 3 + 2] = g * 1.14;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
    weather(groundMat, true);
    const ground = new THREE.Mesh(geo, groundMat);
    ground.receiveShadow = !lowSpec;
    group.add(ground);
  }

  // --- sky: gradient dome, ringed planet, far skyline ---
  let sky: THREE.Mesh;
  {
    const skyGeo = new THREE.SphereGeometry(600, 32, 16);
    sky = new THREE.Mesh(
      skyGeo,
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color(0x232d3b) },
          mid: { value: new THREE.Color(0x66737f) },
          low: { value: new THREE.Color(0x8b9093) },
          sun: { value: SUN_DIR },
        },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sun; varying vec3 vDir;
          float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float vn(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
          float fbm(vec2 p){ return vn(p) * 0.5 + vn(p * 2.03 + 11.0) * 0.27 + vn(p * 4.1 + 23.0) * 0.15 + vn(p * 8.3) * 0.08; }
          void main(){
            vec3 d = normalize(vDir);
            float h = clamp(d.y, -0.1, 1.0);
            vec3 c = mix(low, mid, smoothstep(-0.05, 0.2, h));
            c = mix(c, top, smoothstep(0.15, 0.9, h));
            float s = max(dot(d, sun), 0.0);
            // high streaked cloud, lit warm toward the sun
            vec2 q = d.xz / (max(d.y, 0.0) + 0.22);
            float cl = smoothstep(0.42, 0.78, fbm(q * vec2(0.9, 2.2) + vec2(3.0, 0.0))) * smoothstep(0.0, 0.25, d.y);
            vec3 cloud = mix(vec3(0.62, 0.66, 0.7), vec3(1.0, 0.86, 0.7), pow(s, 3.0));
            c = mix(c, cloud, cl * 0.55);
            // the sun through ash: a soft disc and a wide warm haze
            c += vec3(1.0, 0.8, 0.58) * (pow(s, 6.0) * 0.28 + pow(s, 40.0) * 0.5);
            c += vec3(1.0, 0.93, 0.82) * smoothstep(0.9993, 0.9998, s) * 4.0;
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    group.add(sky);

    const planet = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(70, 48, 28),
      new THREE.ShaderMaterial({
        fog: false, transparent: true, depthWrite: false,
        uniforms: { sun: { value: SUN_DIR } },
        vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(mat3(modelMatrix) * normal); vP = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform vec3 sun; varying vec3 vN; varying vec3 vP;
          void main(){ vec3 n = normalize(vN);
            float lit = smoothstep(-0.15, 0.55, dot(n, sun));
            float bands = 0.5 + 0.5 * sin(vP.y * 0.21 + sin(vP.x * 0.05) * 1.5);
            vec3 col = mix(vec3(0.6, 0.66, 0.74), vec3(0.86, 0.8, 0.72), bands);
            gl_FragColor = vec4(col * (0.25 + 0.95 * lit), 0.16 + 0.7 * lit);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(92, 150, 96, 1),
      new THREE.ShaderMaterial({
        fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `varying float vR; void main(){ vR = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying float vR;
          void main(){ float t = (vR - 92.0) / 58.0;
            float b = 0.55 + 0.45 * sin(t * 46.0) * sin(t * 13.0 + 1.0);
            float gap = smoothstep(0.02, 0.05, abs(t - 0.56));
            gl_FragColor = vec4(vec3(0.8, 0.83, 0.87), 0.34 * b * gap * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.9, t));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    ring.rotation.x = Math.PI / 2 - 0.35;
    ring.rotation.y = 0.3;
    planet.add(body, ring);
    planet.position.set(260, 150, -470);
    planet.renderOrder = -9;
    group.add(planet);

    // distant skyline silhouettes beyond the playable area
    const farGeo = new THREE.BoxGeometry(1, 1, 1);
    const farMat = new THREE.MeshBasicMaterial({ color: 0x3f474f, fog: true });
    const n = lowSpec ? 40 : 90;
    const far = new THREE.InstancedMesh(farGeo, farMat, n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 190 + rnd() * 120;
      const h = 20 + rnd() * 110;
      const w = 8 + rnd() * 22;
      m.compose(
        new THREE.Vector3(Math.cos(a) * d, h / 2 - 4, Math.sin(a) * d - 10),
        new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.12, rnd() * 3, (rnd() - 0.5) * 0.2)),
        new THREE.Vector3(w, h, w * (0.6 + rnd() * 0.8)),
      );
      far.setMatrixAt(i, m);
    }
    far.computeBoundingSphere();
    group.add(far);

    // the snapped elevator cable, lying across the west of the site
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const x = -170 + Math.sin(t * 5) * 14;
      const z = 150 - t * 330;
      pts.push(new THREE.Vector3(x, 3 + Math.sin(t * 9) * 5 + t * t * 60, z));
    }
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 5, 8),
      new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.8, metalness: 0.1 }),
    );
    group.add(cable);
  }

  // --- lander ---
  const boardConsole = new THREE.Group();
  {
    const c = SITES.lander;
    const hull = metal("hull", 0xc3c8ce, 3, 0.55, 0.2);
    const dark = metal("dark", 0x4a5159, 2, 0.6, 0.3);
    const accent = new THREE.MeshStandardMaterial({ color: 0xd9722c, roughness: 0.55, metalness: 0.3 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0b1116, roughness: 0.08, metalness: 0.9, emissive: 0x1a5a70, emissiveIntensity: 0.5 });
    const glow = new THREE.MeshStandardMaterial({ color: 0x1a1208, emissive: 0xffb060, emissiveIntensity: 2.2 });
    const lander = new THREE.Group();
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      lander.add(m);
      return m;
    };
    // hull: heat-shield skirt, main body, shoulder, crown
    put(new THREE.CylinderGeometry(6.5, 6.0, 0.7, 16), dark, 0, 3.05, 0);
    put(new THREE.CylinderGeometry(5.1, 6.3, 4.3, 16), hull, 0, 5.5, 0);
    put(new THREE.CylinderGeometry(3.1, 5.1, 2.6, 16), hull, 0, 8.95, 0);
    put(new THREE.SphereGeometry(3.1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hull, 0, 10.25, 0).scale.y = 0.55;
    put(new THREE.TorusGeometry(6.32, 0.18, 6, 32), accent, 0, 3.6, 0).rotation.x = Math.PI / 2;
    put(new THREE.TorusGeometry(5.12, 0.12, 6, 32), dark, 0, 7.65, 0).rotation.x = Math.PI / 2;
    // cockpit glazing wrapped around the front, and the open hatch above the ramp
    for (let i = -2; i <= 2; i++) {
      const a = -Math.PI / 2 + i * 0.3;
      const pane = put(new THREE.BoxGeometry(1.25, 1.15, 0.2), glass, Math.cos(a) * 4.15, 8.9, Math.sin(a) * 4.15);
      pane.rotation.y = -a + Math.PI / 2;
      pane.rotation.x = -0.62;
      pane.rotation.order = "YXZ";
    }
    put(new THREE.BoxGeometry(3.3, 3.4, 0.5), dark, 0, 4.9, -5.55).rotation.x = 0.27;
    put(new THREE.BoxGeometry(2.6, 2.8, 0.2), glow, 0, 4.85, -5.75).rotation.x = 0.27;
    // engines under the skirt, thruster pods on the shoulder
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      put(new THREE.CylinderGeometry(0.55, 1.15, 1.5, 12, 1, true), dark, Math.cos(a) * 3.1, 2.0, Math.sin(a) * 3.1);
      const pod = put(new THREE.BoxGeometry(0.9, 0.7, 0.9), dark, Math.cos(a + 0.78) * 5.0, 7.9, Math.sin(a + 0.78) * 5.0);
      pod.rotation.y = -(a + 0.78);
    }
    // landing gear: main strut, brace, piston and pad
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const strut = (from: THREE.Vector3, to: THREE.Vector3, r: number, mat: THREE.Material) => {
        const len = from.distanceTo(to);
        const m = put(new THREE.CylinderGeometry(r, r, len, 8), mat, 0, 0, 0);
        m.position.copy(from).add(to).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      };
      const foot = dir.clone().multiplyScalar(9.2).setY(0.45);
      const knee = dir.clone().multiplyScalar(7.6).setY(2.6);
      strut(dir.clone().multiplyScalar(5.6).setY(6.2), knee, 0.26, hull);
      strut(dir.clone().multiplyScalar(5.9).setY(3.3), knee, 0.16, dark);
      strut(knee, foot, 0.17, dark);
      put(new THREE.CylinderGeometry(1.25, 1.45, 0.3, 12), dark, foot.x, 0.18, foot.z);
      put(new THREE.SphereGeometry(0.32, 10, 8), hull, knee.x, knee.y, knee.z);
    }
    // ramp with side rails
    const ramp = put(new THREE.BoxGeometry(3.2, 0.22, 8.4), dark, 0, 1.72, -8.6);
    ramp.rotation.x = -0.4;
    for (const sx of [-1, 1]) {
      const rail = put(new THREE.BoxGeometry(0.14, 0.5, 8.4), hull, sx * 1.66, 1.95, -8.6);
      rail.rotation.x = -0.4;
    }
    for (let i = 0; i < 6; i++) {
      const tread = put(new THREE.BoxGeometry(3.0, 0.05, 0.16), accent, 0, 0.42 + i * 0.52, -11.75 + i * 1.23);
      tread.rotation.x = -0.4;
    }
    // mast, dish and running lights
    put(new THREE.CylinderGeometry(0.06, 0.09, 3.6, 6), dark, 1.2, 12.6, 0.8);
    const dish = put(new THREE.SphereGeometry(0.9, 14, 6, 0, Math.PI * 2, 0, 0.9), hull, -1.3, 11.7, 0.6);
    dish.rotation.set(2.3, 0, 0.3);
    put(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4030 }), 1.2, 14.45, 0.8);
    for (const sx of [-1, 1]) put(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: sx < 0 ? 0xff4030 : 0x40ff80 }), sx * 5.9, 4.4, -2.4);
    const lamp = new THREE.PointLight(0xffc890, lowSpec ? 0 : 60, 30, 2);
    lamp.position.set(0, 4, -7);
    lander.add(lamp);
    lander.position.set(c.x, heightAt(c.x, c.z), c.z + 4);
    lander.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = !lowSpec;
      }
    });
    group.add(lander);
    colliders.push({ minX: c.x - 5, maxX: c.x + 5, minZ: c.z - 1, maxZ: c.z + 9.5, minY: -5, maxY: 12 });

    // the field deduction board beside the ramp
    const b = SITES.board;
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.1, 0.25), dark);
    stand.position.y = 0.55;
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.3, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x0c1418, emissive: 0xffb347, emissiveIntensity: 0.9, roughness: 0.4 }),
    );
    screen.position.y = 1.7;
    screen.rotation.x = -0.2;
    boardConsole.add(stand, screen);
    boardConsole.position.set(b.x, heightAt(b.x, b.z), b.z);
    boardConsole.rotation.y = Math.PI;
    group.add(boardConsole);
  }

  // --- scent module pedestal in the hall ---
  const modulePedestal = new THREE.Group();
  {
    const p = SITES.module;
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.8, 1, 8),
      new THREE.MeshStandardMaterial({ color: 0x55504a, roughness: 0.9 }),
    );
    base.position.y = 0.5;
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28),
      new THREE.MeshStandardMaterial({ color: 0x33121f, emissive: 0xff3fa0, emissiveIntensity: 2.2 }),
    );
    core.position.y = 1.45;
    core.name = "core";
    modulePedestal.add(base, core);
    modulePedestal.position.set(p.x, heightAt(p.x, p.z), p.z);
    group.add(modulePedestal);
  }

  // --- the cradle ring and the marker ---
  let markerGlow: THREE.Mesh;
  {
    const c = SITES.cradle;
    const y = heightAt(c.x, c.z);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x8793a0, roughness: 0.6, metalness: 0.15 });
    const arc1 = new THREE.Mesh(new THREE.TorusGeometry(17, 1.7, 8, 40, Math.PI * 1.25), ringMat);
    arc1.rotation.set(Math.PI / 2 - 0.5, 0, 0.3);
    arc1.position.set(c.x, y + 7, c.z);
    const arc2 = new THREE.Mesh(new THREE.TorusGeometry(17, 1.7, 8, 20, Math.PI * 0.5), ringMat);
    arc2.rotation.set(Math.PI / 2 + 0.1, 0.35, 2.9);
    arc2.position.set(c.x + 6, y + 1.2, c.z + 9);
    arc1.castShadow = arc2.castShadow = !lowSpec;
    group.add(arc1, arc2);

    const marker = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 4.6, 1.1),
      new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.35, metalness: 0.1 }),
    );
    marker.position.set(c.x, y + 2.3, c.z);
    marker.castShadow = !lowSpec;
    group.add(marker);
    colliders.push({ minX: c.x - 0.6, maxX: c.x + 0.6, minZ: c.z - 0.6, maxZ: c.z + 0.6, minY: y, maxY: y + 4.6 });
    markerGlow = new THREE.Mesh(
      new THREE.BoxGeometry(1.14, 0.12, 1.14),
      new THREE.MeshBasicMaterial({ color: 0xffb347 }),
    );
    markerGlow.position.set(c.x, y + 3.2, c.z);
    group.add(markerGlow);
  }

  // --- drifting ash around the camera ---
  const ashCount = lowSpec ? 250 : 700;
  const ashGeo = new THREE.BufferGeometry();
  const ashPos = new Float32Array(ashCount * 3);
  for (let i = 0; i < ashCount; i++) {
    ashPos[i * 3] = (rnd() - 0.5) * 60;
    ashPos[i * 3 + 1] = rnd() * 22;
    ashPos[i * 3 + 2] = (rnd() - 0.5) * 60;
  }
  ashGeo.setAttribute("position", new THREE.BufferAttribute(ashPos, 3));
  const ashMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uScale: { value: 1 } },
    vertexShader: `uniform float uTime; uniform vec3 uCam; uniform float uScale; varying float vA;
      void main(){
        vec3 p = position;
        p.x += uTime * 0.6 + sin(uTime * 0.3 + position.y) * 0.8;
        p.y -= uTime * 0.35;
        p.z += uTime * 0.25;
        vec3 rel = mod(p - uCam + vec3(30.0, 0.0, 30.0), vec3(60.0, 22.0, 60.0)) - vec3(30.0, 4.0, 30.0);
        vec4 mv = viewMatrix * vec4(uCam + rel, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = -mv.z;
        gl_PointSize = uScale * 26.0 / max(d, 1.0);
        vA = smoothstep(32.0, 12.0, d) * smoothstep(0.6, 3.0, d);
      }`,
    fragmentShader: `varying float vA;
      void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.1, length(c)) * vA * 0.5;
        gl_FragColor = vec4(vec3(0.82, 0.82, 0.8), a);
        #include <colorspace_fragment>
      }`,
  });
  const ash = new THREE.Points(ashGeo, ashMat);
  ash.frustumCulled = false;
  group.add(ash);

  const raycast = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) => {
    let best = Infinity;
    const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      let t1 = (b.minX - ox) * ix, t2 = (b.maxX - ox) * ix;
      let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2);
      t1 = (b.minY - oy) * iy; t2 = (b.maxY - oy) * iy;
      tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
      t1 = (b.minZ - oz) * iz; t2 = (b.maxZ - oz) * iz;
      tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
      if (tmax >= Math.max(tmin, 0) && tmin < best && tmin <= max) best = Math.max(tmin, 0);
    }
    return best;
  };

  const resolve = (p: THREE.Vector3, radius: number) => {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < colliders.length; i++) {
        const b = colliders[i];
        if (b.maxY < p.y + 0.5) continue; // can step over low things
        const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
        const dx = p.x - cx, dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          p.x = cx + (dx / d) * radius;
          p.z = cz + (dz / d) * radius;
        } else {
          // centre is inside the box: push out through the nearest face
          const l = p.x - b.minX, r = b.maxX - p.x, n = p.z - b.minZ, f = b.maxZ - p.z;
          const m = Math.min(l, r, n, f);
          if (m === l) p.x = b.minX - radius;
          else if (m === r) p.x = b.maxX + radius;
          else if (m === n) p.z = b.minZ - radius;
          else p.z = b.maxZ + radius;
        }
      }
    }
    p.x = Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, p.x));
    p.z = Math.max(BOUNDS.minZ, Math.min(BOUNDS.maxZ, p.z));
    return p;
  };

  return {
    group,
    colliders,
    raycast,
    resolve,
    markerGlow,
    sky,
    modulePedestal,
    boardConsole,
    update(t, cam) {
      ashMat.uniforms.uTime.value = t;
      ashMat.uniforms.uCam.value.copy(cam);
      const core = modulePedestal.getObjectByName("core");
      if (core) {
        core.rotation.y = t * 1.5;
        core.position.y = 1.45 + Math.sin(t * 2) * 0.06;
      }
      (markerGlow.material as THREE.MeshBasicMaterial).color.setScalar(1).multiply(new THREE.Color(0xffb347)).multiplyScalar(0.7 + 0.3 * Math.sin(t * 1.3));
    },
  };
}
