import { Redirect, Tabs } from "expo-router";
import { Text } from "react-native";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/hooks/use-lang";
import { colors } from "@/theme";

function TabGlyph({ glyph, focused }: { glyph: string; focused: boolean }) {
  return <Text style={{ color: focused ? colors.text : colors.subtle, fontSize: 16, fontWeight: "700" }}>{glyph}</Text>;
}

export default function TabsLayout() {
  const { connected, loading } = useAuth();
  const { t } = useLang();

  if (!loading && !connected) return <Redirect href="/login" />;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
        },
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.subtle,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("ช่องคุย", "Channels"),
          tabBarIcon: ({ focused }) => <TabGlyph glyph="#" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: t("งาน", "Tasks"),
          tabBarIcon: ({ focused }) => <TabGlyph glyph="✓" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="team"
        options={{
          title: t("ทีม", "Teammates"),
          tabBarIcon: ({ focused }) => <TabGlyph glyph="◎" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t("ตั้งค่า", "Settings"),
          tabBarIcon: ({ focused }) => <TabGlyph glyph="⚙" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
