import { type HunterAvatarId, hunterAvatarSvg } from "@openbot/brand/hunter-avatars";
import type { MobileTextKey } from "@openbot/i18n/mobile";
import { View } from "react-native";
import { SvgXml } from "react-native-svg";

export const MOBILE_HUNTER_TEXT = {
  "kael-vorn": {
    name: "mobile.agent.appearance.hunter.kaelVorn",
    role: "mobile.agent.appearance.hunter.kaelVornRole",
  },
  "ryn-hale": {
    name: "mobile.agent.appearance.hunter.rynHale",
    role: "mobile.agent.appearance.hunter.rynHaleRole",
  },
  "mira-solen": {
    name: "mobile.agent.appearance.hunter.miraSolen",
    role: "mobile.agent.appearance.hunter.miraSolenRole",
  },
  "sera-quinn": {
    name: "mobile.agent.appearance.hunter.seraQuinn",
    role: "mobile.agent.appearance.hunter.seraQuinnRole",
  },
  "bram-holt": {
    name: "mobile.agent.appearance.hunter.bramHolt",
    role: "mobile.agent.appearance.hunter.bramHoltRole",
  },
  "nyx-vale": {
    name: "mobile.agent.appearance.hunter.nyxVale",
    role: "mobile.agent.appearance.hunter.nyxValeRole",
  },
  "lior-ash": {
    name: "mobile.agent.appearance.hunter.liorAsh",
    role: "mobile.agent.appearance.hunter.liorAshRole",
  },
  "vesper-kade": {
    name: "mobile.agent.appearance.hunter.vesperKade",
    role: "mobile.agent.appearance.hunter.vesperKadeRole",
  },
  "idris-fen": {
    name: "mobile.agent.appearance.hunter.idrisFen",
    role: "mobile.agent.appearance.hunter.idrisFenRole",
  },
  "calla-rhys": {
    name: "mobile.agent.appearance.hunter.callaRhys",
    role: "mobile.agent.appearance.hunter.callaRhysRole",
  },
  "juno-marek": {
    name: "mobile.agent.appearance.hunter.junoMarek",
    role: "mobile.agent.appearance.hunter.junoMarekRole",
  },
  "torin-pell": {
    name: "mobile.agent.appearance.hunter.torinPell",
    role: "mobile.agent.appearance.hunter.torinPellRole",
  },
} as const satisfies Record<HunterAvatarId, { readonly name: MobileTextKey; readonly role: MobileTextKey }>;

export function HunterPortrait(props: { id: HunterAvatarId; size: number }) {
  return (
    <View style={{ width: props.size, height: props.size, borderRadius: props.size / 2, overflow: "hidden" }}>
      <SvgXml xml={hunterAvatarSvg(props.id)} width={props.size} height={props.size} />
    </View>
  );
}
