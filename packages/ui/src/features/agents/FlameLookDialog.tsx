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
import { Button, Dialog, Input, X } from "@openbot/ui";
import { For, Show } from "solid-js";
import { useText } from "../../text";
import { AgentAvatar } from "./AgentAvatar";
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
  avatarUrl?: string | null;
  uploadBusy?: boolean;
  onUploadImage?: (file: File) => void;
  onRemoveImage?: () => void;
}) {
  const { t } = useText();
  let fileInput: HTMLInputElement | undefined;

  function update(patch: Partial<AgentLook>): void {
    props.onChange({ ...props.look, ...patch });
  }

  const canUpload = () => typeof props.onUploadImage === "function";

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
              <Show when={props.avatarUrl} fallback={<FlameAvatar look={props.look} size="tile" />}>
                <AgentAvatar url={props.avatarUrl} motion="always" />
              </Show>
            </div>
            <Show when={canUpload()}>
              <div class="flame-look-group">
                <div class="flame-look-upload-heading">
                  <p class="flame-look-group-label">{t("agentSettings.avatar.image")}</p>
                  <Show when={props.avatarUrl && props.onRemoveImage}>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={props.uploadBusy}
                      onClick={() => props.onRemoveImage?.()}
                    >
                      {t("common.remove")}
                    </Button>
                  </Show>
                </div>
                <Input
                  ref={(element) => (fileInput = element)}
                  class="sr-only"
                  type="file"
                  aria-label={t("agentSettings.avatar.attachFiles")}
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file) props.onUploadImage?.(file);
                    event.currentTarget.value = "";
                  }}
                />
                <Button
                  variant="ghost"
                  type="button"
                  class={["avatar-image-upload", { "avatar-image-upload-active": Boolean(props.avatarUrl) }]}
                  disabled={props.uploadBusy}
                  onClick={() => fileInput?.click()}
                >
                  <span class="avatar-image-upload-preview">
                    <Show
                      when={props.avatarUrl}
                      fallback={
                        <svg aria-hidden="true" viewBox="0 0 24 24">
                          <path d="M12 5v14M5 12h14" />
                        </svg>
                      }
                    >
                      <AgentAvatar url={props.avatarUrl} />
                    </Show>
                  </span>
                  <span>
                    <strong>
                      {props.avatarUrl
                        ? t("agentSettings.avatar.replaceImage")
                        : t("agentSettings.avatar.uploadImage")}
                    </strong>
                    <small>{t("agentSettings.avatar.imageHint")}</small>
                  </span>
                </Button>
              </div>
            </Show>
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
