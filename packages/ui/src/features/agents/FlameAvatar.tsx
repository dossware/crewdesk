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

/** Bold silhouettes: crest / horns / visor read at 28–40px. */
const SHAPE_PATHS: Record<FlameShape, string> = {
  knight:
    "M32 4l7 8 9-2-2 10 8 6v14c0 11-8 18-22 20S10 51 10 40V26l8-6-2-10 9 2Z",
  mage: "M32 3 49 21l-4 5 5 8 2 18c0 8-9 12-20 12S14 60 14 52l2-18 5-8-4-5Z",
  beast:
    "M18 18 8 4l14 10c3-7 8-10 10-10s7 3 10 10L56 4 46 18c10 7 12 22 7 34-4 9-19 12-21 12s-17-3-21-12c-5-12-3-27 7-34Z",
  rogue: "M22 8c10-6 22 1 22 12l10 5v8l-4 20c-3 9-16 11-22 11S14 62 12 52L8 32l4-7C10 15 14 10 22 8Z",
};

const CREST_PATHS: Record<FlameShape, string | null> = {
  knight: "M22 18h20l-2 5H24Z",
  mage: "M32 10l6 9H26Z",
  beast: "M20 22c4-3 8-4 12-4s8 1 12 4c-3 2-7 3-12 3s-9-1-12-3Z",
  rogue: "M18 20c5-2 10-1 14 2 4-3 9-4 14-2-4 4-9 6-14 6s-10-2-14-6Z",
};

const EYE_LAYOUT: Record<
  FlameShape,
  { left: [number, number]; right: [number, number]; rx: number; ry: number; slit?: boolean }
> = {
  knight: { left: [25, 27], right: [39, 27], rx: 3.2, ry: 1.35, slit: true },
  mage: { left: [24.5, 30], right: [39.5, 30], rx: 2.6, ry: 3.4 },
  beast: { left: [23, 30], right: [41, 30], rx: 3.1, ry: 2.4 },
  rogue: { left: [26, 28], right: [39, 27], rx: 2.4, ry: 2.8 },
};

const AURA_RINGS = [29, 23, 17];
const BLAZE_PATHS = [
  "M14 48c-4-14 1-24 9-31-7 13 5 15 2 28-4 1-8 3-11 3Z",
  "M32 2c-9 13-5 26 0 36 5-10 10-20 2-36Z",
  "M50 48c4-14-2-24-9-31 7 14-5 16-2 29 4 1 8 2 11 2Z",
  "M22 52c-3-10 0-17 5-22-4 10 4 11 1 22Z",
  "M42 52c3-10 0-17-5-22 4 10-4 11-1 22Z",
];
const WISP_PATHS = [
  "M8 42c8-12 10-22 4-34 11 9 11 22 3 34Z",
  "M56 40c-8-11-7-22 0-34-11 8-12 21-4 34Z",
  "M20 10c-5-10 3-14 10-14-7 6-5 12-2 14Z",
  "M44 12c5-9-2-13-8-13 6 5 5 11 2 13Z",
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
  const eyes = () => EYE_LAYOUT[look().shape];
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
          <radialGradient id={`${id}-glow`} cx="50%" cy="58%" r="58%">
            <stop offset="0%" stop-color="var(--flame-hot)" stop-opacity="1" />
            <stop offset="45%" stop-color="var(--flame)" stop-opacity="0.55" />
            <stop offset="100%" stop-color="var(--flame)" stop-opacity="0" />
          </radialGradient>
          <linearGradient id={`${id}-body`} x1="32" y1="6" x2="32" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#2a2e3a" />
            <stop offset="40%" stop-color="#12141c" />
            <stop offset="100%" stop-color="#050608" />
          </linearGradient>
          <radialGradient id={`${id}-eye`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
            <stop offset="35%" stop-color="var(--eye)" stop-opacity="1" />
            <stop offset="100%" stop-color="var(--flame-hot)" stop-opacity="0.85" />
          </radialGradient>
          <filter id={`${id}-soft`} x="-35%" y="-35%" width="170%" height="170%">
            <feGaussianBlur stdDeviation="1.4" />
          </filter>
          <filter id={`${id}-eye-glow`} x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="1.8" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <Show when={look().style === "aura"}>
          <g class="flame-style-aura">
            <circle cx="32" cy="34" r="31" fill={`url(#${id}-glow)`} class="flame-avatar-halo" />
            <For each={AURA_RINGS}>
              {(radius) => (
                <circle
                  class="flame-aura-ring"
                  cx="32"
                  cy="34"
                  r={radius}
                  fill="none"
                  stroke="var(--flame-hot)"
                  stroke-opacity="0.34"
                  stroke-width="1.35"
                />
              )}
            </For>
          </g>
        </Show>
        <Show when={look().style === "blaze"}>
          <g class="flame-style-blaze" filter={`url(#${id}-soft)`}>
            <circle cx="32" cy="36" r="26" fill={`url(#${id}-glow)`} class="flame-avatar-halo" />
            <For each={BLAZE_PATHS}>
              {(d, index) => <path class={`flame-wisp flame-wisp-${String.fromCharCode(97 + index())}`} d={d} />}
            </For>
          </g>
        </Show>
        <Show when={look().style === "wisps"}>
          <g class="flame-style-wisps" filter={`url(#${id}-soft)`}>
            <circle cx="32" cy="36" r="24" fill={`url(#${id}-glow)`} class="flame-avatar-halo" />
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
          stroke-opacity="0.55"
          stroke-width="1.35"
        />
        <Show when={CREST_PATHS[look().shape]}>
          {(crest) => <path class="flame-avatar-crest" d={crest()} fill="var(--flame-hot)" fill-opacity="0.22" />}
        </Show>
        <g class="flame-avatar-eyes" filter={`url(#${id}-eye-glow)`}>
          <ellipse
            cx={eyes().left[0]}
            cy={eyes().left[1]}
            rx={eyes().rx}
            ry={eyes().ry}
            fill={`url(#${id}-eye)`}
          />
          <ellipse
            cx={eyes().right[0]}
            cy={eyes().right[1]}
            rx={eyes().rx}
            ry={eyes().ry}
            fill={`url(#${id}-eye)`}
          />
        </g>
      </svg>
    </span>
  );
}
