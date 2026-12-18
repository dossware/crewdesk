import { Redirect } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card, ErrorBanner, Field, PrimaryButton } from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/hooks/use-lang";
import { colors, radius } from "@/theme";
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
            <Pressable onPress={() => setLang(lang === "th" ? "en" : "th")} style={styles.langBtn}>
              <Text style={styles.langText}>{lang === "th" ? "EN" : "ไทย"}</Text>
            </Pressable>
          </View>

          <Text style={styles.subtitle}>
            {t("ห้องคุย งาน และทีมเอเจนต์ในองค์กร", "Organization channels, tasks, and AI teammates")}
          </Text>

          <View style={styles.segment}>
            {(["cloud", "org"] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => pickMode(m)}
                style={[styles.segmentItem, mode === m && styles.segmentActive]}
              >
                <Text style={[styles.segmentText, mode === m && styles.segmentTextActive]}>
                  {m === "cloud" ? "Dossware" : t("องค์กร", "Organization")}
                </Text>
              </Pressable>
            ))}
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

            <Field
              label={t("ชื่อที่แสดงในช่องคุย", "Display Name")}
              value={author}
              onChangeText={setAuthor}
              placeholder="Owner"
            />

            <ErrorBanner message={err} />

            <PrimaryButton
              label={t("เชื่อมต่อ", "Connect")}
              onPress={() => void submit()}
              loading={busy}
              disabled={!token.trim() || (mode === "org" && !server.trim())}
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
  scroll: { flexGrow: 1, justifyContent: "center", padding: 20, gap: 14 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { color: colors.text, fontSize: 32, fontWeight: "800", letterSpacing: -0.8 },
  langBtn: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: colors.surface,
  },
  langText: { color: colors.text, fontSize: 12, fontWeight: "600" },
  subtitle: { color: colors.muted, fontSize: 14, marginBottom: 6 },
  segment: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  segmentItem: { flex: 1, paddingVertical: 10, borderRadius: radius.sm, alignItems: "center" },
  segmentActive: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.borderStrong },
  segmentText: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  segmentTextActive: { color: colors.text },
  form: { gap: 14, padding: 18 },
  cloudRow: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 11,
    gap: 2,
  },
  cloudLabel: { color: colors.subtle, fontSize: 11, fontWeight: "600" },
  cloudValue: { color: colors.text, fontSize: 13, fontWeight: "500" },
});
