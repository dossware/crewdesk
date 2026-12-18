import { Redirect } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/hooks/use-lang";
import { colors } from "@/theme";

export default function TabsLayout() {
  const { connected } = useAuth();
  const { t } = useLang();

  if (!connected) return <Redirect href="/login" />;

  return (
    <NativeTabs
      tintColor="#ffffff"
      backgroundColor={colors.bg}
      minimizeBehavior="onScrollDown"
      iconColor={{ default: "#8e8e93", selected: "#ffffff" }}
      labelStyle={{
        default: { color: "#8e8e93", fontSize: 11, fontWeight: "500" },
        selected: { color: "#ffffff", fontSize: 11, fontWeight: "600" },
      }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon
          sf={{ default: "bubble.left.and.bubble.right", selected: "bubble.left.and.bubble.right.fill" }}
          md="forum"
        />
        <NativeTabs.Trigger.Label>{t("ช่องคุย", "Channels")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="tasks">
        <NativeTabs.Trigger.Icon
          sf={{ default: "checkmark.circle", selected: "checkmark.circle.fill" }}
          md="task_alt"
        />
        <NativeTabs.Trigger.Label>{t("งาน", "Tasks")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="team">
        <NativeTabs.Trigger.Icon sf={{ default: "person.2", selected: "person.2.fill" }} md="group" />
        <NativeTabs.Trigger.Label>{t("ทีม", "Team")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Icon sf={{ default: "gearshape", selected: "gearshape.fill" }} md="settings" />
        <NativeTabs.Trigger.Label>{t("ตั้งค่า", "Settings")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(search)" role="search">
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        <NativeTabs.Trigger.Label>{t("ค้นหา", "Search")}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
