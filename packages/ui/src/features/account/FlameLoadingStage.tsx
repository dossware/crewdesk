import type { AgentLook } from "@openbot/contracts/flame-avatar";
import { FLAME_COLORS, FLAME_SHAPES, FLAME_STYLES } from "@openbot/contracts/flame-avatar";
import { For } from "solid-js";
import { FlameAvatar } from "../agents/FlameAvatar";

const CREW: ReadonlyArray<{ look: AgentLook; size: "lg" | "tile"; delay: string; x: string; y: string }> = [
  {
    look: { style: "blaze", color: "red", shape: "beast" },
    size: "tile",
    delay: "0ms",
    x: "0px",
    y: "8px",
  },
  {
    look: { style: "blaze", color: "gold", shape: "knight" },
    size: "lg",
    delay: "120ms",
    x: "-72px",
    y: "28px",
  },
  {
    look: { style: "wisps", color: "purple", shape: "mage" },
    size: "lg",
    delay: "220ms",
    x: "72px",
    y: "24px",
  },
  {
    look: { style: "blaze", color: "blue", shape: "rogue" },
    size: "lg",
    delay: "320ms",
    x: "-38px",
    y: "-36px",
  },
  {
    look: { style: "aura", color: "gold", shape: "beast" },
    size: "lg",
    delay: "400ms",
    x: "42px",
    y: "-40px",
  },
];

function crewFromSeed(seed: number | undefined): typeof CREW {
  if (seed === undefined) return CREW;
  return CREW.map((member, index) => {
    const n = Math.abs((seed + index * 17) | 0);
    return {
      ...member,
      look: {
        style: FLAME_STYLES[n % FLAME_STYLES.length] ?? member.look.style,
        color: FLAME_COLORS[Math.floor(n / FLAME_STYLES.length) % FLAME_COLORS.length] ?? member.look.color,
        shape:
          FLAME_SHAPES[Math.floor(n / (FLAME_STYLES.length * FLAME_COLORS.length)) % FLAME_SHAPES.length] ??
          member.look.shape,
      },
    };
  });
}

export function FlameLoadingStage(props: { seed?: number | undefined }) {
  const crew = () => crewFromSeed(props.seed);
  return (
    <div class="app-loading-flame-stage" aria-hidden="true">
      <div class="app-loading-flame-glow" />
      <div class="app-loading-flame-crew">
        <For each={crew()}>
          {(member) => (
            <span
              class="app-loading-flame-slot"
              style={{
                "--flame-delay": member.delay,
                "--flame-x": member.x,
                "--flame-y": member.y,
              }}
            >
              <FlameAvatar look={member.look} size={member.size} class="app-loading-flame-avatar" />
            </span>
          )}
        </For>
      </div>
    </div>
  );
}
