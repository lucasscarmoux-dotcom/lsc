// Characters: the suited humans and the sentinel machines.
import * as THREE from "three";
import { heightAt, type World } from "./world";

const tmp = new THREE.Vector3();

/** A suited explorer built from primitives: jointed limbs, helmet, armour plates, rifle. */
export class Humanoid {
  root = new THREE.Group();
  pos = new THREE.Vector3();
  yaw = 0;
  crouch = 0; // 0 standing, 1 crouched
  private walk = 0;
  private body = new THREE.Group();
  private hips: THREE.Group[] = [];
  private knees: THREE.Group[] = [];
  muzzle = new THREE.Object3D();

  constructor(accent: number, shadows: boolean) {
    const suit = new THREE.MeshStandardMaterial({ color: 0xb9bdc0, roughness: 0.62, metalness: 0.15 });
    const plate = new THREE.MeshStandardMaterial({ color: 0x8d949b, roughness: 0.5, metalness: 0.15 });
    const under = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.85, metalness: 0.05 });
    const acc = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5, emissive: accent, emissiveIntensity: 0.45 });
    const visor = new THREE.MeshStandardMaterial({ color: 0x06090c, roughness: 0.12, metalness: 0.95, emissive: accent, emissiveIntensity: 0.22 });
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };

    // --- torso: pelvis, waist, chest ---
    add(this.body, new THREE.BoxGeometry(0.34, 0.16, 0.22), under, 0, 0.94, 0);
    add(this.body, new THREE.CylinderGeometry(0.17, 0.15, 0.2, 10), under, 0, 1.08, 0);
    const chest = add(this.body, new THREE.CylinderGeometry(0.235, 0.18, 0.36, 10), suit, 0, 1.34, 0);
    chest.scale.z = 0.72;
    add(this.body, new THREE.BoxGeometry(0.36, 0.2, 0.08), plate, 0, 1.38, -0.15);
    add(this.body, new THREE.BoxGeometry(0.2, 0.035, 0.085), acc, 0, 1.4, -0.155);
    add(this.body, new THREE.BoxGeometry(0.4, 0.05, 0.24), plate, 0, 0.99, 0); // belt
    add(this.body, new THREE.BoxGeometry(0.1, 0.1, 0.07), plate, -0.2, 0.98, -0.02);
    add(this.body, new THREE.BoxGeometry(0.1, 0.1, 0.07), plate, 0.2, 0.98, -0.02);
    // shoulders
    for (const sx of [-1, 1]) {
      const pad = add(this.body, new THREE.SphereGeometry(0.115, 10, 8), plate, sx * 0.285, 1.47, 0);
      pad.scale.set(1.15, 0.8, 1.1);
    }
    // collar and helmet
    const collar = add(this.body, new THREE.TorusGeometry(0.13, 0.035, 6, 14), plate, 0, 1.56, 0);
    collar.rotation.x = Math.PI / 2;
    const helmet = add(this.body, new THREE.SphereGeometry(0.17, 16, 12), suit, 0, 1.71, 0);
    helmet.scale.set(1, 1.06, 1.1);
    const face = add(this.body, new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), visor, 0, 1.715, -0.05);
    face.rotation.x = -Math.PI / 2 + 0.12;
    face.scale.set(1, 1, 0.82);
    add(this.body, new THREE.BoxGeometry(0.03, 0.09, 0.2), plate, -0.17, 1.72, 0.01);
    add(this.body, new THREE.BoxGeometry(0.03, 0.09, 0.2), plate, 0.17, 1.72, 0.01);
    add(this.body, new THREE.BoxGeometry(0.05, 0.03, 0.26), acc, 0, 1.9, 0.02); // crest light
    // life-support pack with two tanks
    add(this.body, new THREE.BoxGeometry(0.3, 0.4, 0.13), plate, 0, 1.32, 0.2);
    for (const sx of [-1, 1]) add(this.body, new THREE.CylinderGeometry(0.055, 0.055, 0.36, 8), under, sx * 0.09, 1.32, 0.29);
    add(this.body, new THREE.BoxGeometry(0.22, 0.03, 0.02), acc, 0, 1.47, 0.27);

    // --- arms, posed on the rifle ---
    const arm = (sx: number, sh: [number, number, number], elbow: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(sx * 0.29, 1.45, 0);
      shoulder.rotation.set(sh[0], sh[1], sh[2]);
      const upper = new THREE.CapsuleGeometry(0.062, 0.2, 3, 8);
      upper.translate(0, -0.15, 0);
      shoulder.add(new THREE.Mesh(upper, suit));
      const el = new THREE.Group();
      el.position.y = -0.3;
      el.rotation.x = elbow;
      add(el, new THREE.SphereGeometry(0.066, 8, 6), under);
      const fore = new THREE.CapsuleGeometry(0.056, 0.17, 3, 8);
      fore.translate(0, -0.14, 0);
      el.add(new THREE.Mesh(fore, suit));
      add(el, new THREE.BoxGeometry(0.13, 0.08, 0.13), plate, 0, -0.14, 0);
      add(el, new THREE.SphereGeometry(0.062, 8, 6), under, 0, -0.29, 0);
      shoulder.add(el);
      this.body.add(shoulder);
    };
    arm(1, [0.25, 0, 0.08], 1.25);
    arm(-1, [0.85, 0, 0.5], 0.75);

    // --- rifle ---
    const rifle = new THREE.Group();
    add(rifle, new THREE.BoxGeometry(0.06, 0.1, 0.5), under, 0, 0, -0.14);
    add(rifle, new THREE.CylinderGeometry(0.02, 0.02, 0.36, 6), plate, 0, 0.015, -0.55).rotation.x = Math.PI / 2;
    add(rifle, new THREE.BoxGeometry(0.05, 0.13, 0.22), under, 0, -0.035, 0.2);
    add(rifle, new THREE.BoxGeometry(0.045, 0.12, 0.06), under, 0, -0.1, 0.02);
    add(rifle, new THREE.BoxGeometry(0.065, 0.025, 0.26), acc, 0, 0.06, -0.14);
    add(rifle, new THREE.BoxGeometry(0.04, 0.05, 0.1), plate, 0, 0.09, 0.02);
    this.muzzle.position.set(0, 0.015, -0.74);
    rifle.add(this.muzzle);
    rifle.position.set(0.17, 1.27, -0.3);
    this.body.add(rifle);

    // --- legs ---
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(sx * 0.105, 0.92, 0);
      const thigh = new THREE.CapsuleGeometry(0.082, 0.26, 3, 8);
      thigh.translate(0, -0.21, 0);
      hip.add(new THREE.Mesh(thigh, suit));
      add(hip, new THREE.BoxGeometry(0.15, 0.16, 0.05), plate, 0, -0.2, -0.075);
      const knee = new THREE.Group();
      knee.position.y = -0.42;
      add(knee, new THREE.SphereGeometry(0.085, 8, 6), plate, 0, 0, -0.01);
      const shin = new THREE.CapsuleGeometry(0.07, 0.24, 3, 8);
      shin.translate(0, -0.2, 0);
      knee.add(new THREE.Mesh(shin, under));
      add(knee, new THREE.BoxGeometry(0.13, 0.2, 0.05), plate, 0, -0.2, -0.065);
      add(knee, new THREE.BoxGeometry(0.13, 0.1, 0.27), under, 0, -0.44, -0.04); // boot
      hip.add(knee);
      this.hips.push(hip);
      this.knees.push(knee);
      this.root.add(hip);
    }

    // pivot the upper body at the hips so leaning and crouching hinge in the right place
    const inner = new THREE.Group();
    inner.position.y = -0.92;
    while (this.body.children.length) inner.add(this.body.children[0]);
    this.body.add(inner);
    this.root.add(this.body);
    if (shadows) this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  }

  /** speed in m/s drives the walk cycle. */
  animate(dt: number, speed: number, crouched: boolean) {
    this.crouch += ((crouched ? 1 : 0) - this.crouch) * Math.min(1, dt * 10);
    this.walk += dt * (2.2 + speed * 1.35) * Math.min(1, speed);
    const swing = Math.min(1, speed / 4);
    const c = this.crouch;
    let low = 0;
    for (let i = 0; i < 2; i++) {
      const ph = this.walk + i * Math.PI;
      const s = Math.sin(ph);
      // rotation +x swings a hanging limb forward
      const hip = s * 0.62 * swing + c * (i ? 0.55 : 1.0);
      const knee = -(0.12 + 0.75 * Math.max(0, Math.cos(ph))) * swing - c * (i ? 1.9 : 1.6);
      this.hips[i].rotation.x = hip;
      this.knees[i].rotation.x = knee;
      low = Math.max(low, 0.42 * Math.cos(hip) + 0.5 * Math.cos(hip + knee));
    }
    // drop the body so the lower foot stays on the ground
    const drop = Math.max(0, 0.92 - low);
    for (const h of this.hips) h.position.y = 0.92 - drop;
    this.body.position.y = 0.92 - drop + Math.abs(Math.cos(this.walk)) * 0.025 * swing;
    this.body.rotation.x = -(c * 0.32 + Math.min(0.14, speed * 0.014));
    this.body.rotation.z = Math.sin(this.walk) * 0.03 * swing;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }

  /** World position of the chest, used as the target point. */
  centre(out: THREE.Vector3) {
    return out.set(this.pos.x, this.pos.y + 1.15 - this.crouch * 0.4, this.pos.z);
  }
}

export type SentinelState = "dormant" | "patrol" | "investigate" | "alert" | "dead";

const EYE = {
  dormant: new THREE.Color(0x10181c),
  patrol: new THREE.Color(0x35d6ff),
  notice: new THREE.Color(0xffb020),
  alert: new THREE.Color(0xff2a1a),
};

export interface SentinelCtx {
  world: World;
  playerPos: THREE.Vector3;
  playerCentre: THREE.Vector3;
  playerCrouched: boolean;
  playerAlive: boolean;
  fireBolt(from: THREE.Vector3, at: THREE.Vector3): void;
  onAlert(s: Sentinel): void;
}

export class Sentinel {
  root = new THREE.Group();
  pos = new THREE.Vector3();
  home = new THREE.Vector3();
  yaw = 0;
  hp = 60;
  state: SentinelState;
  awareness = 0;
  group: string;
  private path: THREE.Vector3[];
  private wp = 0;
  private eyeMat: THREE.MeshStandardMaterial;
  private coneMat: THREE.MeshBasicMaterial;
  private cone: THREE.Mesh;
  private ring: THREE.Mesh;
  private shell: THREE.Group;
  private fireTimer = 1;
  private lostTimer = 0;
  private lookTimer = 0;
  private target = new THREE.Vector3();
  private strafe = 1;
  private strafeTimer = 0;
  private deadT = 0;
  private hitT = 0;
  private bob = Math.random() * 6;
  readonly startDormant: boolean;

  constructor(path: [number, number][], group: string, dormant: boolean, shadows: boolean) {
    this.path = path.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.group = group;
    this.startDormant = dormant;
    this.state = dormant ? "dormant" : "patrol";
    this.pos.copy(this.path[0]);
    this.home.copy(this.path[0]);

    const metal = new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.4, metalness: 0.35 });
    const plate = new THREE.MeshStandardMaterial({ color: 0x6f7b86, roughness: 0.5, metalness: 0.25 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x05080a, emissive: EYE.patrol.clone(), emissiveIntensity: 3 });
    this.shell = new THREE.Group();
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 1), metal);
    core.scale.set(1, 1.25, 1);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), this.eyeMat);
    eye.position.set(0, 0.08, -0.5);
    const browL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), plate);
    browL.position.set(-0.42, 0.25, -0.1);
    browL.rotation.z = 0.5;
    const browR = browL.clone();
    browR.position.x = 0.42;
    browR.rotation.z = -0.5;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.1, 6), plate);
    spike.position.y = -1.0;
    spike.rotation.x = Math.PI;
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.05, 6, 28), plate);
    this.ring.rotation.x = Math.PI / 2;
    this.shell.add(core, eye, browL, browR, spike, this.ring);
    if (shadows) this.shell.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });

    // the vision wedge drawn on the ground, so stealth is readable
    this.coneMat = new THREE.MeshBasicMaterial({ color: 0x35d6ff, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
    this.cone = new THREE.Mesh(new THREE.CircleGeometry(1, 20, -Math.PI / 2 - Sentinel.FOV, Sentinel.FOV * 2), this.coneMat);
    this.cone.rotation.x = Math.PI / 2;
    this.cone.scale.setScalar(Sentinel.RANGE);
    this.cone.renderOrder = 2;
    this.root.add(this.shell, this.cone);
    this.place();
  }

  static RANGE = 24;
  static FOV = 0.95; // half angle, radians

  get alive() {
    return this.state !== "dead";
  }
  get hostile() {
    return this.state === "alert";
  }

  centre(out: THREE.Vector3) {
    return out.set(this.pos.x, this.pos.y + this.hoverY(), this.pos.z);
  }
  private hoverY() {
    return this.state === "dormant" ? 0.75 : 1.9 + Math.sin(this.bob) * 0.12;
  }

  private place() {
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    this.root.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.shell.position.y = this.hoverY();
    this.cone.position.y = 0.12;
    this.root.rotation.y = this.yaw;
  }

  reset() {
    if (this.state === "dead") return;
    this.state = this.startDormant ? "dormant" : "patrol";
    this.pos.copy(this.home);
    this.awareness = 0;
    this.hp = 60;
    this.wp = 0;
  }

  wake() {
    if (this.state === "dormant") this.state = "patrol";
  }

  investigate(at: THREE.Vector3) {
    if (this.state === "patrol" || this.state === "investigate") {
      this.state = "investigate";
      this.target.copy(at);
      this.lookTimer = 5;
    }
  }

  alertTo(at: THREE.Vector3, ctx: SentinelCtx, silent = false) {
    if (this.state === "dead" || this.state === "alert") return;
    this.state = "alert";
    this.awareness = 1;
    this.target.copy(at);
    this.lostTimer = 0;
    this.fireTimer = 0.5 + Math.random() * 0.8;
    if (!silent) ctx.onAlert(this);
  }

  /** Returns true when this hit destroyed it. */
  damage(n: number, ctx: SentinelCtx) {
    if (this.state === "dead") return false;
    this.hp -= n;
    this.hitT = 0.12;
    if (this.hp <= 0) {
      this.state = "dead";
      this.deadT = 0;
      this.cone.visible = false;
      return true;
    }
    this.alertTo(ctx.playerPos, ctx);
    return false;
  }

  private sees(ctx: SentinelCtx) {
    if (!ctx.playerAlive) return false;
    const c = ctx.playerCentre;
    const eyeY = this.pos.y + this.hoverY();
    const dx = c.x - this.pos.x, dz = c.z - this.pos.z, dy = c.y - eyeY;
    const dist = Math.hypot(dx, dz);
    const range = Sentinel.RANGE * (ctx.playerCrouched ? 0.62 : 1) * (this.state === "alert" ? 1.9 : 1);
    if (dist > range) return false;
    if (this.state !== "alert") {
      // facing is -Z rotated by yaw
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const dot = (dx * fx + dz * fz) / Math.max(dist, 0.001);
      if (dot < Math.cos(Sentinel.FOV) && dist > 2.5) return false;
    }
    const len = Math.hypot(dx, dy, dz);
    const hit = ctx.world.raycast(this.pos.x, eyeY, this.pos.z, dx / len + 1e-6, dy / len + 1e-6, dz / len + 1e-6, len);
    return hit >= len - 0.3;
  }

  private moveToward(tx: number, tz: number, speed: number, dt: number, ctx: SentinelCtx, face = true) {
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return d;
    const step = Math.min(d, speed * dt);
    this.pos.x += (dx / d) * step;
    this.pos.z += (dz / d) * step;
    ctx.world.resolve(this.pos, 0.9);
    if (face) this.turnTo(Math.atan2(-dx, -dz), dt, 3);
    return d;
  }

  private turnTo(yaw: number, dt: number, rate: number) {
    let d = yaw - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.yaw += Math.max(-rate * dt, Math.min(rate * dt, d));
  }

  update(dt: number, ctx: SentinelCtx) {
    this.bob += dt * 2;
    this.hitT -= dt;
    if (this.state === "dead") {
      this.deadT += dt;
      this.shell.position.y = Math.max(0.5, this.shell.position.y - dt * (2 + this.deadT * 9));
      this.shell.rotation.z += dt * 2.5;
      this.eyeMat.emissiveIntensity = Math.max(0, 3 - this.deadT * 6);
      return;
    }
    const pp = ctx.playerPos;
    const sees = this.state !== "dormant" && this.sees(ctx);

    if (this.state === "dormant") {
      // nothing; woken by the story or by being shot
    } else if (this.state === "alert") {
      if (sees) {
        this.lostTimer = 0;
        this.target.copy(pp);
      } else this.lostTimer += dt;
      const dx = this.target.x - this.pos.x, dz = this.target.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      this.turnTo(Math.atan2(-dx, -dz), dt, 5);
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafe = Math.random() < 0.5 ? -1 : 1;
        this.strafeTimer = 1.5 + Math.random() * 2;
      }
      if (!sees || d > 20) this.moveToward(this.target.x, this.target.z, 4.2, dt, ctx, false);
      else if (d < 9) this.moveToward(this.pos.x - dx, this.pos.z - dz, 3, dt, ctx, false);
      else this.moveToward(this.pos.x - (dz / d) * this.strafe * 4, this.pos.z + (dx / d) * this.strafe * 4, 2.4, dt, ctx, false);
      this.fireTimer -= dt;
      if (sees && this.fireTimer <= 0) {
        this.fireTimer = 1.25 + Math.random() * 0.7;
        ctx.fireBolt(this.centre(tmp).clone(), ctx.playerCentre);
      }
      if (this.lostTimer > 11 || !ctx.playerAlive) {
        this.state = "investigate";
        this.lookTimer = 4;
        this.awareness = 0.4;
      }
    } else {
      // patrol / investigate share detection
      if (sees) {
        const d = Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z);
        const rate = (0.5 + 1.6 * (1 - d / Sentinel.RANGE)) * (ctx.playerCrouched ? 0.55 : 1);
        this.awareness += dt * rate;
        this.turnTo(Math.atan2(-(pp.x - this.pos.x), -(pp.z - this.pos.z)), dt, 2.2);
        if (this.awareness >= 1) this.alertTo(pp, ctx);
      } else {
        this.awareness = Math.max(0, this.awareness - dt * 0.3);
        if (this.state === "investigate") {
          const d = this.moveToward(this.target.x, this.target.z, 3.2, dt, ctx);
          if (d < 2.5) {
            this.lookTimer -= dt;
            this.yaw += dt * 1.1;
            if (this.lookTimer <= 0) this.state = "patrol";
          }
        } else if (this.awareness < 0.25) {
          const w = this.path[this.wp];
          const d = this.moveToward(w.x, w.z, 2.1, dt, ctx);
          if (d < 0.6) this.wp = (this.wp + 1) % this.path.length;
          if (this.path.length === 1 && d < 0.6) this.yaw += dt * 0.5;
        }
      }
    }

    this.place();
    this.ring.rotation.z += dt * (this.state === "alert" ? 6 : 1.2);
    const col =
      this.state === "dormant" ? EYE.dormant : this.state === "alert" ? EYE.alert : this.awareness > 0.15 || this.state === "investigate" ? EYE.notice : EYE.patrol;
    this.eyeMat.emissive.lerp(col, Math.min(1, dt * 8));
    this.eyeMat.emissiveIntensity = this.hitT > 0 ? 9 : 3;
    this.coneMat.color.copy(this.eyeMat.emissive);
    this.cone.visible = this.state === "patrol" || this.state === "investigate";
    this.coneMat.opacity = 0.07 + this.awareness * 0.16;
    this.cone.scale.setScalar(Sentinel.RANGE * (ctx.playerCrouched ? 0.62 : 1));
  }
}

interface Bolt {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export class Bolts {
  group = new THREE.Group();
  private pool: Bolt[] = [];
  private i = 0;
  constructor() {
    const geo = new THREE.SphereGeometry(0.16, 8, 6);
    geo.scale(1, 1, 3.5);
    for (let k = 0; k < 28; k++) {
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff5a2a }));
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({ mesh, vel: new THREE.Vector3(), life: 0 });
    }
  }
  fire(from: THREE.Vector3, at: THREE.Vector3, spread: number) {
    const b = this.pool[this.i++ % this.pool.length];
    b.mesh.position.copy(from);
    b.vel.copy(at).sub(from).normalize();
    b.vel.x += (Math.random() - 0.5) * spread;
    b.vel.y += (Math.random() - 0.5) * spread * 0.6;
    b.vel.z += (Math.random() - 0.5) * spread;
    b.vel.normalize().multiplyScalar(26);
    b.mesh.lookAt(tmp.copy(from).add(b.vel));
    b.mesh.visible = true;
    b.life = 2.6;
  }
  clear() {
    for (const b of this.pool) b.mesh.visible = false;
  }
  /** Moves bolts. Calls onHit for a bolt that reaches the player, onImpact when one hits the world. */
  update(dt: number, world: World, target: THREE.Vector3, radius: number, onHit: () => void, onImpact: (p: THREE.Vector3) => void) {
    for (const b of this.pool) {
      if (!b.mesh.visible) continue;
      b.life -= dt;
      const p = b.mesh.position;
      const step = 26 * dt;
      const d = world.raycast(p.x, p.y, p.z, b.vel.x / 26 + 1e-6, b.vel.y / 26 + 1e-6, b.vel.z / 26 + 1e-6, step);
      // closest approach to the target along this step
      tmp.copy(target).sub(p);
      const along = Math.max(0, Math.min(step, tmp.dot(b.vel) / 26));
      const cx = p.x + (b.vel.x / 26) * along, cy = p.y + (b.vel.y / 26) * along, cz = p.z + (b.vel.z / 26) * along;
      const miss = Math.hypot(target.x - cx, target.y - cy, target.z - cz);
      if (miss < radius && along <= d) {
        b.mesh.visible = false;
        onHit();
        continue;
      }
      if (d <= step || b.life <= 0 || p.y < heightAt(p.x, p.z)) {
        if (d <= step) onImpact(p);
        b.mesh.visible = false;
        continue;
      }
      p.addScaledVector(b.vel, dt);
    }
  }
}
