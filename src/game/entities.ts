// Characters: the suited humans and the sentinel machines.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { metal } from "./materials";
import { heightAt, type World } from "./world";

const tmp = new THREE.Vector3();

export type Role = "leader" | "analyst" | "security";

// The squad uses one rigged, animated soldier model. Until it has loaded (or if it fails to),
// each figure shows a simple stand-in built from primitives.
let soldier: { scene: THREE.Object3D; clips: THREE.AnimationClip[] } | null = null;
let soldierRequested = false;
const soldierWaiting: (() => void)[] = [];
export function loadCharacterModel() {
  if (soldierRequested) return;
  soldierRequested = true;
  new GLTFLoader().load(
    "/models/soldier.glb",
    (g) => {
      soldier = { scene: g.scene, clips: g.animations };
      soldierWaiting.splice(0).forEach((f) => f());
    },
    undefined,
    (e) => console.warn("Character model failed to load; using the stand-in figures.", e),
  );
}

const RIFLE_ROT: [number, number, number] = [2.2, 0, 0];

interface Rig {
  mixer: THREE.AnimationMixer;
  idle: THREE.AnimationAction;
  walk: THREE.AnimationAction;
  run: THREE.AnimationAction;
  hips: THREE.Object3D;
  spine: THREE.Object3D;
  upLegs: THREE.Object3D[];
  legs: THREE.Object3D[];
  hipScale: number;
  kit?: THREE.Object3D;
}

/** A rounded limb segment hanging down from its origin, tapering from r0 to r1. */
function limb(r0: number, r1: number, len: number) {
  const pts = [
    new THREE.Vector2(0.001, -len - r1 * 0.5),
    new THREE.Vector2(r1 * 0.75, -len - r1 * 0.2),
    new THREE.Vector2(r1, -len + 0.03),
    new THREE.Vector2(r0, -0.04),
    new THREE.Vector2(r0 * 0.8, r0 * 0.25),
    new THREE.Vector2(0.001, r0 * 0.5),
  ];
  return new THREE.LatheGeometry(pts, 14);
}

/** A suited explorer: smooth pressure suit, armour plates, wrap visor, and gear that depends on the role. */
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
  private rig: Rig | null = null;
  private disposed = false;

  constructor(private accent: number, private shadows: boolean, private role: Role = "leader") {
    const suit = new THREE.MeshStandardMaterial({ color: 0xc6c9cb, roughness: 0.72, metalness: 0.05 });
    const plate = new THREE.MeshStandardMaterial({ color: 0x8e969e, roughness: 0.42, metalness: 0.35 });
    const under = new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.85, metalness: 0.05 });
    const gun = new THREE.MeshStandardMaterial({ color: 0x1d2126, roughness: 0.5, metalness: 0.55 });
    const acc = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.45, emissive: accent, emissiveIntensity: 0.7 });
    const visor = new THREE.MeshStandardMaterial({ color: 0x05080b, roughness: 0.08, metalness: 1, emissive: accent, emissiveIntensity: 0.03 });
    const heavy = role === "security";
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    const B = this.body;

    // --- torso ---
    add(B, new THREE.SphereGeometry(0.17, 14, 10), under, 0, 0.95, 0).scale.set(1.05, 0.72, 0.82);
    const torso = add(
      B,
      new THREE.LatheGeometry(
        [
          [0.125, 0.97], [0.15, 1.04], [0.158, 1.14], [0.185, 1.28], [0.21, 1.4],
          [0.2, 1.48], [0.14, 1.545], [0.085, 1.57],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        18,
      ),
      suit,
    );
    torso.scale.z = 0.74;
    // chest and back armour
    add(B, new THREE.SphereGeometry(0.2, 16, 10), plate, 0, 1.385, -0.06).scale.set(heavy ? 1.08 : 0.98, 0.7, 0.56);
    add(B, new THREE.SphereGeometry(0.15, 12, 8), plate, 0, 1.17, -0.075).scale.set(0.95, 0.75, 0.45);
    add(B, new THREE.BoxGeometry(0.09, 0.022, 0.02), acc, -0.075, 1.43, -0.166);
    // belt and pouches
    const belt = add(B, new THREE.TorusGeometry(0.152, 0.028, 6, 18), under, 0, 1.02, 0);
    belt.rotation.x = Math.PI / 2;
    belt.scale.y = 0.8;
    for (const sx of [-1, 1]) add(B, new THREE.BoxGeometry(0.07, 0.085, 0.05), plate, sx * 0.135, 1.0, -0.07).rotation.y = sx * -0.5;
    add(B, new THREE.BoxGeometry(0.08, 0.05, 0.03), plate, 0, 1.02, -0.125);
    // shoulders
    for (const sx of [-1, 1]) {
      const r = heavy ? 0.108 : 0.088;
      add(B, new THREE.SphereGeometry(r, 12, 8), plate, sx * 0.275, 1.475, 0).scale.set(1.12, 0.82, 1.12);
      if (heavy || (role === "leader" && sx === 1)) add(B, new THREE.BoxGeometry(0.02, 0.022, 0.15), acc, sx * 0.3, 1.535, 0);
    }
    // neck, collar, helmet
    add(B, new THREE.CylinderGeometry(0.068, 0.08, 0.08, 10), under, 0, 1.585, 0);
    const collar = add(B, new THREE.TorusGeometry(0.105, 0.03, 6, 16), plate, 0, 1.575, 0);
    collar.rotation.x = Math.PI / 2;
    const helmet = add(B, new THREE.SphereGeometry(0.155, 20, 14), suit, 0, 1.725, 0);
    helmet.scale.set(1, 1.05, 1.12);
    const face = add(
      B,
      new THREE.SphereGeometry(0.16, 20, 10, Math.PI * 1.5 - 1.0, 2.0, 1.08, 0.8),
      visor, 0, 1.725, 0,
    );
    face.scale.set(1, 1.05, 1.12);
    for (const sx of [-1, 1]) add(B, new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), plate, sx * 0.158, 1.71, 0.02).rotation.z = Math.PI / 2;
    const ridge = add(B, new THREE.CapsuleGeometry(0.022, 0.2, 3, 6), plate, 0, 1.885, 0.03);
    ridge.rotation.x = Math.PI / 2 - 0.12;
    add(B, new THREE.BoxGeometry(0.1, 0.022, 0.02), acc, 0, 1.69, 0.176); // rear helmet light
    // life-support pack
    add(B, new THREE.CapsuleGeometry(0.105, 0.2, 4, 10), plate, 0, 1.31, 0.19).scale.set(1.3, 1, 0.72);
    for (const sx of [-1, 1]) add(B, new THREE.CapsuleGeometry(0.042, 0.24, 3, 8), under, sx * 0.075, 1.3, 0.265);
    add(B, new THREE.BoxGeometry(0.2, 0.055, 0.12), under, 0, 1.5, 0.2);
    add(B, new THREE.BoxGeometry(0.15, 0.024, 0.02), acc, 0, 1.5, 0.262);

    // --- role gear ---
    if (role === "analyst") {
      add(B, new THREE.CylinderGeometry(0.007, 0.007, 0.5, 5), gun, 0.085, 1.77, 0.22);
      add(B, new THREE.SphereGeometry(0.018, 8, 6), acc, 0.085, 2.02, 0.22);
      const dish = add(B, new THREE.SphereGeometry(0.07, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), plate, -0.085, 1.6, 0.24);
      dish.rotation.x = 2.4;
    } else if (role === "security") {
      for (const sx of [-1, 0, 1]) add(B, new THREE.CylinderGeometry(0.028, 0.028, 0.085, 8), under, sx * 0.07, 1.0, 0.13);
      add(B, new THREE.BoxGeometry(0.3, 0.1, 0.05), plate, 0, 1.26, -0.125);
    } else {
      add(B, new THREE.BoxGeometry(0.06, 0.13, 0.1), under, -0.185, 0.95, 0.02); // scanner unit on the hip
      add(B, new THREE.BoxGeometry(0.012, 0.05, 0.06), acc, -0.218, 0.96, 0.02);
    }

    // --- arms, posed on the rifle ---
    const arm = (sx: number, sh: [number, number, number], elbow: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(sx * 0.275, 1.455, 0);
      shoulder.rotation.set(sh[0], sh[1], sh[2]);
      shoulder.add(new THREE.Mesh(limb(0.062, 0.054, 0.29), suit));
      const stripe = add(shoulder, new THREE.TorusGeometry(0.06, 0.011, 5, 14), acc, 0, -0.1, 0);
      stripe.rotation.x = Math.PI / 2;
      const el = new THREE.Group();
      el.position.y = -0.3;
      el.rotation.x = elbow;
      add(el, new THREE.SphereGeometry(0.058, 10, 8), under);
      el.add(new THREE.Mesh(limb(0.054, 0.046, 0.26), suit));
      add(el, new THREE.CylinderGeometry(0.058, 0.054, 0.13, 10), plate, 0, -0.15, 0);
      add(el, new THREE.SphereGeometry(0.05, 10, 8), under, 0, -0.295, 0).scale.set(1, 1.25, 0.9);
      if (role === "analyst" && sx === -1) {
        add(el, new THREE.BoxGeometry(0.075, 0.1, 0.02), under, 0, -0.15, -0.062);
        add(el, new THREE.BoxGeometry(0.055, 0.075, 0.006), acc, 0, -0.15, -0.074);
      }
      shoulder.add(el);
      B.add(shoulder);
    };
    arm(1, [0.25, 0, 0.08], 1.25);
    arm(-1, [0.85, 0, 0.5], 0.75);

    // --- rifle ---
    const rifle = new THREE.Group();
    add(rifle, new THREE.BoxGeometry(0.055, 0.095, 0.42), gun, 0, 0, -0.12);
    add(rifle, new THREE.BoxGeometry(0.048, 0.07, 0.24), plate, 0, -0.005, -0.4);
    add(rifle, new THREE.CylinderGeometry(heavy ? 0.026 : 0.018, heavy ? 0.026 : 0.018, 0.3, 8), gun, 0, 0.012, -0.6).rotation.x = Math.PI / 2;
    add(rifle, new THREE.BoxGeometry(0.045, 0.11, 0.2), gun, 0, -0.03, 0.19);
    add(rifle, new THREE.BoxGeometry(0.04, 0.12, 0.055), gun, 0, -0.1, 0.02).rotation.x = -0.25;
    add(rifle, new THREE.BoxGeometry(0.042, 0.14, 0.07), plate, 0, -0.11, -0.16).rotation.x = 0.2;
    add(rifle, new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), gun, 0, 0.078, -0.08).rotation.x = Math.PI / 2;
    add(rifle, new THREE.BoxGeometry(0.058, 0.02, 0.22), acc, 0, 0.05, -0.36);
    if (heavy) add(rifle, new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10), gun, 0, -0.09, -0.3).rotation.z = Math.PI / 2;
    this.muzzle.position.set(0, 0.012, -0.76);
    rifle.add(this.muzzle);
    rifle.position.set(0.17, 1.27, -0.3);
    B.add(rifle);

    // --- legs ---
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(sx * 0.1, 0.92, 0);
      hip.add(new THREE.Mesh(limb(0.088, 0.07, 0.4), suit));
      add(hip, new THREE.SphereGeometry(0.07, 10, 8), plate, 0, -0.2, -0.05).scale.set(0.95, 1.9, 0.5);
      add(hip, new THREE.BoxGeometry(0.012, 0.16, 0.05), acc, sx * 0.083, -0.2, 0);
      const knee = new THREE.Group();
      knee.position.y = -0.42;
      add(knee, new THREE.SphereGeometry(0.074, 10, 8), plate, 0, 0, -0.022).scale.set(1, 1.05, 0.85);
      knee.add(new THREE.Mesh(limb(0.07, 0.056, 0.4), under));
      add(knee, new THREE.SphereGeometry(0.064, 10, 8), plate, 0, -0.2, -0.04).scale.set(0.95, 2.2, 0.55);
      add(knee, new THREE.CylinderGeometry(0.064, 0.068, 0.06, 10), plate, 0, -0.4, 0);
      const boot = add(knee, new THREE.CapsuleGeometry(0.06, 0.15, 3, 8), under, 0, -0.455, -0.045);
      boot.rotation.x = Math.PI / 2;
      boot.scale.set(1.08, 1, 0.82);
      hip.add(knee);
      this.hips.push(hip);
      this.knees.push(knee);
      this.root.add(hip);
    }

    // pivot the upper body at the hips so leaning and crouching hinge in the right place
    const inner = new THREE.Group();
    inner.position.y = -0.92;
    while (B.children.length) inner.add(B.children[0]);
    B.add(inner);
    this.root.add(B);
    if (shadows) this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    if (soldier) this.useModel();
    else soldierWaiting.push(() => this.useModel());
  }

  /** Swaps the stand-in for the rigged soldier model. */
  private useModel() {
    if (!soldier || this.disposed) return;
    const model = cloneSkinned(soldier.scene);
    const tint = new THREE.Color(this.role === "security" ? 0xb9b4a6 : this.role === "analyst" ? 0xaeb9c4 : 0xc4c4c2);
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = this.shadows;
      m.frustumCulled = false;
      const mat = (m.material as THREE.MeshStandardMaterial).clone();
      if (/visor/i.test(mat.name)) {
        mat.color.set(0x0a0f14);
        mat.roughness = 0.1;
        mat.metalness = 1;
        mat.emissive = new THREE.Color(this.accent);
        mat.emissiveIntensity = 0.35;
      } else {
        // the model ships in tan camouflage: pull it to the pale ash-grey suit of the concept art
        mat.metalness = 0.15;
        mat.roughness = 0.62;
        mat.envMapIntensity = 0.8;
        const t = { value: tint };
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.lfTint = t;
          sh.fragmentShader = sh.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform vec3 lfTint;")
            .replace(
              "#include <map_fragment>",
              `#include <map_fragment>
              { float g = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
                float plate = smoothstep(0.1, 0.32, g);
                diffuseColor.rgb = mix(vec3(g) * 0.55, lfTint * (0.35 + 1.5 * g), plate); }`,
            );
        };
      }
      m.material = mat;
    });
    const find = (n: string) => model.getObjectByName("mixamorig" + n)!;
    const mixer = new THREE.AnimationMixer(model);
    const act = (n: string) => {
      const a = mixer.clipAction(THREE.AnimationClip.findByName(soldier!.clips, n)!);
      a.play();
      return a;
    };
    this.rig = {
      mixer, idle: act("Idle"), walk: act("Walk"), run: act("Run"),
      hips: find("Hips"), spine: find("Spine"),
      upLegs: [find("LeftUpLeg"), find("RightUpLeg")], legs: [find("LeftLeg"), find("RightLeg")],
      hipScale: 1,
    };
    this.rig.mixer.timeScale = 1;
    this.rig.idle.time = Math.random() * 2;
    this.body.visible = false;
    for (const h of this.hips) h.visible = false;
    this.root.add(model);
    model.updateMatrixWorld(true);
    const ws = new THREE.Vector3();
    this.rig.hips.getWorldScale(ws);
    this.rig.hipScale = 1 / ws.y;

    // gear carried on the skeleton: accent lights and a slung rifle on the back
    const acc = new THREE.MeshStandardMaterial({ color: this.accent, emissive: this.accent, emissiveIntensity: 1.1, roughness: 0.4 });
    const gun = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.5, metalness: 0.6 });
    const kit = new THREE.Group();
    kit.scale.setScalar(this.rig.hipScale);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = this.shadows;
      kit.add(m);
      return m;
    };
    add(new THREE.BoxGeometry(0.16, 0.022, 0.02), acc, 0, 0.16, -0.155);
    add(new THREE.BoxGeometry(0.03, 0.1, 0.02), acc, 0.1, 0.05, -0.15);
    if (this.role === "analyst") {
      add(new THREE.CylinderGeometry(0.006, 0.006, 0.55, 5), gun, 0.12, 0.42, -0.13);
      add(new THREE.SphereGeometry(0.018, 8, 6), acc, 0.12, 0.7, -0.13);
    }
    find("Spine2").add(kit);
    // rifle in the right hand
    const rifle = new THREE.Group();
    const radd = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = this.shadows;
      rifle.add(m);
      return m;
    };
    const heavy = this.role === "security";
    radd(new THREE.BoxGeometry(0.05, 0.09, 0.44), gun, 0, 0.03, -0.1);
    radd(new THREE.CylinderGeometry(heavy ? 0.024 : 0.016, heavy ? 0.024 : 0.016, 0.34, 8), gun, 0, 0.04, -0.48).rotation.x = Math.PI / 2;
    radd(new THREE.BoxGeometry(0.042, 0.1, 0.2), gun, 0, 0.01, 0.2);
    radd(new THREE.BoxGeometry(0.04, 0.13, 0.06), gun, 0, -0.07, -0.14);
    radd(new THREE.BoxGeometry(0.054, 0.018, 0.2), acc, 0, 0.085, -0.2);
    rifle.scale.setScalar(this.rig.hipScale);
    rifle.position.set(0, 0.1 * this.rig.hipScale, 0.03 * this.rig.hipScale);
    rifle.rotation.set(RIFLE_ROT[0], RIFLE_ROT[1], RIFLE_ROT[2]);
    find("RightHand").add(rifle);
    this.rig.kit = kit;
  }

  dispose() {
    this.disposed = true;
    this.rig?.mixer.stopAllAction();
  }

  /** speed in m/s drives the walk cycle. */
  animate(dt: number, speed: number, crouched: boolean) {
    this.crouch += ((crouched ? 1 : 0) - this.crouch) * Math.min(1, dt * 10);
    if (this.rig) {
      const r = this.rig;
      const c = this.crouch;
      const moving = Math.min(1, speed / 1.2);
      const runW = Math.min(1, Math.max(0, (speed - 2.6) / 2.2));
      const k = Math.min(1, dt * 9);
      const to = (a: THREE.AnimationAction, w: number) => a.setEffectiveWeight(a.getEffectiveWeight() + (w - a.getEffectiveWeight()) * k);
      to(r.idle, 1 - moving);
      to(r.walk, moving * (1 - runW));
      to(r.run, moving * runW);
      r.walk.timeScale = Math.min(1.7, Math.max(0.7, speed / 1.7));
      r.run.timeScale = Math.min(1.5, Math.max(0.8, speed / 5.2));
      r.mixer.update(dt);
      if (c > 0.01) {
        // no crouch clip ships with the model, so bend the legs and spine on top of the animation
        for (const b of r.upLegs) b.rotateX(-1.05 * c);
        for (const b of r.legs) b.rotateX(1.75 * c);
        r.spine.rotateX(0.45 * c);
        r.hips.position.y -= 0.36 * c * r.hipScale;
      }
      this.root.position.copy(this.pos);
      this.root.rotation.y = this.yaw;
      return;
    }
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

    const dark = metal("dark", 0x3d444c, 1.5, 0.45, 0.45);
    const plate = metal("hull", 0x98a3ad, 1.5, 0.4, 0.4);
    this.eyeMat = new THREE.MeshStandardMaterial({ color: 0x05080a, emissive: EYE.patrol.clone(), emissiveIntensity: 3 });
    this.shell = new THREE.Group();
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      this.shell.add(m);
      return m;
    };
    // teardrop hull under a segmented carapace
    part(
      new THREE.LatheGeometry(
        [[0.001, -1.0], [0.16, -0.82], [0.4, -0.46], [0.58, -0.05], [0.56, 0.3], [0.42, 0.58], [0.2, 0.76], [0.001, 0.82]].map(
          ([r, y]) => new THREE.Vector2(r, y),
        ),
        24,
      ),
      dark,
    );
    for (let i = 0; i < 3; i++) {
      const seg = part(new THREE.SphereGeometry(0.63, 20, 8, i * 2.094 + 0.75, 1.95, 0.12, 1.25), plate, 0, 0.06, 0);
      seg.scale.set(1.02, 1.0, 1.02);
    }
    // the eye: a deep socket on the front, lit by the state colour
    const socket = part(new THREE.CylinderGeometry(0.27, 0.33, 0.24, 18, 1, true), dark, 0, 0.05, -0.5);
    socket.rotation.x = Math.PI / 2;
    const iris = part(new THREE.TorusGeometry(0.2, 0.035, 8, 20), plate, 0, 0.05, -0.61);
    iris.name = "iris";
    part(new THREE.SphereGeometry(0.17, 16, 12), this.eyeMat, 0, 0.05, -0.5);
    const seam = part(new THREE.TorusGeometry(0.6, 0.012, 6, 40), this.eyeMat, 0, -0.03, 0);
    seam.rotation.x = Math.PI / 2;
    // side vanes and hanging blades
    for (const sx of [-1, 1]) {
      const vane = part(new THREE.BoxGeometry(0.05, 0.62, 0.95), plate, sx * 0.72, 0.12, 0.12);
      vane.rotation.z = sx * -0.28;
      vane.rotation.x = 0.18;
      part(new THREE.BoxGeometry(0.2, 0.08, 0.3), dark, sx * 0.62, 0.05, 0.05);
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 3;
      const blade = part(new THREE.ConeGeometry(0.075, 1.25, 5), plate, Math.sin(a) * 0.3, -1.05, Math.cos(a) * 0.3);
      blade.rotation.set(Math.PI + Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22);
    }
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.03, 6, 40), plate);
    this.ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const node = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.07), dark);
      node.position.set(Math.cos(a) * 0.98, Math.sin(a) * 0.98, 0);
      node.rotation.z = a;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.09), this.eyeMat);
      lamp.position.copy(node.position);
      this.ring.add(node, lamp);
    }
    this.shell.add(this.ring);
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
