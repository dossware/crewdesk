import { type HunterAvatarId, hunterAvatarSvg } from "@openbot/brand/hunter-avatars";
import type { AppTextKey } from "@openbot/i18n";

export const HUNTER_AVATAR_TEXT = {
  "kael-vorn": {
    name: "agentSettings.avatar.hunter.kaelVorn",
    role: "agentSettings.avatar.hunter.kaelVornRole",
  },
  "ryn-hale": {
    name: "agentSettings.avatar.hunter.rynHale",
    role: "agentSettings.avatar.hunter.rynHaleRole",
  },
  "mira-solen": {
    name: "agentSettings.avatar.hunter.miraSolen",
    role: "agentSettings.avatar.hunter.miraSolenRole",
  },
  "sera-quinn": {
    name: "agentSettings.avatar.hunter.seraQuinn",
    role: "agentSettings.avatar.hunter.seraQuinnRole",
  },
  "bram-holt": {
    name: "agentSettings.avatar.hunter.bramHolt",
    role: "agentSettings.avatar.hunter.bramHoltRole",
  },
  "nyx-vale": {
    name: "agentSettings.avatar.hunter.nyxVale",
    role: "agentSettings.avatar.hunter.nyxValeRole",
  },
  "lior-ash": {
    name: "agentSettings.avatar.hunter.liorAsh",
    role: "agentSettings.avatar.hunter.liorAshRole",
  },
  "vesper-kade": {
    name: "agentSettings.avatar.hunter.vesperKade",
    role: "agentSettings.avatar.hunter.vesperKadeRole",
  },
  "idris-fen": {
    name: "agentSettings.avatar.hunter.idrisFen",
    role: "agentSettings.avatar.hunter.idrisFenRole",
  },
  "calla-rhys": {
    name: "agentSettings.avatar.hunter.callaRhys",
    role: "agentSettings.avatar.hunter.callaRhysRole",
  },
  "juno-marek": {
    name: "agentSettings.avatar.hunter.junoMarek",
    role: "agentSettings.avatar.hunter.junoMarekRole",
  },
  "torin-pell": {
    name: "agentSettings.avatar.hunter.torinPell",
    role: "agentSettings.avatar.hunter.torinPellRole",
  },
} as const satisfies Record<HunterAvatarId, { readonly name: AppTextKey; readonly role: AppTextKey }>;

export function HunterPortrait(props: { id: HunterAvatarId }) {
  return <span class="hunter-portrait-frame" innerHTML={hunterAvatarSvg(props.id)} />;
}
