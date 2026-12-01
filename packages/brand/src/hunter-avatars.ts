export const HUNTER_AVATAR_PREFIX = "hunter:" as const;

export const HUNTER_RANKS = ["E", "D", "C", "B", "A", "S"] as const;
export type HunterRank = (typeof HUNTER_RANKS)[number];

export const HUNTER_AVATARS = [
  { id: "kael-vorn", rank: "S" },
  { id: "ryn-hale", rank: "A" },
  { id: "mira-solen", rank: "A" },
  { id: "sera-quinn", rank: "B" },
  { id: "bram-holt", rank: "B" },
  { id: "nyx-vale", rank: "S" },
  { id: "lior-ash", rank: "C" },
  { id: "vesper-kade", rank: "A" },
  { id: "idris-fen", rank: "E" },
  { id: "calla-rhys", rank: "B" },
  { id: "juno-marek", rank: "D" },
  { id: "torin-pell", rank: "C" },
] as const satisfies readonly { id: string; rank: HunterRank }[];

export type HunterAvatarId = (typeof HUNTER_AVATARS)[number]["id"];

const HUNTER_IDS = new Set<string>(HUNTER_AVATARS.map((hunter) => hunter.id));

export function isHunterAvatarId(value: string): value is HunterAvatarId {
  return HUNTER_IDS.has(value);
}

export function hunterAvatarSeed(id: HunterAvatarId): string {
  return `${HUNTER_AVATAR_PREFIX}${id}`;
}

export function hunterAvatarId(seed: string): HunterAvatarId | null {
  if (!seed.startsWith(HUNTER_AVATAR_PREFIX)) return null;
  const id = seed.slice(HUNTER_AVATAR_PREFIX.length);
  return isHunterAvatarId(id) ? id : null;
}

export function hunterAvatarSvg(id: HunterAvatarId): string {
  return PORTRAITS[id]();
}

const HUNTER_ACCENTS = {
  "kael-vorn": "#7ad7ff",
  "ryn-hale": "#9fd4ff",
  "mira-solen": "#d7b4ff",
  "sera-quinn": "#5ee0c2",
  "bram-holt": "#b89bff",
  "nyx-vale": "#e879f9",
  "lior-ash": "#7ee7ff",
  "vesper-kade": "#67e8f9",
  "idris-fen": "#86efac",
  "calla-rhys": "#93c5fd",
  "juno-marek": "#9ae6b4",
  "torin-pell": "#6eb6ff",
} as const satisfies Record<HunterAvatarId, string>;

export function hunterAccentColor(id: HunterAvatarId): string {
  return HUNTER_ACCENTS[id];
}

interface Bust {
  id: string;
  rank: HunterRank;
  rankFill: string;
  skyTop: string;
  skyBottom: string;
  skin: string;
  shade: string;
  collar: string;
  back: string;
  hairBack: string;
  hairFront: string;
  eyes: string;
  mouth: string;
  front: string;
  face?: { cx?: number; cy?: number; rx?: number; ry?: number };
  ears?: boolean;
}

function skyStops(top: string, bottom: string): string {
  return `<stop offset="0%" stop-color="${top}"/><stop offset="100%" stop-color="${bottom}"/>`;
}

function bust(spec: Bust): string {
  const clip = `hunter-clip-${spec.id}`;
  const sky = `hunter-sky-${spec.id}`;
  const face = {
    cx: spec.face?.cx ?? 40,
    cy: spec.face?.cy ?? 33,
    rx: spec.face?.rx ?? 15,
    ry: spec.face?.ry ?? 16.2,
  };
  const ears =
    spec.ears === false
      ? ""
      : `<ellipse cx="${face.cx - 14.6}" cy="${face.cy + 2}" rx="2.1" ry="3.1" fill="${spec.shade}"/>` +
        `<ellipse cx="${face.cx + 14.6}" cy="${face.cy + 2}" rx="2.1" ry="3.1" fill="${spec.shade}"/>`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">`,
    `<defs><radialGradient id="${sky}" cx="42%" cy="22%" r="78%">`,
    skyStops(spec.skyTop, spec.skyBottom),
    `</radialGradient><clipPath id="${clip}"><circle cx="40" cy="40" r="39.5"/></clipPath></defs>`,
    `<g clip-path="url(#${clip})">`,
    `<rect width="80" height="80" fill="url(#${sky})"/>`,
    spec.back,
    `<path d="M10 84c12-22 20-32 30-32s18 10 30 32" fill="${spec.collar}"/>`,
    `<path d="M33 48h14v14H33z" fill="${spec.shade}"/>`,
    `<ellipse cx="${face.cx}" cy="${face.cy}" rx="${face.rx}" ry="${face.ry}" fill="${spec.skin}"/>`,
    ears,
    spec.hairBack,
    spec.hairFront,
    spec.eyes,
    spec.mouth,
    spec.front,
    `<rect y="63" width="80" height="17" fill="#07080e" fill-opacity="0.92"/>`,
    `<text x="40" y="75.5" text-anchor="middle" fill="${spec.rankFill}" font-family="Inter, ui-sans-serif, sans-serif" font-size="13" font-weight="700">${spec.rank}</text>`,
    `</g>`,
    `<circle cx="40" cy="40" r="38.4" fill="none" stroke="${spec.rankFill}" stroke-opacity="0.75" stroke-width="1.7"/>`,
    `</svg>`,
  ].join("");
}

function glowEyes(left: number, right: number, glow: string, dark = "#0b1018", rightRy = 4.4): string {
  const eye = (cx: number, rx: number, ry: number) =>
    `<ellipse data-accent="" cx="${cx}" cy="33" rx="${rx + 1.5}" ry="${ry + 1.6}" fill="${glow}" opacity="0.28"/>` +
    `<ellipse cx="${cx}" cy="33" rx="${rx}" ry="${ry}" fill="${dark}"/>` +
    `<ellipse cx="${cx}" cy="33.2" rx="${rx * 0.52}" ry="${ry * 0.55}" fill="${glow}"/>` +
    `<ellipse cx="${cx}" cy="33.5" rx="${rx * 0.24}" ry="${ry * 0.3}" fill="#071018"/>` +
    `<circle cx="${cx - rx * 0.28}" cy="${33 - ry * 0.28}" r="0.75" fill="#ffffff"/>`;
  return eye(left, 4, 4.4) + eye(right, 4, rightRy);
}

function oneEye(cx: number, glow: string): string {
  return (
    `<ellipse data-accent="" cx="${cx}" cy="34" rx="6" ry="6.2" fill="${glow}" opacity="0.22"/>` +
    `<ellipse cx="${cx}" cy="34" rx="4.3" ry="4.7" fill="#071018"/>` +
    `<ellipse cx="${cx}" cy="34.2" rx="2.3" ry="2.6" fill="${glow}"/>` +
    `<ellipse cx="${cx}" cy="34.4" rx="1.05" ry="1.3" fill="#041018"/>` +
    `<circle cx="${cx - 1.2}" cy="32.6" r="0.85" fill="#ffffff"/>`
  );
}

function smile(color: string, lift = 2): string {
  return `<path d="M35 44c2.4 ${lift} 7.4 ${lift} 10 0" fill="none" stroke="${color}" stroke-width="0.95" stroke-linecap="round"/>`;
}

const RANK_FILL = {
  E: "#d08a45",
  D: "#7dcea0",
  C: "#6eb6ff",
  B: "#b89bff",
  A: "#ff6b7d",
  S: "#f2c14b",
} as const satisfies Record<HunterRank, string>;

function kaelVorn(): string {
  return bust({
    id: "kael-vorn",
    rank: "S",
    rankFill: RANK_FILL.S,
    skyTop: "#3a2d68",
    skyBottom: "#07060e",
    skin: "#e8d4c4",
    shade: "#c9ad98",
    collar: "#161222",
    back:
      `<path d="M6 70c8-16 6-26 14-30 1 8 8 10 8 18-8 2-16 6-22 12z" fill="#6a48e0" opacity="0.9"/>` +
      `<path d="M58 64c6-14 4-24 12-28 0 9 6 10 7 18-6 2-14 6-19 10z" fill="#8b6cff" opacity="0.75"/>` +
      `<path d="M28 8l2.2 7h-4.6zM38 4l2.6 9h-5.2zM50 8l2.2 7h-4.4z" fill="#241c38"/>` +
      `<path d="M29 12l1.2 4M39 8l1.4 5M51 12l1.2 4" stroke="#9ec6ff" stroke-width="0.8" fill="none"/>`,
    hairBack: `<path d="M20 40c-2-20 10-30 22-30 14 0 22 12 20 30-1 10-4 22-8 32l-6-16c2-10 2-20-2-28-6 6-12 4-16 0-2 8-4 16-4 24l-8 14c-2-10-2-18 2-26z" fill="#120e1c"/>`,
    hairFront:
      `<path d="M22 30c6-14 16-18 26-12 5 3 9 8 10 14-8-1-12 8-18 8-6-1-12-2-18-10z" fill="#1a1428"/>` +
      `<path d="M24 28c1 10 3 18 1 26-3-4-5-14-5-22 1-2 2-3 4-4z" fill="#0e0b16"/>`,
    eyes: oneEye(49, "#7ad7ff"),
    mouth: smile("#a56b5c", 1.4),
    front: `<path d="M36 40.5c2 1.2 5 1 7-0.2" fill="none" stroke="#c9a08c" stroke-width="0.6" stroke-linecap="round"/>`,
    ears: false,
  });
}

function rynHale(): string {
  return bust({
    id: "ryn-hale",
    rank: "A",
    rankFill: RANK_FILL.A,
    skyTop: "#243246",
    skyBottom: "#0a1018",
    skin: "#f0d2ba",
    shade: "#d2ae92",
    collar: "#1c2836",
    back:
      `<path d="M62 8c6 10 8 24 4 40" fill="none" stroke="#8ecbff" stroke-width="3" stroke-linecap="round"/>` +
      `<path d="M66 6l6 4-5 2z" fill="#d7ecff"/>` +
      `<path d="M58 52c8 2 14 8 16 16H52c2-6 4-12 6-16z" fill="#2a3a4e"/>`,
    hairBack: `<path d="M24 36c0-18 8-26 16-26s18 8 18 24c0 6-2 10-4 12-2-10-6-16-14-16s-12 6-14 16c-2-2-2-6-2-10z" fill="#c5ceda"/>`,
    hairFront:
      `<path d="M24 32c2-12 10-18 18-16 8 2 14 10 14 18-6-6-10-4-16-2-4 1-10 0-16 0z" fill="#e8eef6"/>` +
      `<path d="M30 22c2 6 1 10-1 12" fill="none" stroke="#9aa6b8" stroke-width="0.8"/>`,
    eyes: glowEyes(33.5, 46.5, "#9fd4ff"),
    mouth: smile("#b57868", 1.2),
    front:
      `<path d="M27 38c4 3 6 6 5 9" fill="none" stroke="#b46a62" stroke-width="0.8" stroke-linecap="round"/>` +
      `<path d="M22 58h36v6H22z" fill="#314256"/>` +
      `<path d="M24 58h6v6h-6z" fill="#8ecbff" opacity="0.8"/>`,
  });
}

function miraSolen(): string {
  return bust({
    id: "mira-solen",
    rank: "A",
    rankFill: RANK_FILL.A,
    skyTop: "#3a2158",
    skyBottom: "#100818",
    skin: "#f4d2c6",
    shade: "#e0b2a4",
    collar: "#241433",
    back:
      `<circle cx="64" cy="20" r="8" fill="#c084fc" opacity="0.35"/>` +
      `<circle cx="64" cy="20" r="4.2" fill="#f3e8ff"/>` +
      `<circle cx="64" cy="20" r="2" fill="#7c3aed"/>` +
      `<path d="M64 8v4M64 28v4M52 20h4M72 20h4" stroke="#e9d5ff" stroke-width="0.8"/>`,
    hairBack: `<path d="M18 42c-2-22 8-32 22-32 16 0 24 12 22 32-1 14-6 28-10 36l-7-18c3-8 4-16 2-24-8 4-16 2-20-2-1 8-2 16-4 24l-8 16c-2-8-3-20 3-32z" fill="#2a1844"/>`,
    hairFront:
      `<path d="M22 30c4-14 14-20 22-18 8 2 14 10 15 18-7-4-12 2-18 4-6-1-14-1-19-4z" fill="#4c2d74"/>` +
      `<path d="M40 16l2.2 5 5 1.2-4 3 1.4 5-4.6-2.8-4.6 2.8 1.4-5-4-3 5-1.2z" fill="#d7b4ff"/>`,
    eyes: glowEyes(33, 47, "#d7b4ff"),
    mouth: smile("#c48478", 1.6),
    front: `<path d="M34 50c4 3 8 3 12 0v8H34z" fill="#3a2158"/>`,
  });
}

function seraQuinn(): string {
  return bust({
    id: "sera-quinn",
    rank: "B",
    rankFill: RANK_FILL.B,
    skyTop: "#1c4a44",
    skyBottom: "#071412",
    skin: "#f7dccb",
    shade: "#e7c0ac",
    collar: "#f4efe4",
    back:
      `<ellipse cx="40" cy="22" rx="22" ry="8" fill="none" stroke="#f2c14b" stroke-width="1.4" opacity="0.85"/>` +
      `<ellipse cx="40" cy="22" rx="22" ry="8" fill="none" stroke="#8ef0d2" stroke-width="0.6" opacity="0.7"/>`,
    hairBack: `<path d="M22 36c0-16 8-24 18-24s18 8 18 22c0 8-2 14-6 18-4-8-8-12-12-12s-8 4-12 12c-4-4-6-10-6-16z" fill="#e7d09a"/>`,
    hairFront:
      `<path d="M24 32c3-12 12-18 20-16 6 2 12 8 13 16-8-2-12 4-16 4s-12-2-17-4z" fill="#f6e7bf"/>` +
      `<path d="M30 24c4 2 8 2 12 0" fill="none" stroke="#fff6df" stroke-width="1" stroke-linecap="round"/>`,
    eyes: glowEyes(33.5, 46.5, "#5ee0c2", "#12342e"),
    mouth: smile("#c98478", 2.4),
    front:
      `<ellipse cx="32" cy="40" rx="2.2" ry="1.2" fill="#f0a0a0" opacity="0.45"/>` +
      `<ellipse cx="48" cy="40" rx="2.2" ry="1.2" fill="#f0a0a0" opacity="0.45"/>` +
      `<path d="M28 56h24v8H28z" fill="#f7f1e4"/>` +
      `<path d="M36 56h8v3h-8z" fill="#f2c14b"/>`,
    face: { rx: 14.4, ry: 15.6 },
  });
}

function bramHolt(): string {
  const id = "bram-holt";
  const clip = `hunter-clip-${id}`;
  const sky = `hunter-sky-${id}`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">`,
    `<defs><radialGradient id="${sky}" cx="40%" cy="30%" r="75%">`,
    skyStops("#2c3348", "#090b12"),
    `</radialGradient><clipPath id="${clip}"><circle cx="40" cy="40" r="39.5"/></clipPath></defs>`,
    `<g clip-path="url(#${clip})">`,
    `<rect width="80" height="80" fill="url(#${sky})"/>`,
    `<path d="M4 18c16 4 22 20 18 36L6 70C2 50 0 32 4 18z" fill="#3c4860"/>`,
    `<path d="M8 24c10 2 14 12 12 24" fill="none" stroke="#b89bff" stroke-width="1.2" opacity="0.8"/>`,
    `<path d="M14 78c8-16 16-24 26-24s18 8 26 24" fill="#232838"/>`,
    `<path d="M18 70h44v10H18z" fill="#1a1e2a"/>`,
    `<ellipse cx="40" cy="36" rx="20" ry="22" fill="#2a3144"/>`,
    `<path d="M20 32c2-16 12-22 20-22s18 6 20 22v8H20z" fill="#3a445c"/>`,
    `<path d="M22 30c4-12 12-16 18-16s14 4 18 16" fill="none" stroke="#8d98b0" stroke-width="1.2"/>`,
    `<rect x="22" y="36" width="36" height="8" rx="2" fill="#120c1c"/>`,
    `<rect x="24" y="37.5" width="32" height="5" rx="1" fill="#b89bff"/>`,
    `<rect x="24" y="37.5" width="32" height="2" fill="#efe6ff" opacity="0.55"/>`,
    `<path d="M36 48h8v8h-8z" fill="#8a93a8"/>`,
    `<path d="M30 18h6l-2 6zM44 16h6l-2 7z" fill="#232838"/>`,
    `<rect y="63" width="80" height="17" fill="#07080e" fill-opacity="0.92"/>`,
    `<text x="40" y="75.5" text-anchor="middle" fill="${RANK_FILL.B}" font-family="Inter, ui-sans-serif, sans-serif" font-size="13" font-weight="700">B</text>`,
    `</g>`,
    `<circle cx="40" cy="40" r="38.4" fill="none" stroke="${RANK_FILL.B}" stroke-opacity="0.75" stroke-width="1.7"/>`,
    `</svg>`,
  ].join("");
}

function nyxVale(): string {
  return bust({
    id: "nyx-vale",
    rank: "S",
    rankFill: RANK_FILL.S,
    skyTop: "#3a1848",
    skyBottom: "#09060e",
    skin: "#d8b8a4",
    shade: "#b89080",
    collar: "#140e18",
    back: `<path d="M14 62l6-16 4 4-2 14z" fill="#2a2030"/><path d="M16 50l3 3" stroke="#e879f9" stroke-width="1.2"/>`,
    hairBack: `<path d="M16 46c0-28 10-36 24-36s26 10 26 32c0 14-4 24-8 30H22c-4-8-6-16-6-26z" fill="#120c16"/>`,
    hairFront:
      `<path d="M18 34c6-20 16-24 24-20 10 4 16 14 16 26-8-8-14-6-20-2-6 2-12 0-20-4z" fill="#1c1224"/>` +
      `<path d="M22 42c6 10 30 10 36 0v18c-8 6-28 6-36 0z" fill="#181018"/>`,
    eyes: glowEyes(33, 47, "#e879f9"),
    mouth: "",
    front:
      `<path d="M24 46c4 3 8 4 16 4s12-1 16-4v8c-6 4-26 4-32 0z" fill="#221828"/>` +
      `<path d="M30 48h20" stroke="#e879f9" stroke-width="0.7" opacity="0.7"/>`,
    ears: false,
  });
}

function liorAsh(): string {
  return bust({
    id: "lior-ash",
    rank: "C",
    rankFill: RANK_FILL.C,
    skyTop: "#1a3040",
    skyBottom: "#071018",
    skin: "#8d5534",
    shade: "#6e4126",
    collar: "#1a2830",
    back:
      `<path d="M8 20c14 2 18 18 10 36" fill="none" stroke="#c4a574" stroke-width="2.4" stroke-linecap="round"/>` +
      `<path d="M6 18c6 1 8 4 8 4" fill="none" stroke="#e6d2a8" stroke-width="1.2"/>` +
      `<path d="M18 54l8 4-2 6z" fill="#7ee7ff" opacity="0.85"/>`,
    hairBack: `<path d="M20 40c0-20 8-28 20-28 14 0 22 12 20 30-4 2-8-6-12-10-6 2-12 0-16 4-4-2-8-2-12 4z" fill="#1c140e"/>`,
    hairFront:
      `<path d="M22 28c8-8 28-8 36 2-10 2-14 8-18 8s-12-4-18-10z" fill="#2a1c14"/>` +
      `<path d="M26 24c6 6 8 14 6 20" fill="none" stroke="#3a281c" stroke-width="1.4"/>`,
    eyes: glowEyes(33, 47, "#7ee7ff", "#102028", 2.3),
    mouth: smile("#6a3c2c", 1.3),
    front: `<path d="M24 58h32v7H24z" fill="#24343c"/><path d="M36 58h8v3h-8z" fill="#7ee7ff" opacity="0.7"/>`,
  });
}

function vesperKade(): string {
  return bust({
    id: "vesper-kade",
    rank: "A",
    rankFill: RANK_FILL.A,
    skyTop: "#16324a",
    skyBottom: "#070d16",
    skin: "#e7c9a6",
    shade: "#c9a684",
    collar: "#152033",
    back:
      `<circle cx="40" cy="32" r="26" fill="none" stroke="#67e8f9" stroke-width="0.7" opacity="0.55" stroke-dasharray="2 3"/>` +
      `<circle cx="62" cy="18" r="5" fill="#a5f3fc" opacity="0.35"/>` +
      `<circle cx="62" cy="18" r="2.4" fill="#ecfeff"/>` +
      `<path d="M62 12v2M62 22v2M56 18h2M66 18h2" stroke="#cffafe" stroke-width="0.6"/>`,
    hairBack: `<path d="M24 34c0-16 8-22 16-22 9 0 16 6 16 18 0 4-1 8-3 10-2-8-6-12-13-12s-12 5-13 14c-2-2-3-6-3-8z" fill="#1a2233"/>`,
    hairFront:
      `<path d="M24 30c4-10 12-14 18-12 8 2 14 10 14 16-6-4-10 0-14 2-4-4-12-2-18-6z" fill="#243044"/>` +
      `<path d="M34 18c2 8 2 12 0 16" stroke="#67e8f9" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
    eyes: glowEyes(33.5, 46.5, "#67e8f9"),
    mouth: smile("#b98468", 1.5),
    front: `<path d="M30 54c4 4 16 4 20 0 2 4-2 8-10 8s-12-4-10-8z" fill="#1a2740"/>`,
  });
}

function idrisFen(): string {
  return bust({
    id: "idris-fen",
    rank: "E",
    rankFill: RANK_FILL.E,
    skyTop: "#243628",
    skyBottom: "#0c100e",
    skin: "#c9956c",
    shade: "#a87450",
    collar: "#3a2a1e",
    back:
      `<path d="M6 36c8-10 16-8 18 2 2-12 12-16 16-6-6 2-8 10-6 16-8 0-16-2-20-6-4 2-8 0-8-6z" fill="#4b5563"/>` +
      `<path d="M10 34c2-4 6-4 8-1" fill="none" stroke="#9aa3b2" stroke-width="0.7"/>` +
      `<circle cx="16" cy="38" r="1.1" fill="#d1fae5"/>` +
      `<path d="M8 30c4-6 8-6 10-2" fill="#374151"/>`,
    hairBack: `<path d="M24 34c0-14 8-20 16-20s16 6 16 18c0 4-2 8-4 10-4-8-8-10-12-10s-10 4-12 12c-2-2-4-6-4-10z" fill="#3f2e20"/>`,
    hairFront: `<path d="M24 30c6-10 14-12 20-8 4 2 8 8 8 12-8-2-12 2-16 2s-8-2-12-6z" fill="#4a3828"/>`,
    eyes: glowEyes(34, 46, "#86efac", "#102418"),
    mouth: smile("#8a5a40", 1.8),
    front: `<path d="M30 56h20v6H30z" fill="#5c4030"/><circle cx="40" cy="59" r="1.4" fill="#d08a45"/>`,
  });
}

function callaRhys(): string {
  return bust({
    id: "calla-rhys",
    rank: "B",
    rankFill: RANK_FILL.B,
    skyTop: "#243044",
    skyBottom: "#0c1018",
    skin: "#f0c8b4",
    shade: "#d7a892",
    collar: "#2a3344",
    back: `<path d="M18 60h44v8H18z" fill="#323c50"/><path d="M22 62h8v4h-8zM50 62h8v4h-8z" fill="#60a5fa" opacity="0.85"/>`,
    hairBack: `<path d="M22 36c0-16 8-24 18-24s18 8 18 22c0 6-2 12-5 16-4-6-8-8-13-8s-10 3-14 10c-3-4-4-10-4-16z" fill="#7a3028"/>`,
    hairFront:
      `<path d="M24 30c4-12 14-16 22-12 6 3 10 10 10 16-8-4-12 2-16 2-4-6-10-2-16-6z" fill="#9a4034"/>` +
      `<path d="M46 26c4 4 6 10 4 16" fill="none" stroke="#6d2822" stroke-width="1.3"/>`,
    eyes: glowEyes(33.5, 46.5, "#93c5fd"),
    mouth: smile("#b56d60", 1.2),
    front:
      `<path d="M34 18l3 4 4-1-2 4 3 3-5-1-3 3v-4l-4-2 4-1z" fill="#93c5fd"/>` +
      `<path d="M26 54h28v8H26z" fill="#2c3548"/>` +
      `<path d="M30 56h6l2 3-2 3h-6zM44 56h6l2 3-2 3h-6z" fill="none" stroke="#60a5fa" stroke-width="0.8"/>`,
  });
}

function junoMarek(): string {
  return bust({
    id: "juno-marek",
    rank: "D",
    rankFill: RANK_FILL.D,
    skyTop: "#1e3348",
    skyBottom: "#0a1218",
    skin: "#e4bc9c",
    shade: "#c89878",
    collar: "#1b2836",
    back: `<path d="M58 48l10 2-2 14-8-2z" fill="#9fb4c6"/><path d="M60 50l6 1" stroke="#d7e4ee" stroke-width="1"/>`,
    hairBack: `<path d="M22 32c2-14 10-20 18-20 10 0 18 8 18 20 0 2-6-4-10-2-4 4-8 2-12 0-4 4-8 2-14 2z" fill="#2a221c"/>`,
    hairFront:
      `<path d="M22 26l6 8-4 2 8-2 2 6 4-8 6 4 2-8 8 2-2-6-8 2-4-8-4 6-6-4z" fill="#3a3028"/>` +
      `<path d="M30 22l3 6M42 18l2 7M52 24l4 5" stroke="#4a3c32" stroke-width="1.2" fill="none"/>`,
    eyes: glowEyes(33.5, 46.5, "#9ae6b4", "#10241c"),
    mouth: smile("#b07860", 1.5),
    front: `<circle cx="40" cy="58" r="3" fill="#7dcea0"/><circle cx="40" cy="58" r="1.3" fill="#102018"/>`,
  });
}

function torinPell(): string {
  return bust({
    id: "torin-pell",
    rank: "C",
    rankFill: RANK_FILL.C,
    skyTop: "#2a3548",
    skyBottom: "#0c1018",
    skin: "#c4845c",
    shade: "#a46844",
    collar: "#334155",
    back:
      `<path d="M10 70L28 6" stroke="#dbeafe" stroke-width="2" stroke-linecap="round"/>` +
      `<path d="M10 70L28 6" stroke="#60a5fa" stroke-width="0.8"/>` +
      `<path d="M24 6l8 2-6 6z" fill="#e0f2fe"/>`,
    hairBack:
      `<path d="M24 34c0-14 8-20 16-20s16 6 16 18c0 4-2 8-4 10-4-8-8-10-12-10s-10 4-12 12c-2-2-4-6-4-10z" fill="#161616"/>` +
      `<path d="M36 8h8l-1 10h-6z" fill="#111"/>` +
      `<path d="M37 4h6l-1 6h-4z" fill="#0a0a0a"/>`,
    hairFront: `<path d="M26 30c4-8 10-10 14-8 6 2 10 8 10 14-6-4-10 0-14 1-4-4-8-3-10-7z" fill="#1c1c1c"/>`,
    eyes: glowEyes(33.5, 46.5, "#93c5fd"),
    mouth: smile("#8a5038", 1),
    front:
      `<path d="M22 54h36v10H22z" fill="#3f4d63"/>` +
      `<path d="M24 56h8v6h-8z" fill="#93c5fd" opacity="0.75"/>` +
      `<path d="M30 40c3 2 5 2 8 0" fill="none" stroke="#6a3c28" stroke-width="0.7"/>`,
    face: { rx: 16, ry: 16.4 },
  });
}

const PORTRAITS: Record<HunterAvatarId, () => string> = {
  "kael-vorn": kaelVorn,
  "ryn-hale": rynHale,
  "mira-solen": miraSolen,
  "sera-quinn": seraQuinn,
  "bram-holt": bramHolt,
  "nyx-vale": nyxVale,
  "lior-ash": liorAsh,
  "vesper-kade": vesperKade,
  "idris-fen": idrisFen,
  "calla-rhys": callaRhys,
  "juno-marek": junoMarek,
  "torin-pell": torinPell,
};
