import type { AgentLook } from "@openbot/contracts/flame-avatar";
import { For } from "solid-js";
import { FlameAvatar } from "./features/agents/FlameAvatar";
import { cx } from "./utils";

export type PlushMascotFace = "idle" | "wide" | "wink" | "happy";

const FACE_LOOK: Record<PlushMascotFace, AgentLook> = {
  idle: { style: "aura", color: "blue", shape: "knight" },
  wide: { style: "blaze", color: "gold", shape: "mage" },
  wink: { style: "wisps", color: "purple", shape: "rogue" },
  happy: { style: "blaze", color: "red", shape: "beast" },
};

const ORB_LOOKS: readonly AgentLook[] = [
  { style: "blaze", color: "red", shape: "beast" },
  { style: "blaze", color: "gold", shape: "knight" },
  { style: "wisps", color: "blue", shape: "mage" },
];

export function PlushMascot(props: { face?: PlushMascotFace; class?: string }) {
  return (
    <span class={cx("ui-plush-mascot", "ui-flame-mascot", props.class)} data-face={props.face ?? "idle"} aria-hidden="true">
      <FlameAvatar look={FACE_LOOK[props.face ?? "idle"]} size="lg" />
      <span class="ui-plush-eyes" aria-hidden="true" />
    </span>
  );
}

export interface PlushLoaderProps {
  size?: number;
  layout?: "row" | "stack";
  label?: string;
  class?: string;
}

export function PlushLoader(props: PlushLoaderProps) {
  const size = () => props.size ?? 32;
  return (
    <span
      class={cx("ui-plush-loader", "ui-flame-loader", props.class)}
      data-layout={props.layout ?? "row"}
      style={{ "--ui-plush-size": `${size()}px` }}
      role="status"
      aria-label={props.label}
      aria-hidden={props.label ? undefined : "true"}
    >
      <FlameAvatar
        look={{ style: "blaze", color: "red", shape: "beast" }}
        size={size() >= 64 ? "tile" : size() >= 40 ? "lg" : "md"}
        class="ui-flame-loader-hero"
      />
      <span class="ui-plush-balls ui-flame-orbs" aria-hidden="true">
        <For each={ORB_LOOKS}>
          {(look) => (
            <span class="ui-plush-ball ui-flame-orb">
              <FlameAvatar look={look} size="sm" />
            </span>
          )}
        </For>
      </span>
    </span>
  );
}
