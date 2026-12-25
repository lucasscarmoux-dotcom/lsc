"use client";

import dynamic from "next/dynamic";

// The game needs WebGL and the window, so it only ever renders in the browser.
const GameShell = dynamic(() => import("./GameShell"), {
  ssr: false,
  loading: () => <div className="boot">Landing…</div>,
});

export default function GameLoader() {
  return <GameShell />;
}
