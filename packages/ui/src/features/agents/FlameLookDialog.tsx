import {
  type AgentLook,
  FLAME_COLORS,
  FLAME_SHAPES,
  FLAME_STYLES,
  type FlameColor,
  type FlameShape,
  type FlameStyle,
} from "@openbot/contracts/flame-avatar";
import type { AppTextKey } from "@openbot/i18n";
import { Button, Dialog, X } from "@openbot/ui";
import { For } from "solid-js";
import { useText } from "../../text";
import { FlameAvatar } from "./FlameAvatar";

const STYLE_KEYS: Record<FlameStyle, AppTextKey> = {
  aura: "agent.flame.style.aura",
  blaze: "agent.flame.style.blaze",
  wisps: "agent.flame.style.wisps",
};

const COLOR_KEYS: Record<FlameColor, AppTextKey> = {
  blue: "agent.flame.color.blue",
  red: "agent.flame.color.red",
  purple: "agent.flame.color.purple",
  gold: "agent.flame.color.gold",
};

const SHAPE_KEYS: Record<FlameShape, AppTextKey> = {
  knight: "agent.flame.shape.knight",
  mage: "agent.flame.shape.mage",
  beast: "agent.flame.shape.beast",
  rogue: "agent.flame.shape.rogue",
};

export function FlameLookDialog(props: {
  open: boolean;
  look: AgentLook;
  onOpenChange: (open: boolean) => void;
  onChange: (look: AgentLook) => void;
}) {
  const { t } = useText();

  function update(patch: Partial<AgentLook>): void {
    props.onChange({ ...props.look, ...patch });
  }

  return (
    <Dialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay>
          <Dialog.Content class="flame-look-dialog">
            <div class="flame-look-dialog-head">
              <Dialog.Title class="flame-look-title">{t("agent.flame.title")}</Dialog.Title>
              <Dialog.CloseButton class="ui-icon-button" aria-label={t("common.close")}>
                <X />
              </Dialog.CloseButton>
            </div>
            <Dialog.Description class="flame-look-dialog-description">
              {t("agent.flame.description")}
            </Dialog.Description>
            <div class="flame-look-preview">
              <FlameAvatar look={props.look} size="tile" />
            </div>
            <div class="flame-look-group">
              <p class="flame-look-group-label">{t("agent.flame.style")}</p>
              <div class="flame-look-options" role="radiogroup" aria-label={t("agent.flame.style")}>
                <For each={[...FLAME_STYLES]}>
                  {(value) => (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="flame-look-choice"
                      aria-pressed={props.look.style === value ? "true" : "false"}
                      data-state={props.look.style === value ? "on" : "off"}
                      onClick={() => update({ style: value })}
                    >
                      {t(STYLE_KEYS[value])}
                    </Button>
                  )}
                </For>
              </div>
            </div>
            <div class="flame-look-group">
              <p class="flame-look-group-label">{t("agent.flame.color")}</p>
              <div class="flame-look-options" role="radiogroup" aria-label={t("agent.flame.color")}>
                <For each={[...FLAME_COLORS]}>
                  {(value) => (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="flame-look-choice"
                      aria-pressed={props.look.color === value ? "true" : "false"}
                      data-state={props.look.color === value ? "on" : "off"}
                      onClick={() => update({ color: value })}
                    >
                      <span class={`flame-look-swatch flame-look-swatch-${value}`} />
                      {t(COLOR_KEYS[value])}
                    </Button>
                  )}
                </For>
              </div>
            </div>
            <div class="flame-look-group">
              <p class="flame-look-group-label">{t("agent.flame.shape")}</p>
              <div class="flame-look-options" role="radiogroup" aria-label={t("agent.flame.shape")}>
                <For each={[...FLAME_SHAPES]}>
                  {(value) => (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      class="flame-look-choice"
                      aria-pressed={props.look.shape === value ? "true" : "false"}
                      data-state={props.look.shape === value ? "on" : "off"}
                      onClick={() => update({ shape: value })}
                    >
                      {t(SHAPE_KEYS[value])}
                    </Button>
                  )}
                </For>
              </div>
            </div>
            <div class="flame-look-actions">
              <Button type="button" onClick={() => props.onOpenChange(false)}>
                {t("agent.flame.done")}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
