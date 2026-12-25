# The Long Forgetting

A third-person exploration game for the browser. Far in the future, a survey squad lands on a
ruined world with a scanner that reads what the past left in the air: particles, scent and heat.
The scanner gives traces, not answers. You read them, argue about them and commit to a theory.

This repository holds the first playable slice, **Landing Site One** (about 10–15 minutes):
explore the ruin, pulse the scanner, record traces, sneak or fight past the sentinels left on
guard, solve the deduction board, and reach one of several endings.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:3000.

## Controls

| Action | Keyboard and mouse | Phone |
| --- | --- | --- |
| Move / run | WASD or arrows, Shift | Left pad |
| Look | Mouse | Right side of the screen |
| Fire | Left click | Fire |
| Pulse the scanner | Q | Scan |
| Scanner channel | 1, 2 | Channel |
| Record a trace, use | E | Use |
| Crouch | C | Crouch |
| Pause / mute | P / M | Pause |

A scanner pulse is heard by nearby sentinels, so choose where you pulse.

## How it is built

- Next.js (App Router) and React for the page, HUD, dialogue and deduction board.
- three.js for the 3D scene. The world, characters and effects are generated in code;
  there are no downloaded art assets. Sound is synthesised with WebAudio.
- `src/game/story.ts` holds all text: crew, clues, board questions, scenes and endings.
- `src/game/world.ts` builds the site, `entities.ts` the squad and sentinels, `fx.ts` the scan
  traces, and `game.ts` runs the loop, input, combat and story stages.
- `src/game/store.ts` passes state and commands between the engine and the React UI.

## Assets and licences

- `public/models/soldier.glb` is the "Vanguard" character from Adobe Mixamo, taken from the
  three.js examples. Mixamo characters and animations are free to use in games, including
  commercial ones, but are not open source: do not redistribute the file on its own.
- `public/textures/*` are concrete, pavement and regolith maps from Poly Haven (CC0, public domain).
