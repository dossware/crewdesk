export const FLAME_STYLES = ["aura", "blaze", "wisps"] as const;
export const FLAME_COLORS = ["blue", "red", "purple", "gold"] as const;
export const FLAME_SHAPES = ["knight", "mage", "beast", "rogue"] as const;

export type FlameStyle = (typeof FLAME_STYLES)[number];
export type FlameColor = (typeof FLAME_COLORS)[number];
export type FlameShape = (typeof FLAME_SHAPES)[number];

export interface AgentLook {
  style: FlameStyle;
  color: FlameColor;
  shape: FlameShape;
}

export const DEFAULT_FLAME_LOOK: AgentLook = { style: "aura", color: "blue", shape: "knight" };
export const DEFAULT_FLAME_LOOK_ID = "aura.blue.knight";
export const FLAME_SEED_PREFIX = "flame:";

function includesValue<T extends string>(items: readonly T[], value: string): value is T {
  return items.some((item) => item === value);
}

export function isFlameStyle(value: unknown): value is FlameStyle {
  return typeof value === "string" && includesValue(FLAME_STYLES, value);
}

export function isFlameColor(value: unknown): value is FlameColor {
  return typeof value === "string" && includesValue(FLAME_COLORS, value);
}

export function isFlameShape(value: unknown): value is FlameShape {
  return typeof value === "string" && includesValue(FLAME_SHAPES, value);
}

export function parseFlameLook(value: unknown): AgentLook | null {
  if (typeof value !== "string") return null;
  let raw = value.trim().toLowerCase();
  if (raw.startsWith(FLAME_SEED_PREFIX)) raw = raw.slice(FLAME_SEED_PREFIX.length);
  const parts = raw.split(/[.:-]/u).filter((part) => part.length > 0);
  if (parts.length !== 3) return null;
  const style = parts[0];
  const color = parts[1];
  const shape = parts[2];
  if (!isFlameStyle(style) || !isFlameColor(color) || !isFlameShape(shape)) return null;
  return { style, color, shape };
}

export function encodeFlameLook(look: AgentLook): string {
  return `${look.style}.${look.color}.${look.shape}`;
}

export function flameAvatarSeed(look: AgentLook): string {
  return `${FLAME_SEED_PREFIX}${look.style}-${look.color}-${look.shape}`;
}

export function storedFlameLook(value: unknown): string | null {
  const look = parseFlameLook(value);
  return look ? encodeFlameLook(look) : null;
}

function pick<T>(items: readonly T[], index: number, fallback: T): T {
  const item = items[index % items.length];
  return item ?? fallback;
}

export function lookFromAgentId(id: string): AgentLook {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const unsigned = hash >>> 0;
  return {
    style: pick(FLAME_STYLES, unsigned, DEFAULT_FLAME_LOOK.style),
    color: pick(FLAME_COLORS, Math.floor(unsigned / FLAME_STYLES.length), DEFAULT_FLAME_LOOK.color),
    shape: pick(
      FLAME_SHAPES,
      Math.floor(unsigned / (FLAME_STYLES.length * FLAME_COLORS.length)),
      DEFAULT_FLAME_LOOK.shape,
    ),
  };
}

export function randomFlameLook(random: () => number = Math.random): AgentLook {
  const clamp = (length: number) => Math.min(length - 1, Math.max(0, Math.floor(random() * length)));
  return {
    style: pick(FLAME_STYLES, clamp(FLAME_STYLES.length), DEFAULT_FLAME_LOOK.style),
    color: pick(FLAME_COLORS, clamp(FLAME_COLORS.length), DEFAULT_FLAME_LOOK.color),
    shape: pick(FLAME_SHAPES, clamp(FLAME_SHAPES.length), DEFAULT_FLAME_LOOK.shape),
  };
}

export function resolveFlameLook(value: AgentLook | string | null | undefined): AgentLook {
  if (value && typeof value === "object") return value;
  return parseFlameLook(value) ?? DEFAULT_FLAME_LOOK;
}
