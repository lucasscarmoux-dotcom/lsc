"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Game } from "@/game/game";
import { send, store, type UiState } from "@/game/store";
import { BOARD, CHANNEL_LABEL, CLUES, CLUE_ORDER, CREW, type Channel } from "@/game/story";

const useUi = () => useSyncExternalStore(store.subscribe, store.get, store.get);

export default function GameShell() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const waypoint = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const ui = useUi();

  useEffect(() => {
    if (!canvas.current || !waypoint.current) return;
    let game: Game | null = null;
    try {
      game = new Game(canvas.current, waypoint.current);
    } catch (e) {
      console.error(e);
      queueMicrotask(() => setFailed(true));
    }
    return () => {
      game?.dispose();
      store.reset();
    };
  }, []);

  if (failed) {
    return <div className="boot">This browser could not start WebGL, which the game needs.</div>;
  }

  return (
    <div className={`shell phase-${ui.phase}`}>
      <canvas ref={canvas} className="view" />
      <div ref={waypoint} className="waypoint">
        <i />
        <span />
      </div>
      {ui.phase === "playing" && <Hud ui={ui} />}
      {ui.phase === "playing" && ui.touch && <TouchControls ui={ui} />}
      {ui.phase === "dialogue" && ui.dialogue && <Dialogue ui={ui} />}
      {ui.phase === "board" && <Board ui={ui} />}
      {ui.phase === "title" && <Title touch={ui.touch} />}
      {ui.phase === "paused" && <Paused ui={ui} />}
      {ui.phase === "ended" && ui.ending && <Ending ui={ui} />}
      <div className="hurt" style={{ opacity: ui.hitFlash * 0.7 + (ui.health < 35 && ui.phase === "playing" ? 0.25 : 0) }} />
    </div>
  );
}

function Hud({ ui }: { ui: UiState }) {
  const state = ui.alert ? "detected" : ui.awareness > 0.05 ? "noticed" : "unseen";
  return (
    <div className="hud">
      <div className="objective">
        <label>Objective</label>
        <p>{ui.objective}</p>
        <small>
          Traces recorded {ui.clues.length}/{CLUE_ORDER.length}
        </small>
      </div>

      <div className={`stealth ${state}`}>
        <span>{state === "detected" ? "Detected" : state === "noticed" ? "Being noticed" : ui.crouched ? "Hidden, crouched" : "Unseen"}</span>
        <div className="meter">
          <b style={{ width: `${(ui.alert ? 1 : ui.awareness) * 100}%` }} />
        </div>
      </div>

      {ui.toast && (
        <div className="toast" key={ui.toast.id}>
          {ui.toast.text}
        </div>
      )}

      <div className="crosshair">
        <i key={ui.hitMarker} className={ui.hitMarker ? "hit" : ""} />
      </div>

      {!ui.touch && !ui.pointerLocked && <div className="clickhint">Click the view to take control</div>}

      <div className="prompt">
        {ui.prompt && !ui.touch && (
          <p className="act">
            {!ui.touch && <kbd>E</kbd>}
            {ui.prompt}
          </p>
        )}
        {!ui.prompt && ui.hint && <p className="hint">{ui.hint}</p>}
      </div>

      <div className="vitals">
        <div className="bar">
          <b style={{ width: `${ui.health}%` }} className={ui.health < 35 ? "low" : ""} />
        </div>
        <div className="names">
          <span style={{ color: CREW.noor.color }}>{CREW.noor.short}</span>
          <span style={{ color: CREW.tavi.color }}>{CREW.tavi.short}</span>
          <span style={{ color: CREW.bram.color }}>{CREW.bram.short}</span>
        </div>
      </div>

      <div className="scanner">
        <div className="channels">
          {(["particles", "scent", "heat"] as Channel[]).map((c, i) => (
            <span key={c} className={`${c} ${ui.channel === c ? "on" : ""} ${ui.unlocked.includes(c) ? "" : "locked"}`}>
              {!ui.touch && <kbd>{i + 1}</kbd>}
              {CHANNEL_LABEL[c]}
            </span>
          ))}
        </div>
        <div className={`charge ${ui.channel}`}>
          <b style={{ width: `${ui.scanCooldown * 100}%` }} />
        </div>
        <p className={ui.scanRisk ? "risk" : ""}>
          {!ui.touch && <kbd>Q</kbd>}
          {ui.scanRisk ? "A pulse will be heard from here" : ui.scanCooldown >= 1 ? "Scanner ready" : "Recharging"}
        </p>
      </div>
    </div>
  );
}

function TouchControls({ ui }: { ui: UiState }) {
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const [knob, setKnob] = useState<{ ox: number; oy: number; dx: number; dy: number } | null>(null);
  const looks = useRef(new Map<number, { x: number; y: number }>());

  const moveStart = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setKnob({ ox: e.clientX, oy: e.clientY, dx: 0, dy: 0 });
  };
  const moveMove = (e: React.PointerEvent) => {
    const s = stick.current;
    if (!s || s.id !== e.pointerId) return;
    let dx = e.clientX - s.x, dy = e.clientY - s.y;
    const m = Math.hypot(dx, dy), max = 56;
    if (m > max) {
      dx = (dx / m) * max;
      dy = (dy / m) * max;
    }
    setKnob({ ox: s.x, oy: s.y, dx, dy });
    send({ type: "move", x: dx / max, y: -dy / max });
  };
  const moveEnd = (e: React.PointerEvent) => {
    if (stick.current?.id !== e.pointerId) return;
    stick.current = null;
    setKnob(null);
    send({ type: "move", x: 0, y: 0 });
  };

  const lookStart = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const lookMove = (e: React.PointerEvent) => {
    const l = looks.current.get(e.pointerId);
    if (!l) return;
    send({ type: "look", dx: e.clientX - l.x, dy: e.clientY - l.y });
    l.x = e.clientX;
    l.y = e.clientY;
  };
  const lookEnd = (e: React.PointerEvent) => {
    looks.current.delete(e.pointerId);
  };
  const tap = (fn: () => void) => (e: React.PointerEvent) => {
    e.stopPropagation();
    fn();
  };

  return (
    <div className="touch">
      <div className="pad move" onPointerDown={moveStart} onPointerMove={moveMove} onPointerUp={moveEnd} onPointerCancel={moveEnd}>
        {knob && (
          <div className="stick" style={{ left: knob.ox, top: knob.oy }}>
            <i style={{ transform: `translate(${knob.dx}px, ${knob.dy}px)` }} />
          </div>
        )}
      </div>
      <div className="pad look" onPointerDown={lookStart} onPointerMove={lookMove} onPointerUp={lookEnd} onPointerCancel={lookEnd} />
      <button className="tb pause" onPointerDown={tap(() => send({ type: "pause" }))} aria-label="Pause">
        II
      </button>
      <button
        className="tb fire"
        onPointerDown={(e) => {
          lookStart(e);
          send({ type: "fire", down: true });
        }}
        onPointerMove={lookMove}
        onPointerUp={(e) => {
          lookEnd(e);
          send({ type: "fire", down: false });
        }}
        onPointerCancel={(e) => {
          lookEnd(e);
          send({ type: "fire", down: false });
        }}
      >
        Fire
      </button>
      <button className={`tb scan ${ui.channel}`} onPointerDown={tap(() => send({ type: "scan" }))}>
        Scan
      </button>
      <button className={`tb crouch ${ui.crouched ? "on" : ""}`} onPointerDown={tap(() => send({ type: "crouch" }))}>
        {ui.crouched ? "Stand" : "Crouch"}
      </button>
      {ui.unlocked.length > 1 && (
        <button className={`tb chan ${ui.channel}`} onPointerDown={tap(() => send({ type: "cycleChannel" }))}>
          {CHANNEL_LABEL[ui.channel]}
        </button>
      )}
      {ui.prompt && (
        <button className="tb use" onPointerDown={tap(() => send({ type: "interact" }))}>
          {ui.prompt}
        </button>
      )}
    </div>
  );
}

function Dialogue({ ui }: { ui: UiState }) {
  const d = ui.dialogue!;
  const who = d.line.who === "system" ? null : CREW[d.line.who];
  return (
    <div className="dialogue" onClick={() => !d.choices && send({ type: "advance" })}>
      <div className="panel">
        {who ? (
          <label style={{ color: who.color }}>{who.name}</label>
        ) : (
          <label className="sys">Log</label>
        )}
        <p className={who ? "" : "sys"}>{d.line.text}</p>
        {d.choices ? (
          <div className="choices">
            {d.choices.map((c, i) => (
              <button
                key={c.id}
                onClick={(e) => {
                  e.stopPropagation();
                  send({ type: "choose", id: c.id });
                }}
              >
                {!ui.touch && <kbd>{i + 1}</kbd>}
                {c.label}
              </button>
            ))}
          </div>
        ) : (
          <button className="next">
            Continue {!ui.touch && <kbd>Space</kbd>}
          </button>
        )}
        <small>
          {d.index + 1} / {d.total}
        </small>
      </div>
    </div>
  );
}

function Board({ ui }: { ui: UiState }) {
  const [pick, setPick] = useState<Record<string, string>>({});
  const ready = BOARD.every((q) => pick[q.id]);
  return (
    <div className="overlay board">
      <div className="sheet">
        <header>
          <label>Deduction board</label>
          <h2>What happened here?</h2>
          <p>
            The scanner gave you traces, not answers. Each trace can be read more than one way. Commit to a theory and the squad
            moves on it.
          </p>
        </header>
        <div className="cols">
          <section className="evidence">
            <h3>
              Recorded traces ({ui.clues.length}/{CLUE_ORDER.length})
            </h3>
            {CLUE_ORDER.map((id) => {
              const c = CLUES[id];
              if (!ui.clues.includes(id))
                return (
                  <article key={id} className="missing">
                    <h4>Not found</h4>
                    <p>There is another trace somewhere on the site.</p>
                  </article>
                );
              return (
                <article key={id} className={c.channel}>
                  <h4>
                    {c.title} <em>{CHANNEL_LABEL[c.channel]} · {c.age}</em>
                  </h4>
                  <p>{c.reading}</p>
                  <ul>
                    {c.takes.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </section>
          <section className="theory">
            {BOARD.map((q) => (
              <fieldset key={q.id}>
                <legend>{q.prompt}</legend>
                {q.options.map((o) => {
                  const have = o.support.filter((s) => ui.clues.includes(s));
                  return (
                    <button key={o.id} className={pick[q.id] === o.id ? "on" : ""} onClick={() => setPick({ ...pick, [q.id]: o.id })}>
                      <span>{o.label}</span>
                      <small>
                        {have.length
                          ? `Can be argued from: ${have.map((s) => CLUES[s].title.toLowerCase()).join(", ")}`
                          : "Nothing you recorded points this way"}
                      </small>
                    </button>
                  );
                })}
              </fieldset>
            ))}
            <div className="actions">
              <button className="ghost" onClick={() => send({ type: "closeBoard" })}>
                Keep looking
              </button>
              <button className="primary" disabled={!ready} onClick={() => send({ type: "submitBoard", who: pick.who, where: pick.where })}>
                Commit to this theory
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Controls({ touch }: { touch: boolean }) {
  if (touch)
    return (
      <ul className="controls">
        <li><b>Left thumb</b> Move. Push all the way to run</li>
        <li><b>Right thumb</b> Look. Hold Fire and drag to aim</li>
        <li><b>Scan</b> Pulse the scanner. Sentinels nearby will hear it</li>
        <li><b>Crouch</b> Halves how far sentinels can see you</li>
      </ul>
    );
  return (
    <ul className="controls">
      <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Move · <kbd>Shift</kbd> Run · <kbd>C</kbd> Crouch</li>
      <li><kbd>Mouse</kbd> Look · <kbd>Left click</kbd> Fire</li>
      <li><kbd>Q</kbd> Pulse the scanner · <kbd>1</kbd><kbd>2</kbd> Channel</li>
      <li><kbd>E</kbd> Record a trace, use · <kbd>P</kbd> Pause · <kbd>M</kbd> Mute</li>
    </ul>
  );
}

function Title({ touch }: { touch: boolean }) {
  return (
    <div className="overlay title">
      <div className="card">
        <label>Landing site one</label>
        <h1>The Long Forgetting</h1>
        <p>
          A city-sized ruin, forty-one thousand light-years from home. Your scanner cannot show you the past. It shows what the
          past left in the air. Read it, argue about it, and decide what happened.
        </p>
        <button className="primary" onClick={() => send({ type: "start" })}>
          Begin the landing
        </button>
        <Controls touch={touch} />
      </div>
    </div>
  );
}

function Paused({ ui }: { ui: UiState }) {
  return (
    <div className="overlay paused">
      <div className="card">
        <label>Paused</label>
        <h2>{ui.objective || "The Long Forgetting"}</h2>
        <div className="actions">
          <button className="primary" onClick={() => send({ type: "resume" })}>
            Resume
          </button>
          <button className="ghost" onClick={() => send({ type: "toggleMute" })}>
            {ui.muted ? "Sound on" : "Sound off"}
          </button>
          <button className="ghost" onClick={() => send({ type: "restart" })}>
            Restart
          </button>
        </div>
        <Controls touch={ui.touch} />
      </div>
    </div>
  );
}

function Ending({ ui }: { ui: UiState }) {
  const e = ui.ending!;
  return (
    <div className="overlay ending">
      <div className="card">
        <label>End of the landing</label>
        <h1>{e.title}</h1>
        {e.paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <ul className="facts">
          {e.facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <button className="primary" onClick={() => send({ type: "restart" })}>
          Land again
        </button>
      </div>
    </div>
  );
}
