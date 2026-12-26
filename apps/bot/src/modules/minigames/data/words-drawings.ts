export interface DrawPuzzle {
  word: string;
  aliases: string[];
  hint: string;
  /** Layer 1 = rough silhouette, Layer 2 = structure, Layer 3 = full colorful art */
  layers: [string, string, string];
}

export const DRAW_PUZZLES: DrawPuzzle[] = [
  {
    word: "football",
    aliases: ["soccer", "soccer ball", "ball"],
    hint: "Sport / Object",
    layers: [
      `<circle cx="200" cy="140" r="90" fill="#f8fafc" stroke="#1e293b" stroke-width="6"/>`,
      `<polygon points="200,105 228,125 217,158 183,158 172,125" fill="#0f172a"/>`,
      `<line x1="200" y1="105" x2="200" y2="52" stroke="#0f172a" stroke-width="5"/><line x1="228" y1="125" x2="278" y2="108" stroke="#0f172a" stroke-width="5"/><line x1="172" y1="125" x2="122" y2="108" stroke="#0f172a" stroke-width="5"/><line x1="217" y1="158" x2="245" y2="215" stroke="#0f172a" stroke-width="5"/><line x1="183" y1="158" x2="155" y2="215" stroke="#0f172a" stroke-width="5"/>`,
    ],
  },
  {
    word: "rocket",
    aliases: ["spaceship"],
    hint: "Space Vehicle",
    layers: [
      `<path d="M200 35 C235 90 235 170 220 210 L180 210 C165 170 165 90 200 35 Z" fill="#e2e8f0" stroke="#0f172a" stroke-width="5"/>`,
      `<circle cx="200" cy="115" r="22" fill="#38bdf8" stroke="#0f172a" stroke-width="5"/><polygon points="175,175 140,220 180,210" fill="#ef4444" stroke="#0f172a" stroke-width="4"/><polygon points="225,175 260,220 220,210" fill="#ef4444" stroke="#0f172a" stroke-width="4"/>`,
      `<polygon points="186,212 200,265 214,212" fill="#f97316"/><polygon points="192,212 200,248 208,212" fill="#facc15"/>`,
    ],
  },
  {
    word: "pizza",
    aliases: ["pizza slice"],
    hint: "Food",
    layers: [
      `<polygon points="110,60 290,85 180,245" fill="#fde047" stroke="#b45309" stroke-width="6"/>`,
      `<path d="M105 60 Q200 35 295 85 L285 103 Q200 58 115 80 Z" fill="#d97706" stroke="#92400e" stroke-width="4"/>`,
      `<circle cx="178" cy="125" r="16" fill="#dc2626"/><circle cx="222" cy="120" r="14" fill="#dc2626"/><circle cx="188" cy="178" r="14" fill="#dc2626"/>`,
    ],
  },
  {
    word: "crown",
    aliases: ["king", "tiara"],
    hint: "Royalty",
    layers: [
      `<polygon points="95,205 110,95 160,150 200,75 240,150 290,95 305,205" fill="#facc15" stroke="#a16207" stroke-width="6"/>`,
      `<rect x="95" y="195" width="210" height="28" rx="6" fill="#eab308" stroke="#a16207" stroke-width="5"/>`,
      `<circle cx="200" cy="148" r="12" fill="#ef4444"/><circle cx="145" cy="168" r="10" fill="#3b82f6"/><circle cx="255" cy="168" r="10" fill="#22c55e"/>`,
    ],
  },
  {
    word: "house",
    aliases: ["home", "cabin"],
    hint: "Building",
    layers: [
      `<rect x="120" y="130" width="160" height="120" fill="#fef3c7" stroke="#78350f" stroke-width="6"/>`,
      `<polygon points="95,135 200,45 305,135" fill="#dc2626" stroke="#7f1d1d" stroke-width="6"/>`,
      `<rect x="180" y="180" width="40" height="70" fill="#92400e"/><rect x="138" y="155" width="32" height="32" fill="#38bdf8" stroke="#0f172a" stroke-width="3"/><rect x="230" y="155" width="32" height="32" fill="#38bdf8" stroke="#0f172a" stroke-width="3"/>`,
    ],
  },
  {
    word: "trophy",
    aliases: ["cup", "world cup"],
    hint: "Award",
    layers: [
      `<path d="M135 60 L265 60 L245 155 C235 185 165 185 155 155 Z" fill="#facc15" stroke="#a16207" stroke-width="6"/>`,
      `<rect x="188" y="175" width="24" height="45" fill="#eab308" stroke="#a16207" stroke-width="4"/><rect x="150" y="220" width="100" height="25" rx="5" fill="#78350f"/>`,
      `<path d="M138 75 C100 75 100 135 148 135" fill="none" stroke="#eab308" stroke-width="8"/><path d="M262 75 C300 75 300 135 252 135" fill="none" stroke="#eab308" stroke-width="8"/>`,
    ],
  },
  {
    word: "turtle",
    aliases: ["tortoise"],
    hint: "Reptile / Mascot",
    layers: [
      `<path d="M120 175 C120 100 280 100 280 175 Z" fill="#16a34a" stroke="#14532d" stroke-width="6"/>`,
      `<circle cx="302" cy="155" r="24" fill="#4ade80" stroke="#14532d" stroke-width="5"/><rect x="135" y="175" width="28" height="40" rx="10" fill="#4ade80" stroke="#14532d" stroke-width="4"/><rect x="235" y="175" width="28" height="40" rx="10" fill="#4ade80" stroke="#14532d" stroke-width="4"/>`,
      `<circle cx="310" cy="148" r="5" fill="#0f172a"/><polygon points="200,115 230,135 220,165 180,165 170,135" fill="#15803d" stroke="#14532d" stroke-width="3"/>`,
    ],
  },
  {
    word: "umbrella",
    aliases: ["parasol"],
    hint: "Weather Gear",
    layers: [
      `<path d="M90 155 C90 65 310 65 310 155 Z" fill="#3b82f6" stroke="#1e3a8a" stroke-width="6"/>`,
      `<line x1="200" y1="68" x2="200" y2="235" stroke="#78350f" stroke-width="7"/>`,
      `<path d="M200 235 C200 262 232 262 232 240" fill="none" stroke="#78350f" stroke-width="7" stroke-linecap="round"/>`,
    ],
  },
  {
    word: "snowman",
    aliases: ["frosty"],
    hint: "Winter",
    layers: [
      `<circle cx="200" cy="200" r="55" fill="#f8fafc" stroke="#94a3b8" stroke-width="5"/><circle cx="200" cy="128" r="38" fill="#f8fafc" stroke="#94a3b8" stroke-width="5"/>`,
      `<circle cx="200" cy="76" r="26" fill="#f8fafc" stroke="#94a3b8" stroke-width="5"/><rect x="172" y="46" width="56" height="10" fill="#0f172a"/><rect x="182" y="20" width="36" height="28" fill="#0f172a"/>`,
      `<polygon points="200,76 232,82 200,88" fill="#f97316"/><circle cx="190" cy="68" r="3.5" fill="#0f172a"/><circle cx="209" cy="68" r="3.5" fill="#0f172a"/>`,
    ],
  },
  {
    word: "volcano",
    aliases: ["mountain", "eruption"],
    hint: "Nature / Geology",
    layers: [
      `<polygon points="80,250 175,110 225,110 320,250" fill="#78350f" stroke="#451a03" stroke-width="6"/>`,
      `<path d="M175 110 C190 95 210 95 225 110 L215 155 L200 130 L185 150 Z" fill="#ef4444"/>`,
      `<circle cx="190" cy="72" r="20" fill="#cbd5e1"/><circle cx="215" cy="52" r="26" fill="#94a3b8"/><circle cx="180" cy="40" r="14" fill="#f97316"/>`,
    ],
  },
];

export const SEMANTLE_WORDS: Array<{ word: string; hint: string; warm: string[]; hot: string[] }> = [
  { word: "stadium", hint: "Sports & Crowds", warm: ["grass", "seat", "ticket", "noise", "light"], hot: ["pitch", "arena", "goal", "fans", "match", "field"] },
  { word: "penalty", hint: "High-Pressure Moment", warm: ["whistle", "foul", "referee", "card", "box"], hot: ["kick", "goal", "keeper", "shootout", "spot", "save"] },
  { word: "volcano", hint: "Earth & Fire", warm: ["hill", "rock", "smoke", "island", "heat"], hot: ["lava", "magma", "mountain", "ash", "crater", "eruption"] },
  { word: "compass", hint: "Navigation", warm: ["travel", "ship", "path", "hike", "explore"], hot: ["north", "map", "needle", "direction", "south", "magnet"] },
  { word: "diamond", hint: "Sparkling Treasure", warm: ["gold", "rock", "mine", "hard", "crown"], hot: ["ring", "gem", "crystal", "jewel", "carat", "shine"] },
  { word: "pyramid", hint: "Ancient Desert Wonder", warm: ["stone", "sand", "king", "camel", "sun"], hot: ["egypt", "tomb", "pharaoh", "triangle", "giza", "sphinx"] },
  { word: "thunder", hint: "Stormy Sky", warm: ["cloud", "wind", "dark", "wet", "sky"], hot: ["lightning", "storm", "rain", "boom", "flash", "bolt"] },
  { word: "passport", hint: "Airport Essential", warm: ["ticket", "bag", "flight", "visa", "customs"], hot: ["travel", "border", "stamp", "country", "airport", "id"] },
  { word: "champion", hint: "Victory", warm: ["game", "team", "score", "play", "rank"], hot: ["winner", "trophy", "title", "medal", "gold", "league"] },
  { word: "telescope", hint: "Night Sky Tool", warm: ["night", "glass", "space", "dark", "eye"], hot: ["stars", "moon", "planet", "lens", "galaxy", "zoom"] },
];

export const REPLICA_CATEGORIES = [
  "Country", "Football Player", "Animal", "Food / Dish", "City", "Movie / Show",
  "Football Club", "Color", "Fruit / Vegetable", "Sport", "Music Artist", "Car Brand",
];

export const COLOR_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: "Crimson", hex: "#DC143C" },
  { name: "Turquoise", hex: "#40E0D0" },
  { name: "Lavender", hex: "#B57EDC" },
  { name: "Emerald", hex: "#10B981" },
  { name: "Amber", hex: "#F59E0B" },
  { name: "Cobalt", hex: "#1D4ED8" },
  { name: "Magenta", hex: "#EC4899" },
  { name: "Indigo", hex: "#4F46E5" },
  { name: "Coral", hex: "#FF7F50" },
  { name: "Teal", hex: "#0D9488" },
  { name: "Maroon", hex: "#800000" },
  { name: "Olive", hex: "#808000" },
  { name: "Violet", hex: "#8B5CF6" },
  { name: "Cyan", hex: "#06B6D4" },
  { name: "Silver", hex: "#94A3B8" },
  { name: "Gold", hex: "#EAB308" },
];

export const FIND_EMOJI_POOL = [
  "🐢", "⚽", "🏆", "🔥", "💎", "🍕", "🚀", "🦄", "🎯", "👑", "🍀", "⚡", "🎸", "🐼", "🦊", "🌊",
];

export const FAST_TYPE_PHRASES = [
  "turtle fc rules the pitch today",
  "top bins from outside the penalty box",
  "lightning fast reflexes win the trophy",
  "midnight derby under the stadium lights",
  "never bet against an underdog comeback",
  "golden boots and clean sheet victory",
  "extra time thriller in front of home fans",
  "quick fingers type faster than bots",
];

export const WORD_PUZZLES = [
  "championship", "goalkeeper", "tournament", "wonderkid", "pineapple",
  "thunderstorm", "skateboard", "astronaut", "watermelon", "microscope",
  "basketball", "adventure", "butterfly", "lightning", "volleyball",
];
