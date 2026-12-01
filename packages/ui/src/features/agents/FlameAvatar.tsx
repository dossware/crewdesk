import {
  type AgentLook,
  DEFAULT_FLAME_LOOK,
  type FlameColor,
  type FlameShape,
  type FlameStyle,
  parseFlameLook,
} from "@openbot/contracts/flame-avatar";
import type { JSX } from "@solidjs/web";
import { createUniqueId, For, Show } from "solid-js";
import "./flame-avatar.css";

export const FLAME_STYLE_LABELS: Record<FlameStyle, { en: string; th: string }> = {
  aura: { en: "Calm aura", th: "แสงนุ่ม" },
  blaze: { en: "Blaze", th: "ไฟโหม" },
  wisps: { en: "Wisps", th: "เส้นควัน" },
};

export const FLAME_COLOR_LABELS: Record<FlameColor, { en: string; th: string }> = {
  blue: { en: "Blue", th: "น้ำเงิน" },
  red: { en: "Red", th: "แดง" },
  purple: { en: "Purple", th: "ม่วง" },
  gold: { en: "Gold", th: "ทอง" },
};

export const FLAME_SHAPE_LABELS: Record<FlameShape, { en: string; th: string }> = {
  knight: { en: "Knight", th: "อัศวิน" },
  mage: { en: "Mage", th: "จอมเวท" },
  beast: { en: "Beast", th: "อสูร" },
  rogue: { en: "Rogue", th: "นักลอบ" },
};

const SHAPE_PATHS: Record<FlameShape, string> = {
  knight:
    "M32 10c6.2 0 11 4.4 11 10v3l6.5 5.5V43c0 8.2-6.4 14.5-17.5 16.5C21.9 57.5 15.5 51.2 15.5 43V28.5L22 23v-3c0-5.6 4.8-10 10-10Z",
  mage: "M32 7 46 22l-3 4 7 26c0 7.5-7.2 10.5-18 10.5S14 59.5 14 52l7-26-3-4Z",
  beast:
    "M20 20 15 8l10 9c2-5 6-7 7-7 1 0 5 2 7 7l10-9-5 12c8 6 9 20 5 31-3 7.5-16 10-17 10s-14-2.5-17-10c-4-11-3-25 5-31Z",
  rogue: "M29 11c7-2 14 4 12 11l7 6-1 24c-3 7-13 8-18 8s-13-3-15-9l-3-22 5-6c-2-8 4-13 13-12Z",
};

const EYE_LAYOUT: Record<FlameShape, { left: [number, number]; right: [number, number]; rx: number; ry: number }> = {
  knight: { left: [26, 22.5], right: [38, 22.5], rx: 2.1, ry: 1.15 },
  mage: { left: [25.5, 28], right: [38.5, 28], rx: 2.1, ry: 2.8 },
  beast: { left: [24, 28], right: [40, 28], rx: 2.6, ry: 2.2 },
  rogue: { left: [27, 26], right: [38.5, 25.2], rx: 1.9, ry: 2.4 },
};

const AURA_RINGS = [28, 22];
const BLAZE_PATHS = [
  "M18 46c-3-11 2-20 8-26-6 11 4 13 2 24-4 1-8 2-10 2Z",
  "M32 6c-7 11-4 22 0 30 4-8 8-16 2-30Z",
  "M46 46c3-12-3-21-8-27 6 12-4 14-2 25 4 1 8 2 10 2Z",
  "M24 50c-2-8 0-14 4-18-3 8 3 9 1 18Z",
  "M40 50c2-8 0-14-4-18 3 8-3 9-1 18Z",
];
const WISP_PATHS = [
  "M12 40c6-10 8-18 4-28 8 8 8 18 2 28Z",
  "M52 38c-6-9-6-18-1-28-8 7-9 17-3 28Z",
  "M22 14c-4-8 2-12 8-12-6 5-4 10-2 12Z",
];

export function resolveLook(look: AgentLook | string | null | undefined): AgentLook {
  if (look && typeof look === "object") return look;
  return parseFlameLook(look) ?? DEFAULT_FLAME_LOOK;
}

export function FlameAvatar(props: {
  look?: AgentLook | string | null;
  /** @deprecated use look */
  variant?: string;
  size?: "sm" | "md" | "lg" | "tile";
  class?: string;
  title?: string;
}): JSX.Element {
  const id = createUniqueId();
  const look = () => resolveLook(props.look ?? props.variant);
  return (
    <span
      class={`flame-avatar flame-avatar-${props.size ?? "md"} flame-color-${look().color}${props.class ? ` ${props.class}` : ""}`}
      data-style={look().style}
      data-color={look().color}
      data-shape={look().shape}
      title={props.title}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" class="flame-avatar-svg">
        <title>{props.title ?? `${look().style}.${look().color}.${look().shape}`}</title>
        <defs>
          <radialGradient id={`${id}-glow`} cx="50%" cy="58%" r="54%">
            <stop offset="0%" stop-color="var(--flame-hot)" stop-opacity="0.95" />
            <stop offset="55%" stop-color="var(--flame)" stop-opacity="0.5" />
            <stop offset="100%" stop-color="var(--flame)" stop-opacity="0" />
          </radialGradient>
          <linearGradient id={`${id}-body`} x1="32" y1="10" x2="32" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1c1e26" />
            <stop offset="55%" stop-color="#0b0c10" />
            <stop offset="100%" stop-color="#050507" />
          </linearGradient>
          <filter id={`${id}-soft`} x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="1.2" />
          </filter>
        </defs>
        <Show when={look().style === "aura"}>
          <g class="flame-style-aura">
            <circle cx="32" cy="34" r="30" fill={`url(#${id}-glow)`} class="flame-avatar-halo" />
            <For each={AURA_RINGS}>
              {(radius) => (
                <circle
                  class="flame-aura-ring"
                  cx="32"
                  cy="34"
                  r={radius}
                  fill="none"
                  stroke="var(--flame-hot)"
                  stroke-opacity="0.28"
                  stroke-width="1.2"
                />
              )}
            </For>
          </g>
        </Show>
        <Show when={look().style === "blaze"}>
          <g class="flame-style-blaze" filter={`url(#${id}-soft)`}>
            <circle cx="32" cy="36" r="24" fill={`url(#${id}-glow)`} class="flame-avatar-halo" />
            <For each={BLAZE_PATHS}>
              {(d, index) => <path class={`flame-wisp flame-wisp-${String.fromCharCode(97 + index())}`} d={d} />}
            </For>
          </g>
        </Show>
        <Show when={look().style === "wisps"}>
          <g class="flame-style-wisps" filter={`url(#${id}-soft)`}>
            <circle cx="32" cy="36" r="22" fill={`url(#${id}-glow)`} class="flame-avatar-halo" />
            <For each={WISP_PATHS}>
              {(d, index) => (
                <path class={`flame-wisp flame-trail flame-wisp-${String.fromCharCode(97 + index())}`} d={d} />
              )}
            </For>
          </g>
        </Show>
        <path class="flame-avatar-body" d={SHAPE_PATHS[look().shape]} fill={`url(#${id}-body)`} />
        <path
          class="flame-avatar-rim"
          d={SHAPE_PATHS[look().shape]}
          fill="none"
          stroke="var(--flame-hot)"
          stroke-opacity="0.38"
          stroke-width="1.15"
        />
        <g class="flame-avatar-eyes">
          <ellipse
            cx={EYE_LAYOUT[look().shape].left[0]}
            cy={EYE_LAYOUT[look().shape].left[1]}
            rx={EYE_LAYOUT[look().shape].rx}
            ry={EYE_LAYOUT[look().shape].ry}
          />
          <ellipse
            cx={EYE_LAYOUT[look().shape].right[0]}
            cy={EYE_LAYOUT[look().shape].right[1]}
            rx={EYE_LAYOUT[look().shape].rx}
            ry={EYE_LAYOUT[look().shape].ry}
          />
        </g>
      </svg>
    </span>
  );
}
