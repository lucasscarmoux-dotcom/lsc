// Builds the landing site: terrain, ruins, the lander, the hall, the breach and the cradle.
// Everything is procedural so the slice ships with no downloaded assets.
import * as THREE from "three";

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


/** Adds world-space detail to a standard material: window grids on tall walls, grime everywhere. */
function weather(mat: THREE.MeshStandardMaterial, ground: boolean) {
  mat.onBeforeCompile = (shader) => {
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
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }`,
      )
      .replace(
        "#include <color_fragment>",
        ground
          ? `#include <color_fragment>
          {
            float n = vnoise(vWP.xz * 0.09) * 0.5 + vnoise(vWP.xz * 0.45) * 0.3 + vnoise(vWP.xz * 2.3) * 0.2;
            float crack = smoothstep(0.47, 0.5, vnoise(vWP.xz * 0.3 + 40.0)) * (1.0 - smoothstep(0.5, 0.53, vnoise(vWP.xz * 0.3 + 40.0)));
            diffuseColor.rgb *= (0.62 + 0.75 * n) * (1.0 - crack * 0.22);
          }`
          : `#include <color_fragment>
          {
            vec3 n = normalize(vWN);
            float wall = (1.0 - smoothstep(0.4, 0.7, abs(n.y))) * vTall;
            float u = abs(n.x) > abs(n.z) ? vWP.z : vWP.x;
            vec2 cell = vec2(u / 2.4, vWP.y / 3.4);
            vec2 id = floor(cell); vec2 f = fract(cell);
            float r = h21(id + floor(n.xz * 2.0) * 7.0);
            float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.86);
            float open = step(0.3, r);
            float shade = 1.0 - wall * win * open * (0.5 + 0.38 * r);
            float band = 1.0 - wall * 0.3 * step(f.y, 0.07);
            float grime = vnoise(vec2(u, vWP.y) * 0.35) * 0.6 + vnoise(vec2(u * 3.0, vWP.y * 0.4)) * 0.4;
            float soot = mix(1.0, 0.55 + 0.6 * grime, 0.75);
            diffuseColor.rgb *= shade * band * soot;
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
  modulePedestal: THREE.Group;
  boardConsole: THREE.Group;
}

export function buildWorld(lowSpec: boolean): World {
  const group = new THREE.Group();
  const rnd = mulberry(4107);
  const boxes: BoxSpec[] = [];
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
      boxes.push({
        x: px, y: heightAt(px, pz) + s * 0.15, z: pz,
        sx: s * (0.6 + rnd()), sy: s * (0.3 + rnd() * 0.5), sz: s * (0.6 + rnd()),
        rx: (rnd() - 0.5) * 0.9, ry: rnd() * 3, rz: (rnd() - 0.5) * 0.9,
        shade: 0.25 + rnd() * 0.3,
      });
    }
  };
  const tower = (x: number, z: number, w: number, d: number, h: number, lean = 0) => {
    const shade = 0.3 + rnd() * 0.18;
    solid(x, z, w, d, h * 0.55, shade);
    // broken upper storeys: narrower, offset, not solid above head height
    let y = heightAt(x, z) + h * 0.55;
    let cw = w, cd = d;
    const steps = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < steps; i++) {
      const sh = (h * 0.45) / steps;
      cw *= 0.72 + rnd() * 0.2;
      cd *= 0.72 + rnd() * 0.2;
      boxes.push({
        x: x + (rnd() - 0.5) * w * 0.3, y: y + sh / 2, z: z + (rnd() - 0.5) * d * 0.3,
        sx: cw, sy: sh, sz: cd,
        rz: lean * (i + 1) * 0.5 + (rnd() - 0.5) * 0.06, rx: (rnd() - 0.5) * 0.06,
        shade: shade + (rnd() - 0.5) * 0.08,
      });
      y += sh;
    }
    // exposed floor slabs
    for (let i = 0; i < 3; i++) {
      boxes.push({
        x: x + (rnd() - 0.5) * 2, y: heightAt(x, z) + h * (0.2 + i * 0.14), z: z + (rnd() - 0.5) * 2,
        sx: w * 1.12, sy: 0.35, sz: d * 1.12, shade: shade - 0.1,
      });
    }
    debris(x, z, Math.max(w, d) * 1.1, lowSpec ? 6 : 12);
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
  {
    const skyGeo = new THREE.SphereGeometry(600, 24, 12);
    const sky = new THREE.Mesh(
      skyGeo,
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color(0x2c3644) },
          mid: { value: new THREE.Color(0x6f7b87) },
          low: { value: new THREE.Color(0x8b9093) },
        },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vDir;
          void main(){ float h = clamp(vDir.y, -0.1, 1.0);
            vec3 c = mix(low, mid, smoothstep(-0.05, 0.18, h));
            c = mix(c, top, smoothstep(0.15, 0.9, h));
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
      new THREE.SphereGeometry(70, 32, 20),
      new THREE.MeshBasicMaterial({ color: 0x9aa7b5, fog: false, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(92, 140, 64),
      new THREE.MeshBasicMaterial({ color: 0xc4ccd4, fog: false, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }),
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
    const hull = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.6, metalness: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.7, metalness: 0.15 });
    const accent = new THREE.MeshStandardMaterial({ color: 0xd9722c, roughness: 0.6, metalness: 0.2 });
    const lander = new THREE.Group();
    const bodyGeo = new THREE.CylinderGeometry(5, 6.5, 5, 8);
    const body = new THREE.Mesh(bodyGeo, hull);
    body.position.y = 5.5;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 5, 2.5, 8), hull);
    top.position.y = 9.2;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(6.56, 6.56, 0.5, 8), accent);
    band.position.y = 3.6;
    const cockpit = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 1.6, 2.5),
      new THREE.MeshStandardMaterial({ color: 0x10161c, roughness: 0.2, metalness: 0.8, emissive: 0x1a5a70, emissiveIntensity: 0.6 }),
    );
    cockpit.position.set(0, 7.4, -4.2);
    lander.add(body, top, band, cockpit);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 6.5, 0.7), dark);
      leg.position.set(Math.cos(a) * 7.2, 2.6, Math.sin(a) * 7.2);
      leg.rotation.z = -Math.cos(a) * 0.45;
      leg.rotation.x = Math.sin(a) * 0.45;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 0.4, 8), dark);
      foot.position.set(Math.cos(a) * 8.6, 0.2, Math.sin(a) * 8.6);
      lander.add(leg, foot);
    }
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 8), dark);
    ramp.position.set(0, 1.7, -8.2);
    ramp.rotation.x = -0.4;
    lander.add(ramp);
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
