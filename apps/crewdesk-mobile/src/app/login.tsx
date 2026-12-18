import { Redirect } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { GlassCluster, GlassPillButton } from "@/components/glass";
import { Card, ErrorBanner, Field, PillChip, PrimaryButton } from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/hooks/use-lang";
import { colors, radius, space } from "@/theme";
import { CLOUD_ORIGIN, CrewdeskApiError, type LoginMode } from "@/utils/api";

export default function LoginScreen() {
  const { connected, mode: savedMode, origin: savedOrigin, authorName: savedAuthor, connect } = useAuth();
  const { lang, setLang, t } = useLang();
  const [mode, setMode] = useState<LoginMode>(savedMode);
  const [server, setServer] = useState(savedMode === "org" ? savedOrigin : CLOUD_ORIGIN);
  const [token, setToken] = useState("");
  const [author, setAuthor] = useState(savedAuthor);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  if (connected) return <Redirect href="/(tabs)" />;

  const pickMode = (next: LoginMode) => {
    setMode(next);
    setErr("");
    setServer(next === "cloud" ? CLOUD_ORIGIN : savedMode === "org" ? savedOrigin : "");
  };

  const submit = async () => {
    setBusy(true);
    setErr("");
    try {
      await connect(mode, mode === "cloud" ? CLOUD_ORIGIN : server, token.trim(), author.trim() || "Owner");
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("เชื่อมต่อไม่สำเร็จ", "Connection failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <Text style={styles.brand}>Crewdesk</Text>
            <GlassCluster>
              <GlassPillButton
                label={lang === "th" ? "EN" : "ไทย"}
                onPress={() => setLang(lang === "th" ? "en" : "th")}
              />
            </GlassCluster>
          </View>

          <Text style={styles.subtitle}>
            {t("ห้องคุย งาน และทีมเอเจนต์ในองค์กร", "Organization channels, tasks, and AI teammates")}
          </Text>

          <View style={styles.segment}>
            <PillChip label="Dossware" active={mode === "cloud"} onPress={() => pickMode("cloud")} />
            <PillChip label={t("องค์กร", "Organization")} active={mode === "org"} onPress={() => pickMode("org")} />
          </View>

          <Card style={styles.form}>
            {mode === "org" ? (
              <Field
                label={t("ลิงก์เซิร์ฟเวอร์องค์กร", "Organization Server URL")}
                value={server}
                onChangeText={setServer}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                placeholder="https://crewdesk.company.com"
              />
            ) : (
              <View style={styles.cloudRow}>
                <Text style={styles.cloudLabel}>{t("เซิร์ฟเวอร์", "Server")}</Text>
                <Text style={styles.cloudValue}>{CLOUD_ORIGIN}</Text>
              </View>
            )}

            <Field
              label={t("API โทเค็น", "API Token")}
              value={token}
              onChangeText={setToken}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
              placeholder="cd_..."
            />
            <Field label={t("ชื่อที่แสดง", "Display Name")} value={author} onChangeText={setAuthor} placeholder="Owner" />

            <ErrorBanner message={err} />

            <PrimaryButton
              label={t("เชื่อมต่อ", "Connect")}
              onPress={() => void submit()}
              loading={busy}
              disabled={mode === "org" && !server.trim()}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: "center", padding: space.xl, gap: space.lg },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { color: colors.text, fontSize: 36, lineHeight: 42, fontWeight: "700", letterSpacing: -1 },
  subtitle: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  segment: { flexDirection: "row", gap: space.sm },
  form: { gap: space.lg, padding: space.xl },
  cloudRow: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: space.md,
    gap: 2,
  },
  cloudLabel: { color: colors.subtle, fontSize: 12, fontWeight: "600" },
  cloudValue: { color: colors.text, fontSize: 14, fontWeight: "500" },
});
