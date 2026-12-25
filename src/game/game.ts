// The Long Forgetting: landing-site slice. Engine, rules and story flow.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { initAudio, setMuted, sfx } from "./audio";
import { Bolts, Humanoid, Sentinel, loadCharacterModel, type SentinelCtx } from "./entities";
import { CHANNEL_HEX, Pulse, Sparks, Trace, type TraceDef } from "./fx";
import { setCommandHandler, store, type Command } from "./store";
import { CLUES, CLUES_NEEDED, FLAVOR, SCENES, endingText, type Channel } from "./story";
import { SITES, SUN_DIR, buildWorld, heightAt, type World } from "./world";

type Stage = "intro" | "tutorial" | "explore" | "goBreach" | "goCradle" | "cradleFight" | "marker" | "done";

const SCAN_RADIUS = 36;
const SCAN_HEAR = 46;
const V = () => new THREE.Vector3();

interface Companion {
  h: Humanoid;
  slot: [number, number];
  fireT: number;
  speed: number;
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
  private timer = new THREE.Timer();
  private world: World;
  private sun: THREE.DirectionalLight;
  private lowSpec: boolean;
  private touch: boolean;

  private player: Humanoid;
  private squad: Companion[] = [];
  private sentinels: Sentinel[] = [];
  private bolts = new Bolts();
  private sparks = new Sparks();
  private pulse = new Pulse();
  private traces: Trace[] = [];
  private anchors = new Map<string, [number, number][]>();

  private keys = new Set<string>();
  private moveX = 0;
  private moveY = 0;
  private fireDown = false;
  private camYaw = 0;
  private camPitch = -0.12;
  private camDist = 4.6;
  private hp = 100;
  private alive = true;
  private crouched = false;
  private fireCd = 0;
  private scanCd = 0;
  private hurtT = 99;
  private deadT = 0;
  private speed = 0;
  private recoil = 0;

  private stage: Stage = "intro";
  private approach = "careful";
  private theory = { who: "", where: "" };
  private moduleTaken = false;
  private seenSentinel = false;
  private enoughShown = false;
  private nestWoken = false;
  private reinforced = false;
  private detections = 0;
  private checkpoint = V();
  private target: THREE.Vector3 | null = null;
  private scene_: { id: string; index: number; done?: (choice?: string) => void } | null = null;
  private toastId = 0;
  private toastT = 0;
  private elapsed = 0;
  private disposed = false;
  private ctx: SentinelCtx;
  private pCentre = V();

  constructor(private canvas: HTMLCanvasElement, private waypoint: HTMLElement) {
    this.touch = window.matchMedia("(pointer: coarse)").matches;
    this.lowSpec = this.touch || (navigator.hardwareConcurrency ?? 8) <= 4;
    store.set({ touch: this.touch });

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.lowSpec, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.lowSpec ? 1.5 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = !this.lowSpec;

    this.scene.fog = new THREE.FogExp2(0x8b9093, 0.0085);
    this.scene.background = new THREE.Color(0x8b9093);
    this.scene.add(new THREE.HemisphereLight(0xb4c2d6, 0x4a4d52, 0.7));
    this.sun = new THREE.DirectionalLight(0xffdcb8, 3.1);
    this.sun.castShadow = !this.lowSpec;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -48;
    sc.right = sc.top = 48;
    sc.near = 1;
    sc.far = 260;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);

    this.world = buildWorld(this.lowSpec);
    this.scene.add(this.world.group, this.bolts.group, this.sparks.group, this.pulse.mesh);
    {
      // reflections and soft ambient light taken from the sky itself
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      envScene.add(this.world.sky.clone());
      this.scene.environment = pmrem.fromScene(envScene, 0, 1, 1000).texture;
      this.scene.environmentIntensity = 0.75;
      pmrem.dispose();
    }

    loadCharacterModel();
    this.player = new Humanoid(0xff7a2a, !this.lowSpec);
    this.scene.add(this.player.root);
    for (const [accent, slot, role] of [
      [0x35d6ff, [-3.4, -1.3], "analyst"],
      [0xffd23a, [3.7, -0.7], "security"],
    ] as [number, [number, number], "analyst" | "security"][]) {
      const h = new Humanoid(accent, !this.lowSpec, role);
      this.scene.add(h.root);
      this.squad.push({ h, slot, fireT: Math.random(), speed: 0 });
    }

    this.buildSentinels();
    this.buildTraces();

    this.ctx = {
      world: this.world,
      playerPos: this.player.pos,
      playerCentre: this.pCentre,
      playerCrouched: false,
      playerAlive: true,
      fireBolt: (from, at) => {
        this.bolts.fire(from, at, 0.07);
        this.sparks.flash(from, 0.5, 0xff5a2a, 0.12);
        sfx.bolt();
      },
      onAlert: (s) => this.onAlert(s),
    };

    if (!this.lowSpec) {
      const w = window.innerWidth, h = window.innerHeight;
      this.composer = new EffectComposer(
        this.renderer,
        new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }),
      );
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.6, 0.9));
      this.composer.addPass(
        new ShaderPass({
          uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
          vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
            void main(){ vec4 c = texture2D(tDiffuse, vUv);
              float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
              // cool shadows, warm highlights, a little more contrast, darkened corners
              c.rgb *= mix(vec3(0.9, 0.98, 1.1), vec3(1.07, 1.0, 0.92), smoothstep(0.03, 0.55, l));
              c.rgb = mix(vec3(l), c.rgb, 1.08);
              c.rgb *= smoothstep(-0.02, 0.2, l) * 0.25 + 0.8;
              vec2 q = vUv - 0.5;
              c.rgb *= 1.0 - 0.55 * smoothstep(0.35, 0.95, length(q * vec2(1.0, 0.8)) * 1.5);
              gl_FragColor = c; }`,
        }),
      );
      this.composer.addPass(new OutputPass());
    }

    this.placeSquad(0, 79);
    this.resize();
    this.bind();
    setCommandHandler((c) => this.command(c));
    this.timer.connect(document);
    this.renderer.setAnimationLoop(() => this.frame());
    (window as unknown as { __lf?: Game }).__lf = this;
  }

  // ---------- setup ----------

  private buildSentinels() {
    const add = (path: [number, number][], group: string, dormant = false) => {
      const s = new Sentinel(path, group, dormant, !this.lowSpec);
      this.sentinels.push(s);
      this.scene.add(s.root);
    };
    add([[22, -2], [40, -14], [34, 6]], "plaza");
    add([[-40, -42], [-24, -46], [-46, -20]], "tracks");
    add([[46, -13], [46, 7], [40, -3]], "hall");
    add([[56, -14.5], [88, -14.5]], "hall");
    add([[88, 4.5], [58, 4.5]], "hall");
    for (const p of [[-82, -91], [-75, -95], [-68, -91], [-88, -97], [-62, -97]] as [number, number][]) add([p], "nest", true);
    const c = SITES.cradle;
    add([[c.x - 12, c.z], [c.x, c.z - 12], [c.x + 12, c.z], [c.x, c.z + 12]], "cradle");
    add([[c.x + 12, c.z], [c.x, c.z + 12], [c.x - 12, c.z], [c.x, c.z - 12]], "cradle");
    add([[c.x - 6, c.z + 20], [c.x + 10, c.z + 22]], "cradle");
    add([[c.x + 4, c.z - 6], [c.x - 5, c.z + 5]], "cradle");
    add([[c.x - 20, c.z - 8]], "cradle2", true);
    add([[c.x + 21, c.z - 4]], "cradle2", true);
  }

  private buildTraces() {
    const k = this.lowSpec ? 0.45 : 1;
    const n = (c: number) => Math.round(c * k);
    const c = SITES.cradle;
    const defs: (TraceDef & { anchors: [number, number][] })[] = [
      {
        id: "crew", channel: "particles", age: 0, node: new THREE.Vector3(0, 0, 84),
        anchors: [[0, 82]],
        build: (b) => b.ribbon([[0, 87], [0, 79]], 0.9, n(200)).ribbon([[-0.5, 87], [-1.6, 81]], 0.9, n(160)).ribbon([[0.5, 87], [1.8, 81.5]], 0.9, n(160)),
      },
      {
        id: "footfall", channel: "particles", age: 0.3, node: SITES.plaza.clone(), clue: "footfall",
        anchors: [[-10, 36], [0, 20], [14, -2], [30, -30]],
        build: (b) => b.trail([[-12, 40], [0, 20], [14, -2], [30, -30]], 8, n(3200), { lift: 0.45, speed: 0.12, len: 3.5, size: 1.3 }),
      },
      {
        id: "footfall2", channel: "particles", age: 0.35, node: new THREE.Vector3(48, 0, -60),
        anchors: [[30, -30], [40, -46], [50, -62], [60, -82]],
        build: (b) => b.trail([[30, -30], [50, -62], [62, -86]], 5, n(1500), { lift: 0.45, speed: 0.12, len: 3.5, size: 1.3 }),
      },
      {
        id: "charges", channel: "particles", age: 0.3, node: new THREE.Vector3(-18.4, 0, 8), clue: "charges",
        anchors: [[-25, 6], [-18, 6]],
        build: (b) => {
          for (const [x, z] of [[-19.3, 0.3], [-19.3, 11.7], [-30.7, 0.3], [-30.7, 11.7]])
            for (let f = 0; f < 5; f++) b.burst(x, 2.5 + f * 4.5, z, 3.6, n(55), { up: 0.1, speed: 0.3, size: 1.5 });
        },
      },
      {
        id: "resin", channel: "scent", age: 0.5, node: new THREE.Vector3(69, 0, -3.5), clue: "resin",
        anchors: [[60, -5], [72, -5], [84, -5]],
        build: (b) => b.cloud(72, 1.6, -5, 16, 3.4, 10, n(1000)).ribbon([[55, -5], [70, -4], [88, -6]], 2.6, n(350)).ribbon([[58, 6], [72, 4], [86, -3]], 2.2, n(250)),
      },
      {
        id: "tracks", channel: "particles", age: 0.95, node: SITES.tracks.clone(), clue: "tracks",
        anchors: [[-70, -70], [-55, -52], [-34, -30], [-14, -4]],
        build: (b) =>
          b.trail([[-75, -76], [-55, -52], [-34, -30], [-14, -4], [-4, 12]], 1.4, n(900), { lift: 0.3, speed: 0.05, len: 2, size: 1.3 })
            .trail([[-71, -79], [-51, -55], [-30, -33], [-10, -7], [0, 9]], 1.4, n(900), { lift: 0.3, speed: 0.05, len: 2, size: 1.3 }),
      },
      {
        id: "toy", channel: "particles", age: 0.4, node: new THREE.Vector3(7, 0, 29), flavor: "toy",
        anchors: [[7, 29]],
        build: (b) => b.burst(7, heightAt(7, 29) + 0.3, 29, 0.9, n(90), { up: 0.5, speed: 0.15, size: 0.9 }),
      },
      {
        id: "meal", channel: "scent", age: 0.5, node: new THREE.Vector3(30, 0, 62), flavor: "meal",
        anchors: [[30, 62]],
        build: (b) => b.cloud(30, heightAt(30, 62) + 1.2, 62, 3.5, 2.5, 3.5, n(260)),
      },
      {
        id: "queue", channel: "particles", age: 0.4, node: new THREE.Vector3(57, 0, -76), flavor: "queue",
        anchors: [[57, -76]],
        build: (b) => b.trail([[50, -64], [57, -76], [61, -84]], 0.8, n(350), { lift: 0.4, speed: 0.04, len: 1.2 }),
      },
      {
        id: "garden", channel: "scent", age: 0.55, node: new THREE.Vector3(-44, 0, 34), flavor: "garden",
        anchors: [[-44, 34]],
        build: (b) => b.cloud(-44, heightAt(-44, 34) + 1, 34, 5, 2, 5, n(300)).ribbon([[-50, 30], [-44, 34], [-38, 40]], 1.6, n(160)),
      },
      {
        id: "ascent", channel: "scent", age: 0.15, node: c.clone(),
        anchors: [],
        build: (b) => {
          const y = heightAt(c.x, c.z);
          b.burst(c.x, y + 1, c.z, 26, n(1400), { up: 0.75, speed: 0.12, size: 2 });
          b.cloud(c.x, y + 1.4, c.z, 13, 3, 13, n(700));
        },
      },
    ];
    defs.forEach((d, i) => {
      const t = new Trace(d, 900 + i * 17);
      this.traces.push(t);
      this.anchors.set(d.id, d.anchors);
      this.scene.add(t.points, t.marker);
    });
  }

  private placeSquad(x: number, z: number) {
    this.player.pos.set(x, heightAt(x, z), z);
    this.player.yaw = this.camYaw = 0;
    this.squad.forEach((c, i) => {
      const px = x + (i ? 2 : -2), pz = z + 2.5;
      c.h.pos.set(px, heightAt(px, pz), pz);
      c.h.yaw = 0;
    });
  }

  // ---------- input ----------

  private onKey = (e: KeyboardEvent) => {
    const down = e.type === "keydown";
    const k = e.code;
    if (down && !e.repeat) {
      const phase = store.get().phase;
      if (phase === "dialogue") {
        if (k === "Space" || k === "Enter" || k === "KeyE") this.command({ type: "advance" });
        const d = store.get().dialogue;
        if (d?.choices) {
          if (k === "Digit1") this.command({ type: "choose", id: d.choices[0].id });
          if (k === "Digit2" && d.choices[1]) this.command({ type: "choose", id: d.choices[1].id });
        }
      } else if (phase === "playing") {
        if (k === "KeyQ") this.scan();
        if (k === "KeyE") this.interact();
        if (k === "KeyC" || k === "ControlLeft") this.crouched = !this.crouched;
        if (k === "Digit1") this.setChannel("particles");
        if (k === "Digit2") this.setChannel("scent");
        if (k === "Digit3") this.setChannel("heat");
        if (k === "KeyP") this.command({ type: "pause" });
      } else if (phase === "paused" && (k === "KeyP" || k === "Enter")) this.command({ type: "resume" });
      if (k === "KeyM") this.command({ type: "toggleMute" });
    }
    if (k === "Space" || k === "Tab" || k.startsWith("Arrow")) e.preventDefault();
    if (down) this.keys.add(k);
    else this.keys.delete(k);
  };
  private onMouseMove = (e: MouseEvent) => {
    if (document.pointerLockElement !== this.canvas) return;
    this.look(e.movementX * 0.0023, e.movementY * 0.0023);
  };
  private onMouseDown = (e: MouseEvent) => {
    if (this.touch) return;
    if (store.get().phase !== "playing") return;
    if (document.pointerLockElement !== this.canvas) {
      this.lock();
      return;
    }
    if (e.button === 0) this.fireDown = true;
  };
  private onMouseUp = () => {
    if (!this.touch) this.fireDown = false;
  };
  private onLockChange = () => {
    const locked = document.pointerLockElement === this.canvas;
    store.set({ pointerLocked: locked });
    if (!locked) this.fireDown = false;
  };
  private onBlur = () => {
    this.keys.clear();
    this.fireDown = false;
    if (store.get().phase === "playing") this.command({ type: "pause" });
  };
  private onResize = () => this.resize();

  private bind() {
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKey);
    window.addEventListener("mousemove", this.onMouseMove);
    this.canvas.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    document.addEventListener("pointerlockchange", this.onLockChange);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("resize", this.onResize);
  }

  private lock() {
    if (this.touch) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {});
    } catch {
      /* the browser refused; the player can click the view to try again */
    }
  }
  private unlock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  private look(dx: number, dy: number) {
    this.camYaw -= dx;
    this.camPitch = Math.max(-1.05, Math.min(0.95, this.camPitch - dy));
  }

  private resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    // keep the horizontal view usable on tall phone screens
    this.camera.fov = w < h ? 78 : 62;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
  }

  // ---------- commands from the UI ----------

  private command(c: Command) {
    switch (c.type) {
      case "start":
        initAudio();
        this.checkpoint.set(0, 0, 79);
        store.set({ phase: "playing" });
        this.play("intro", (choice) => {
          this.approach = choice ?? "careful";
          this.play(choice === "ready" ? "introReady" : "introCareful", () => {
            this.stage = "tutorial";
            this.objective("Pulse the scanner", null);
          });
        });
        break;
      case "advance":
        this.advance();
        break;
      case "choose":
        this.advance(c.id);
        break;
      case "submitBoard":
        this.theory = { who: c.who, where: c.where };
        store.set({ boardOpenable: false, phase: "playing" });
        sfx.record();
        this.checkpoint.copy(this.player.pos);
        if (c.where === "cradle") {
          this.play("boardCradle", () => {
            this.stage = "goCradle";
            this.objective("Follow the trails north-east to the cradle", SITES.cradle);
          });
        } else {
          this.play("boardBreach", () => {
            this.stage = "goBreach";
            this.objective("Go to the western breach", SITES.breach);
          });
        }
        break;
      case "closeBoard":
        store.set({ phase: "playing" });
        this.lock();
        break;
      case "pause":
        if (store.get().phase === "playing") {
          store.set({ phase: "paused" });
          this.unlock();
        }
        break;
      case "resume":
        if (store.get().phase === "paused") {
          store.set({ phase: "playing" });
          this.lock();
        }
        break;
      case "restart":
        window.location.reload();
        break;
      case "toggleMute": {
        const m = !store.get().muted;
        setMuted(m);
        store.set({ muted: m });
        break;
      }
      case "scan":
        this.scan();
        break;
      case "interact":
        this.interact();
        break;
      case "crouch":
        this.crouched = !this.crouched;
        break;
      case "cycleChannel": {
        const u = store.get().unlocked;
        this.setChannel(u[(u.indexOf(store.get().channel) + 1) % u.length]);
        break;
      }
      case "fire":
        this.fireDown = c.down;
        break;
      case "move":
        this.moveX = c.x;
        this.moveY = c.y;
        break;
      case "look":
        this.look(c.dx * 0.0052, c.dy * 0.0052);
        break;
    }
  }

  // ---------- dialogue ----------

  private play(id: string, done?: (choice?: string) => void) {
    this.scene_ = { id, index: 0, done };
    this.fireDown = false;
    this.keys.clear();
    this.unlock();
    this.showLine();
  }
  private showLine() {
    const s = this.scene_!;
    const sc = SCENES[s.id];
    const last = s.index === sc.lines.length - 1;
    store.set({
      phase: "dialogue",
      prompt: null,
      hint: null,
      dialogue: { line: sc.lines[s.index], index: s.index, total: sc.lines.length, choices: last && sc.choices ? sc.choices : null },
    });
  }
  private advance(choice?: string) {
    const s = this.scene_;
    if (!s || store.get().phase !== "dialogue") return;
    const sc = SCENES[s.id];
    const last = s.index === sc.lines.length - 1;
    if (last && sc.choices && !choice) return;
    sfx.ui();
    if (!last) {
      s.index++;
      this.showLine();
      return;
    }
    this.scene_ = null;
    store.set({ phase: "playing", dialogue: null });
    s.done?.(choice);
    if (store.get().phase === "playing") this.lock();
  }

  private objective(text: string, target: THREE.Vector3 | null) {
    this.target = target;
    store.set({ objective: text });
  }
  private toast(text: string, seconds = 5) {
    this.toastT = seconds;
    store.set({ toast: { id: ++this.toastId, text } });
  }

  // ---------- actions ----------

  private setChannel(ch: Channel) {
    if (!store.get().unlocked.includes(ch)) {
      this.toast(ch === "heat" ? "Heat channel needs the ship's lab. Not on this landing." : "That channel is not fitted yet.", 3);
      return;
    }
    if (store.get().channel !== ch) sfx.ui();
    store.set({ channel: ch });
  }

  private scan() {
    if (store.get().phase !== "playing" || !this.alive || this.scanCd > 0) return;
    const ch = store.get().channel;
    this.scanCd = 3.5;
    const at = this.player.centre(V());
    this.pulse.fire(at, SCAN_RADIUS, CHANNEL_HEX[ch]);
    sfx.scan();
    let woke = 0;
    for (const t of this.traces) {
      if (t.def.channel !== ch || t.def.id === "ascent") continue;
      const anchors = this.anchors.get(t.def.id) ?? [];
      if (anchors.some(([x, z]) => Math.hypot(x - at.x, z - at.z) < SCAN_RADIUS)) {
        t.wake(at, 16);
        woke++;
      }
    }
    // the cost: anything close enough hears the pulse
    let heard = 0;
    for (const s of this.sentinels) {
      if (!s.alive || s.state === "dormant" || s.state === "alert") continue;
      const d = Math.hypot(s.pos.x - at.x, s.pos.z - at.z);
      if (d < 13) {
        s.alertTo(this.player.pos, this.ctx);
        heard++;
      } else if (d < SCAN_HEAR) {
        s.investigate(this.player.pos);
        heard++;
      }
    }
    if (heard) this.toast("The pulse was heard. Sentinels are coming to look.", 4);
    else if (!woke && this.stage !== "tutorial") this.toast("Nothing on this channel here.", 2.5);

    if (this.stage === "tutorial") {
      this.stage = "explore";
      window.setTimeout(() => {
        if (this.disposed) return;
        this.play("firstScan", () => this.objective(this.exploreText(), null));
      }, 1600);
    }
  }

  private exploreText() {
    const n = store.get().clues.length;
    if (n >= CLUES_NEEDED) return "Open the deduction board at the lander";
    return `Find and record traces of what happened (${n}/${CLUES_NEEDED})`;
  }

  /** What the interact button would do right now. */
  private interactable(): { label: string; run: () => void } | null {
    const p = this.player.pos;
    const near = (v: THREE.Vector3, r: number) => Math.hypot(v.x - p.x, v.z - p.z) < r;
    if (!this.moduleTaken && near(SITES.module, 2.6)) {
      return {
        label: "Take the scanner module",
        run: () => {
          this.moduleTaken = true;
          this.world.modulePedestal.getObjectByName("core")!.visible = false;
          store.set({ unlocked: ["particles", "scent"], channel: "scent" });
          sfx.record();
          this.checkpoint.copy(this.player.pos);
          this.play("gotModule");
        },
      };
    }
    for (const t of this.traces) {
      if (!t.readable || !(t.def.clue || t.def.flavor)) continue;
      if (!near(t.def.node, 3.4)) continue;
      return {
        label: "Record this trace",
        run: () => {
          t.recorded = true;
          sfx.record();
          if (t.def.clue) {
            const clues = [...store.get().clues, t.def.clue];
            store.set({ clues });
            this.toast(`Recorded: ${CLUES[t.def.clue].title}. ${CLUES[t.def.clue].reading}`, 9);
            if (this.stage === "explore") this.objective(this.exploreText(), null);
          } else {
            const f = FLAVOR.find((x) => x.id === t.def.flavor);
            if (f) this.toast(f.text, 6);
          }
        },
      };
    }
    if (near(SITES.board, 3.2) && this.stage === "explore") {
      if (store.get().clues.length >= CLUES_NEEDED) {
        return {
          label: "Open the deduction board",
          run: () => {
            sfx.ui();
            this.unlock();
            store.set({ phase: "board", prompt: null, hint: null });
          },
        };
      }
    }
    if (near(SITES.cradle, 3.4)) {
      if (this.stage === "marker") {
        return {
          label: "Scan the marker",
          run: () => {
            const at = this.player.centre(V());
            this.pulse.fire(at, 44, CHANNEL_HEX.scent);
            sfx.scan();
            this.traces.find((t) => t.def.id === "ascent")!.wake(at, 9999);
            this.stage = "done";
            this.objective("", null);
            window.setTimeout(() => {
              if (this.disposed) return;
              this.play("marker", (choice) => {
                store.set({
                  phase: "ended",
                  ending: endingText({
                    approach: this.approach,
                    who: this.theory.who,
                    where: this.theory.where,
                    transmit: choice === "transmit",
                    detections: this.detections,
                  }),
                });
                this.unlock();
              });
            }, 3200);
          },
        };
      }
    }
    return null;
  }

  private interact() {
    if (store.get().phase !== "playing" || !this.alive) return;
    this.interactable()?.run();
  }

  private onAlert(s: Sentinel) {
    const already = this.sentinels.some((o) => o !== s && o.hostile);
    for (const o of this.sentinels) {
      if (o === s || !o.alive || o.state === "dormant") continue;
      if (o.pos.distanceTo(s.pos) < 34) o.alertTo(this.player.pos, this.ctx, true);
    }
    if (!already) {
      this.detections++;
      sfx.alert();
      this.toast("Detected.", 2.5);
    }
  }

  private shoot() {
    const cam = this.camera;
    const f = cam.getWorldDirection(V());
    const o = cam.position.clone().addScaledVector(f, this.camDist + 0.4);
    // aim assist: snap to a sentinel close to the crosshair
    const assist = Math.cos(this.touch ? 0.1 : 0.03);
    let best = -1, bestDot = assist;
    const c = V(), to = V();
    this.sentinels.forEach((s, i) => {
      if (!s.alive) return;
      s.centre(c);
      to.copy(c).sub(o);
      const d = to.length();
      if (d > 110) return;
      const dot = to.dot(f) / d;
      if (dot > bestDot) {
        bestDot = dot;
        best = i;
      }
    });
    const dir = f.clone();
    if (best >= 0) dir.copy(this.sentinels[best].centre(c)).sub(o).normalize();
    dir.x += (Math.random() - 0.5) * 0.012;
    dir.y += (Math.random() - 0.5) * 0.012;
    dir.z += (Math.random() - 0.5) * 0.012;
    dir.normalize();

    let dist = Math.min(120, this.world.raycast(o.x, o.y, o.z, dir.x + 1e-6, dir.y + 1e-6, dir.z + 1e-6, 120));
    let hit: Sentinel | null = null;
    for (const s of this.sentinels) {
      if (!s.alive) continue;
      const t = raySphere(o, dir, s.centre(c), 0.9);
      if (t >= 0 && t < dist) {
        dist = t;
        hit = s;
      }
    }
    const end = o.clone().addScaledVector(dir, dist);
    const muzzle = this.player.muzzle.getWorldPosition(V());
    // cover between the muzzle and the aim point stops the round
    const md = end.clone().sub(muzzle);
    const ml = md.length();
    md.divideScalar(ml);
    const block = this.world.raycast(muzzle.x, muzzle.y, muzzle.z, md.x + 1e-6, md.y + 1e-6, md.z + 1e-6, ml);
    if (block < ml - 0.2) {
      end.copy(muzzle).addScaledVector(md, block);
      hit = null;
    }
    this.sparks.tracer(muzzle, end, 0xffd9a0);
    this.sparks.flash(muzzle, 0.22, 0xffb060, 0.06);
    sfx.shot();
    this.recoil = 0.022;
    if (hit) {
      const killed = hit.damage(12, this.ctx);
      this.sparks.flash(end, killed ? 2.2 : 0.4, killed ? 0xff8a3a : 0x7fe9ff, killed ? 0.4 : 0.12);
      store.set({ hitMarker: store.get().hitMarker + 1 });
      if (killed) sfx.kill();
      else sfx.hit();
    } else if (dist < 120) this.sparks.flash(end, 0.25, 0xffe0b0, 0.1);
    // gunfire is loud
    for (const s of this.sentinels) {
      if (s.alive && s.state !== "dormant" && !s.hostile && s.pos.distanceTo(this.player.pos) < 40) s.investigate(this.player.pos);
    }
  }

  // ---------- frame ----------

  private frame() {
    this.timer.update();
    const dt = Math.min(0.05, this.timer.getDelta());
    this.elapsed += dt;
    const phase = store.get().phase;
    if (phase === "playing") this.simulate(dt);
    else if (phase === "title") this.titleCamera();
    else this.poseOnly(dt);

    const h = this.renderer.domElement.height;
    for (const t of this.traces) t.update(dt, this.elapsed, h);
    this.pulse.update(dt);
    this.sparks.update(dt);
    this.world.update(this.elapsed, this.camera.position);
    this.updateWaypoint(phase === "playing");
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) store.set({ toast: null });
    }

    this.sun.position.copy(SUN_DIR).multiplyScalar(130).add(this.player.pos);
    this.sun.target.position.copy(this.player.pos);
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private titleCamera() {
    const a = this.elapsed * 0.12;
    const y = heightAt(0, 84);
    this.camera.position.set(-7.5 + Math.sin(a) * 1.6, y + 2.2 + Math.sin(a * 0.7) * 0.25, 88);
    this.camera.lookAt(5, y + 5.5, 30);
    this.player.animate(0.016, 0, false);
    this.squad.forEach((c) => c.h.animate(0.016, 0, false));
  }

  private poseOnly(dt: number) {
    this.player.animate(dt, 0, this.crouched);
    this.squad.forEach((c) => c.h.animate(dt, 0, this.crouched));
    this.updateCamera(dt);
  }

  private simulate(dt: number) {
    const p = this.player;
    // --- movement ---
    let ix = this.moveX, iy = this.moveY;
    const K = this.keys;
    if (K.has("KeyW") || K.has("ArrowUp")) iy += 1;
    if (K.has("KeyS") || K.has("ArrowDown")) iy -= 1;
    if (K.has("KeyD") || K.has("ArrowRight")) ix += 1;
    if (K.has("KeyA") || K.has("ArrowLeft")) ix -= 1;
    const mag = Math.min(1, Math.hypot(ix, iy));
    let speed = 0;
    if (this.alive && mag > 0.08) {
      const sprint = (K.has("ShiftLeft") || K.has("ShiftRight") || (this.touch && mag > 0.92)) && !this.crouched && !this.fireDown;
      speed = (this.crouched ? 2.3 : sprint ? 7.4 : 4.6) * mag;
      const a = Math.atan2(ix, iy);
      const dirYaw = this.camYaw - a;
      const fx = -Math.sin(dirYaw), fz = -Math.cos(dirYaw);
      p.pos.x += fx * speed * dt;
      p.pos.z += fz * speed * dt;
      this.world.resolve(p.pos, 0.45);
      if (!this.fireDown) p.yaw = turn(p.yaw, dirYaw, dt * 10);
    }
    if (this.fireDown && this.alive) p.yaw = turn(p.yaw, this.camYaw, dt * 16);
    p.pos.y = heightAt(p.pos.x, p.pos.z);
    this.speed = speed;
    p.animate(dt, speed, this.crouched);
    p.centre(this.pCentre);

    // --- firing ---
    this.fireCd -= dt;
    if (this.fireDown && this.alive && this.fireCd <= 0) {
      this.fireCd = 0.115;
      this.shoot();
    }
    this.recoil *= Math.max(0, 1 - dt * 14);
    this.scanCd = Math.max(0, this.scanCd - dt);

    // --- sentinels ---
    this.ctx.playerCrouched = this.crouched;
    this.ctx.playerAlive = this.alive;
    let aware = 0, hostile = false, risk = false;
    for (const s of this.sentinels) {
      s.update(dt, this.ctx);
      if (!s.alive || s.state === "dormant") continue;
      if (s.hostile) hostile = true;
      else aware = Math.max(aware, s.awareness);
      if (Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z) < SCAN_HEAR) risk = true;
    }
    this.bolts.update(
      dt, this.world, this.pCentre, this.alive ? 0.55 : -1,
      () => this.hurt(13),
      (at) => this.sparks.flash(at, 0.35, 0xff7a3a, 0.14),
    );

    // --- squad ---
    this.updateSquad(dt, hostile);

    // --- health ---
    this.hurtT += dt;
    if (this.alive && this.hurtT > 5 && this.hp < 100) this.hp = Math.min(100, this.hp + dt * 14);
    if (!this.alive) {
      this.deadT += dt;
      if (this.deadT > 2.6) this.respawn();
    }

    this.story(hostile);
    this.updateCamera(dt);

    // --- HUD ---
    const act = this.alive ? this.interactable() : null;
    store.set({
      health: Math.round(this.hp),
      crouched: this.crouched,
      scanCooldown: 1 - this.scanCd / 3.5,
      awareness: Math.round(aware * 20) / 20,
      alert: hostile,
      scanRisk: risk,
      prompt: act?.label ?? null,
      hint: act ? null : this.hint(),
      hitFlash: Math.max(0, Math.round((1 - this.hurtT / 0.5) * 10) / 10),
    });
  }

  /** The scanner tingles near something worth a pulse. */
  private hint(): string | null {
    const p = this.player.pos;
    const s = store.get();
    for (const t of this.traces) {
      if (t.recorded || !(t.def.clue || t.def.flavor)) continue;
      const near = (this.anchors.get(t.def.id) ?? []).some(([x, z]) => Math.hypot(x - p.x, z - p.z) < 20);
      if (!near) continue;
      if (t.readable) return "Trace visible. Walk to the marker to record it";
      if (!s.unlocked.includes(t.def.channel)) continue;
      if (t.def.channel !== s.channel) return "The scanner stirs on another channel";
      if (this.scanCd <= 0) return "The scanner stirs. Something lingers here";
    }
    return null;
  }

  private hurt(n: number) {
    if (!this.alive) return;
    this.hp -= n;
    this.hurtT = 0;
    sfx.hurt();
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deadT = 0;
      this.fireDown = false;
      this.toast("You are down. The squad is pulling you back.", 3);
    }
  }

  private respawn() {
    this.alive = true;
    this.hp = 100;
    this.crouched = false;
    this.bolts.clear();
    const c = this.checkpoint;
    this.placeSquad(c.x, c.z);
    for (const s of this.sentinels) {
      const woken = (s.group === "nest" && this.nestWoken) || (s.group === "cradle2" && this.reinforced);
      s.reset();
      if (woken) s.wake();
    }
  }

  private updateSquad(dt: number, hostile: boolean) {
    const p = this.player;
    const c = V(), from = V();
    this.squad.forEach((m) => {
      const h = m.h;
      // formation slot behind the leader
      const cs = Math.cos(p.yaw), sn = Math.sin(p.yaw);
      const sx = p.pos.x + m.slot[0] * cs + m.slot[1] * sn;
      const sz = p.pos.z - m.slot[0] * sn + m.slot[1] * cs;
      const dx = sx - h.pos.x, dz = sz - h.pos.z;
      const d = Math.hypot(dx, dz);
      // pick a target
      let tgt: Sentinel | null = null, best = 34;
      h.centre(from);
      for (const s of this.sentinels) {
        if (!s.alive || s.state === "dormant") continue;
        if (!s.hostile && this.approach !== "ready") continue;
        s.centre(c);
        const sd = c.distanceTo(from);
        if (sd >= best) continue;
        const dir = c.clone().sub(from).divideScalar(sd);
        if (this.world.raycast(from.x, from.y, from.z, dir.x + 1e-6, dir.y + 1e-6, dir.z + 1e-6, sd) < sd - 0.5) continue;
        best = sd;
        tgt = s;
      }
      let speed = 0;
      const hold = tgt && hostile && d < 12;
      if (d > 45) {
        h.pos.set(sx, 0, sz);
      } else if (d > 1.1 && !hold) {
        speed = Math.min(d > 6 ? 7.6 : 4.8, d * 2.2);
        h.pos.x += (dx / d) * speed * dt;
        h.pos.z += (dz / d) * speed * dt;
        this.world.resolve(h.pos, 0.42);
        h.yaw = turn(h.yaw, Math.atan2(-dx, -dz), dt * 9);
      } else if (!tgt) h.yaw = turn(h.yaw, p.yaw, dt * 4);
      h.pos.y = heightAt(h.pos.x, h.pos.z);
      m.fireT -= dt;
      if (tgt && this.alive) {
        tgt.centre(c);
        if (speed < 1) h.yaw = turn(h.yaw, Math.atan2(-(c.x - h.pos.x), -(c.z - h.pos.z)), dt * 10);
        if (m.fireT <= 0) {
          m.fireT = 0.42 + Math.random() * 0.3;
          const muzzle = h.muzzle.getWorldPosition(V());
          const end = c.clone();
          const miss = Math.random() < 0.35;
          if (miss) end.add(V().set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3));
          this.sparks.tracer(muzzle, end, 0xbfe9ff);
          sfx.allyShot();
          if (!miss) {
            const killed = tgt.damage(6, this.ctx);
            this.sparks.flash(end, killed ? 2.2 : 0.3, killed ? 0xff8a3a : 0x7fe9ff, killed ? 0.4 : 0.1);
            if (killed) sfx.kill();
          }
        }
      }
      h.animate(dt, speed, this.crouched && !tgt);
      h.root.visible = h.pos.distanceTo(this.camera.position) > 2.6;
    });
  }

  private groupDead(...groups: string[]) {
    return this.sentinels.filter((s) => groups.includes(s.group)).every((s) => !s.alive);
  }

  private story(hostile: boolean) {
    const p = this.player.pos;
    const dist = (v: THREE.Vector3) => Math.hypot(v.x - p.x, v.z - p.z);
    if (!this.alive) return;

    if (!this.seenSentinel && this.stage !== "intro" && this.stage !== "tutorial") {
      const s = this.sentinels.find((x) => x.alive && x.state !== "dormant" && x.pos.distanceTo(p) < 44);
      if (s) {
        this.seenSentinel = true;
        if (!hostile) {
          this.play("firstSentinel");
          return;
        }
      }
    }
    if (this.stage === "explore") {
      const n = store.get().clues.length;
      if (n >= CLUES_NEEDED && !this.enoughShown && !hostile) {
        this.enoughShown = true;
        store.set({ boardOpenable: true });
        this.play("enoughClues", () => this.objective(this.exploreText(), SITES.board));
        return;
      }
      if (!this.enoughShown) this.target = this.nextLead();
    }
    const nestStirred = this.sentinels.some((s) => s.group === "nest" && s.state !== "dormant");
    if (!this.nestWoken && (dist(SITES.breach) < 24 || nestStirred)) {
      this.nestWoken = true;
      this.checkpoint.set(-66, 0, -48);
      for (const s of this.sentinels) {
        if (s.group !== "nest") continue;
        s.wake();
        s.alertTo(p, this.ctx, true);
      }
      this.detections++;
      sfx.alert();
      this.toast(`Bram: ${SCENES.breachAmbush.lines[0].text}`, 4);
    }
    if (this.stage === "goBreach" && this.nestWoken && this.groupDead("nest") && !hostile) {
      this.stage = "goCradle";
      this.checkpoint.copy(p);
      this.play("breachAfter", () => this.objective("Follow the trails north-east to the cradle", SITES.cradle));
      return;
    }
    const cradleKills = this.sentinels.filter((s) => s.group === "cradle" && !s.alive).length;
    if (!this.reinforced && cradleKills >= 2) {
      this.reinforced = true;
      for (const s of this.sentinels) {
        if (s.group !== "cradle2") continue;
        s.wake();
        s.alertTo(p, this.ctx, true);
      }
      this.toast("Tavi: More of them, waking up at the pylons!", 4);
    }
    if (this.stage === "goCradle" && dist(SITES.cradle) < 50) {
      this.stage = "cradleFight";
      this.checkpoint.copy(p);
      if (this.groupDead("cradle", "cradle2")) this.objective("Clear the cradle", SITES.cradle);
      else {
        this.play("cradleArrive", () => this.objective("Clear the sentinels guarding the cradle", SITES.cradle));
        return;
      }
    }
    if (this.stage === "cradleFight" && this.reinforced && this.groupDead("cradle", "cradle2")) {
      this.stage = "marker";
      this.checkpoint.copy(p);
      this.objective("Scan the marker at the centre of the cradle", SITES.cradle);
      this.toast("The cradle is quiet.", 3);
    }
  }

  /** Where the waypoint points while exploring: the nearest lead the scanner can read. */
  private nextLead(): THREE.Vector3 | null {
    const s = store.get();
    const p = this.player.pos;
    let best: THREE.Vector3 | null = null, bd = Infinity;
    for (const t of this.traces) {
      if (!t.def.clue || t.recorded) continue;
      const v = s.unlocked.includes(t.def.channel) ? t.def.node : SITES.module;
      const d = Math.hypot(v.x - p.x, v.z - p.z);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  private updateCamera(dt: number) {
    const p = this.player;
    const pitch = this.camPitch + this.recoil;
    const f = V().set(-Math.sin(this.camYaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(this.camYaw) * Math.cos(pitch));
    const rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
    const side = 0.72;
    const pivot = V().set(p.pos.x + rx * side, p.pos.y + 1.72 - p.crouch * 0.5, p.pos.z + rz * side);
    let want = (this.crouched ? 3.9 : 4.6) * (this.camera.aspect < 1 ? 1.15 : 1);
    const hit = this.world.raycast(pivot.x, pivot.y, pivot.z, -f.x + 1e-6, -f.y + 1e-6, -f.z + 1e-6, want + 0.3);
    if (hit < want + 0.3) want = Math.max(0.7, hit - 0.3);
    this.camDist += (want - this.camDist) * Math.min(1, dt * (want < this.camDist ? 30 : 6));
    const pos = pivot.clone().addScaledVector(f, -this.camDist);
    pos.y = Math.max(pos.y, heightAt(pos.x, pos.z) + 0.35);
    this.camera.position.copy(pos);
    this.camera.rotation.set(pitch, this.camYaw, 0, "YXZ");
    if (!this.alive) this.camera.rotation.z = Math.min(0.5, this.deadT * 0.4);
  }

  private updateWaypoint(show: boolean) {
    const el = this.waypoint;
    const t = this.target;
    if (!show || !t) {
      el.style.opacity = "0";
      return;
    }
    const v = V().set(t.x, heightAt(t.x, t.z) + 2.4, t.z);
    const d = Math.round(Math.hypot(t.x - this.player.pos.x, t.z - this.player.pos.z));
    if (d < 4) {
      el.style.opacity = "0";
      return;
    }
    v.project(this.camera);
    let x = v.x, y = v.y;
    if (v.z > 1) {
      x = -x;
      y = -1;
    }
    const m = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.82, 1);
    x /= m;
    y /= m;
    el.style.opacity = "1";
    el.style.transform = `translate(-50%, -50%) translate(${((x + 1) / 2) * window.innerWidth}px, ${((1 - y) / 2) * window.innerHeight}px)`;
    const label = el.lastElementChild;
    if (label && label.textContent !== `${d} m`) label.textContent = `${d} m`;
  }

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    setCommandHandler(null);
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKey);
    window.removeEventListener("mousemove", this.onMouseMove);
    this.canvas.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("resize", this.onResize);
    this.timer.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      mats.forEach((x) => x.dispose());
    });
    this.composer?.dispose();
    this.renderer.dispose();
  }
}

function turn(from: number, to: number, k: number) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + d * Math.min(1, k);
}

function raySphere(o: THREE.Vector3, d: THREE.Vector3, c: THREE.Vector3, r: number) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : cc < 0 ? 0 : -1;
}
