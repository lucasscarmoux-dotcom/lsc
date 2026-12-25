// Story content for the landing-site slice of The Long Forgetting.
// Everything the player reads lives here so it can be rewritten without touching the engine.

export type Channel = "particles" | "scent" | "heat";

export const CHANNEL_LABEL: Record<Channel, string> = {
  particles: "Particles",
  scent: "Scent",
  heat: "Heat",
};

export const CREW = {
  noor: { name: "Capt. Noor Halvard", short: "Noor", color: "#ff9d4d" },
  tavi: { name: "Tavi Osei", short: "Tavi", color: "#5fe3ff" },
  bram: { name: "Bram Kessler", short: "Bram", color: "#ffd84d" },
} as const;
export type Speaker = keyof typeof CREW | "system";

export interface Clue {
  id: string;
  channel: Channel;
  title: string;
  /** What the scanner actually measured. */
  reading: string;
  /** The two ways the crew reads it. Neither is confirmed here. */
  takes: [string, string];
  age: string;
}

export const CLUES: Record<string, Clue> = {
  footfall: {
    id: "footfall",
    channel: "particles",
    title: "The plaza footfall",
    reading:
      "Thousands of footfall trails cross the plaza. Every one of them runs the same way: north-east, toward the cradle. The spacing is even. Nobody ran.",
    takes: [
      "Tavi: People who walk like that have somewhere to be.",
      "Bram: Or someone is marching them.",
    ],
    age: "Deep layer, well preserved",
  },
  charges: {
    id: "charges",
    channel: "particles",
    title: "The tower columns",
    reading:
      "Blast residue sits inside the load-bearing columns, floor after floor, in a clean sequence. Nothing struck this tower from outside. It was brought down from within.",
    takes: [
      "Tavi: That is how you take down your own building.",
      "Bram: Or how you sabotage someone else's.",
    ],
    age: "Deep layer, well preserved",
  },
  resin: {
    id: "resin",
    channel: "scent",
    title: "The archive hall",
    reading:
      "Human scent on every surface, and no fear markers anywhere. Over it lies a burned resin, sweet and heavy. The shelves were emptied by hand, in order.",
    takes: [
      "Tavi: You burn resin like that at a farewell.",
      "Bram: You also burn it to keep a crowd calm.",
    ],
    age: "Deep layer, faint",
  },
  tracks: {
    id: "tracks",
    channel: "particles",
    title: "The machine tracks",
    reading:
      "Sentinel alloy dust runs in a broad lane between the western breach and the plaza. It is the oldest trace on the site and the direction of travel is gone.",
    takes: [
      "Bram: They came in through the wall. That is an assault lane.",
      "Tavi: Or they walked out to it, and have stood guard ever since.",
    ],
    age: "Deepest layer, fragmentary",
  },
};

export const CLUE_ORDER = ["footfall", "charges", "resin", "tracks"];
export const CLUES_NEEDED = 3;

export interface BoardOption {
  id: string;
  label: string;
  /** Clue ids that can be read as support. */
  support: string[];
}
export interface BoardQuestion {
  id: "who" | "where";
  prompt: string;
  options: BoardOption[];
}

export const BOARD: BoardQuestion[] = [
  {
    id: "who",
    prompt: "Who brought the city down?",
    options: [
      { id: "attack", label: "An attacker from outside", support: ["tracks"] },
      { id: "self", label: "The people who lived here", support: ["charges", "resin"] },
      { id: "machines", label: "Their own machines turned on them", support: ["tracks", "charges"] },
    ],
  },
  {
    id: "where",
    prompt: "Where did the people go?",
    options: [
      { id: "breach", label: "Out through the western breach, fleeing", support: ["tracks"] },
      { id: "cradle", label: "North-east to the cradle, in order", support: ["footfall", "resin"] },
      { id: "nowhere", label: "Nowhere. They were taken at the breach", support: ["tracks", "footfall"] },
    ],
  },
];

export interface Line {
  who: Speaker;
  text: string;
}
export interface Choice {
  id: string;
  label: string;
}
export interface Scene {
  lines: Line[];
  choices?: Choice[];
}

export const SCENES: Record<string, Scene> = {
  intro: {
    lines: [
      { who: "system", text: "Survey vessel Meridian. Lander down on an uncharted world, 41,000 light-years past the last human beacon." },
      { who: "bram", text: "No life signs. No signals. Just a city-sized grave." },
      { who: "tavi", text: "Then the scanner earns its keep. It won't show us what happened, Captain. It shows what was left in the air: dust, scent, heat. We do the rest." },
      { who: "bram", text: "Every pulse lights us up for anything still listening. I'd rather walk in with rifles up." },
      { who: "noor", text: "How do we go in?" },
    ],
    choices: [
      { id: "careful", label: "Scanner first. Hold fire unless we are seen." },
      { id: "ready", label: "Weapons ready. Shoot anything that moves." },
    ],
  },
  introCareful: {
    lines: [
      { who: "tavi", text: "Thank you. Start with a pulse right here, so you know what a clean reading looks like." },
      { who: "bram", text: "Your call. I'll keep my finger off the trigger. For now." },
    ],
  },
  introReady: {
    lines: [
      { who: "bram", text: "That's what I wanted to hear." },
      { who: "tavi", text: "Fine. But pulse the scanner here first, so you know what a clean reading looks like." },
    ],
  },
  firstScan: {
    lines: [
      { who: "tavi", text: "Three trails, minutes old, bright and sharp. That's us. Old traces will be fainter and broken up. The older, the less you can trust them." },
      { who: "noor", text: "Head for the plaza. Pulse wherever something looks wrong, and record what we find." },
    ],
  },
  firstSentinel: {
    lines: [
      { who: "bram", text: "Movement. Machine, floating, one eye. That thing is not human-built." },
      { who: "tavi", text: "And it's still on duty. Blue eye means it hasn't noticed us. Stay low, stay behind cover, and don't pulse the scanner near it." },
    ],
  },
  gotModule: {
    lines: [
      { who: "tavi", text: "A scent module. It's a scanner part, Captain. Older than ours, and it fits ours." },
      { who: "bram", text: "Why would an alien ruin have a part that fits our scanner?" },
      { who: "noor", text: "Scent channel is live. Pulse this hall." },
    ],
  },
  enoughClues: {
    lines: [
      { who: "tavi", text: "That's enough to argue about. The lander has a deduction board. Let's lay it out and commit to a theory before we walk any further in." },
      { who: "bram", text: "There may be more out here if you want to be sure. But the board will open now." },
    ],
  },
  boardBreach: {
    lines: [
      { who: "bram", text: "The breach. Told you. Whatever did this came through that wall." },
      { who: "tavi", text: "I don't like it. But it's a theory. West, then." },
    ],
  },
  boardCradle: {
    lines: [
      { who: "tavi", text: "The cradle. Every trail on the plaza points there." },
      { who: "bram", text: "If they left in order, somebody was keeping order. Rifles up when we get there." },
    ],
  },
  breachAmbush: {
    lines: [
      { who: "bram", text: "Nest! They were waiting behind the wall!" },
    ],
  },
  breachAfter: {
    lines: [
      { who: "tavi", text: "No human trace beyond the wall. None. Nobody fled this way, and nobody was taken." },
      { who: "bram", text: "So the machines walked out here and stood guard. Over an empty gap. I read it backwards." },
      { who: "noor", text: "We read it backwards. The trails on the plaza go north-east. To the cradle." },
    ],
  },
  cradleArrive: {
    lines: [
      { who: "tavi", text: "That ring is a launch cradle. Big enough to lift a population." },
      { who: "bram", text: "And guarded. Red eyes. They've seen us." },
    ],
  },
  marker: {
    lines: [
      { who: "system", text: "The marker stands untouched at the centre of the cradle. The scanner reaches deeper than it ever has." },
      { who: "tavi", text: "Captain. The scent on this stone is human. Not like human. Human. Our genome, to the last base. And it is forty thousand years old." },
      { who: "bram", text: "That's not possible. We'd remember building this." },
      { who: "tavi", text: "Would we? Forty thousand years. This was ours. Some of us stood here, burned resin for the ones staying behind, and went up." },
      { who: "noor", text: "They took the towers down behind them. And left machines to guard the road they took." },
      { who: "bram", text: "Then we're the ones who stayed. And forgot." },
      { who: "tavi", text: "The marker has a bearing cut into it. Another site. Fleet Command will want this. I'm not sure they should have it yet." },
    ],
    choices: [
      { id: "transmit", label: "Transmit everything to the Fleet." },
      { id: "keep", label: "Keep it within the crew until we know more." },
    ],
  },
};

export const FLAVOR: { id: string; channel: Channel; text: string }[] = [
  { id: "toy", channel: "particles", text: "A small object was set down here, carefully, and left." },
  { id: "meal", channel: "scent", text: "Cooked grain and smoke. A last meal, eaten outdoors." },
  { id: "queue", channel: "particles", text: "A line of people stood here a long time, shuffling forward." },
  { id: "garden", channel: "scent", text: "Crushed leaves. Someone walked through a garden one more time." },
];

export function endingText(opts: {
  approach: string;
  who: string;
  where: string;
  transmit: boolean;
  detections: number;
}): { title: string; paragraphs: string[]; facts: string[] } {
  const rightWho = opts.who === "self";
  const rightWhere = opts.where === "cradle";
  const paragraphs: string[] = [];
  if (rightWho && rightWhere) {
    paragraphs.push(
      "Your board held. The city was taken down by the people who built it, and they left by the cradle. The crew trusts your reading of the scanner.",
    );
  } else if (rightWhere) {
    paragraphs.push(
      "You found the road they took, but not who closed it behind them. The board was half right, and Tavi has started double-checking your readings.",
    );
  } else {
    paragraphs.push(
      "Your theory sent the squad into a sentinel nest at the breach. The truth was at the cradle all along. Bram blames himself. Tavi blames the board.",
    );
  }
  paragraphs.push(
    opts.transmit
      ? "The finding goes to the Fleet in full. By the time the Meridian breaks orbit, three warships have changed course toward the bearing on the marker."
      : "The finding stays aboard the Meridian. The log sent to the Fleet reads: ruins, origin unknown. The bearing on the marker is yours alone, for now.",
  );
  paragraphs.push(
    "Somewhere along that bearing is the next thing they left behind, and whoever they became.",
  );
  return {
    title: rightWho && rightWhere ? "The road they took" : rightWhere ? "Half a truth" : "Read backwards",
    paragraphs,
    facts: [
      opts.approach === "careful" ? "Went in scanner first" : "Went in weapons ready",
      `Theory: ${rightWho && rightWhere ? "correct" : rightWhere || rightWho ? "partly correct" : "wrong"}`,
      opts.transmit ? "Told the Fleet" : "Kept it within the crew",
      `Detected by sentinels ${opts.detections} time${opts.detections === 1 ? "" : "s"}`,
    ],
  };
}
