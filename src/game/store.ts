// UI-facing game state. The engine writes it, React reads it through useSyncExternalStore.
import type { Channel, Choice, Line } from "./story";

export type Phase = "title" | "playing" | "dialogue" | "board" | "paused" | "ended";

export interface UiState {
  phase: Phase;
  objective: string;
  health: number;
  crouched: boolean;
  channel: Channel;
  unlocked: Channel[];
  scanCooldown: number; // 0..1, 1 = ready
  clues: string[];
  prompt: string | null;
  hint: string | null;
  toast: { id: number; text: string } | null;
  /** 0 = unseen, 0..1 = being noticed, 1 = detected */
  awareness: number;
  alert: boolean;
  /** a sentinel is close enough to hear a scan pulse */
  scanRisk: boolean;
  dialogue: { line: Line; index: number; total: number; choices: Choice[] | null } | null;
  boardOpenable: boolean;
  ending: { title: string; paragraphs: string[]; facts: string[] } | null;
  touch: boolean;
  pointerLocked: boolean;
  hitFlash: number;
  hitMarker: number;
  muted: boolean;
}

const initial: UiState = {
  phase: "title",
  objective: "",
  health: 100,
  crouched: false,
  channel: "particles",
  unlocked: ["particles"],
  scanCooldown: 1,
  clues: [],
  prompt: null,
  hint: null,
  toast: null,
  awareness: 0,
  alert: false,
  scanRisk: false,
  dialogue: null,
  boardOpenable: false,
  ending: null,
  touch: false,
  pointerLocked: false,
  hitFlash: 0,
  hitMarker: 0,
  muted: false,
};

let state: UiState = initial;
const listeners = new Set<() => void>();

export const store = {
  get: () => state,
  set(patch: Partial<UiState>) {
    let changed = false;
    for (const k in patch) {
      const key = k as keyof UiState;
      if (state[key] !== patch[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  reset() {
    state = { ...initial, touch: state.touch, muted: state.muted };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

/** Commands the UI sends to the engine. The engine registers the handler. */
export type Command =
  | { type: "start" }
  | { type: "advance" }
  | { type: "choose"; id: string }
  | { type: "submitBoard"; who: string; where: string }
  | { type: "closeBoard" }
  | { type: "resume" }
  | { type: "pause" }
  | { type: "restart" }
  | { type: "toggleMute" }
  | { type: "scan" }
  | { type: "interact" }
  | { type: "crouch" }
  | { type: "cycleChannel" }
  | { type: "fire"; down: boolean }
  | { type: "move"; x: number; y: number }
  | { type: "look"; dx: number; dy: number };

let handler: ((c: Command) => void) | null = null;
export function setCommandHandler(h: ((c: Command) => void) | null) {
  handler = h;
}
export function send(c: Command) {
  handler?.(c);
}
