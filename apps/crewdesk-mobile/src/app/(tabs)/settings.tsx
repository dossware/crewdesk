import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Card, ErrorBanner, Field, GhostButton, PrimaryButton, SectionTitle } from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/hooks/use-lang";
import { colors } from "@/theme";
import { appVersion, CLOUD_ORIGIN, CrewdeskApiError } from "@/utils/api";

export default function SettingsScreen() {
  const { origin, token, authorName, connect, disconnect } = useAuth();
  const { lang, setLang, t } = useLang();
  const [serverInput, setServerInput] = useState(origin);
  const [tokenInput, setTokenInput] = useState(token);
  const [nameInput, setNameInput] = useState(authorName);
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [err, setErr] = useState("");

  const save = async () => {
    setBusy(true);
    setErr("");
    setSavedMsg("");
    try {
      const next = serverInput.trim();
      const nextMode = next === CLOUD_ORIGIN ? "cloud" : "org";
      await connect(nextMode, next, tokenInput.trim(), nameInput.trim() || "Owner");
      setSavedMsg(t("บันทึกและเชื่อมต่อใหม่แล้ว", "Saved and reconnected"));
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("บันทึกไม่สำเร็จ", "Failed to save"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <SectionTitle title={t("เซิร์ฟเวอร์องค์กร", "Organization Server")} />
      <Card style={styles.card}>
        <Field
          label={t("ลิงก์เซิร์ฟเวอร์", "Server URL")}
          value={serverInput}
          onChangeText={setServerInput}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder={CLOUD_ORIGIN}
        />
        <Field
          label={t("API โทเค็น", "API Token")}
          value={tokenInput}
          onChangeText={setTokenInput}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
        <Field label={t("ชื่อที่แสดง", "Display Name")} value={nameInput} onChangeText={setNameInput} />
        <ErrorBanner message={err} />
        {savedMsg ? <Text style={styles.saved}>{savedMsg}</Text> : null}
        <PrimaryButton label={t("บันทึกการเชื่อมต่อ", "Save connection")} loading={busy} onPress={() => void save()} />
      </Card>

      <SectionTitle title={t("ภาษา", "Language")} />
      <Card style={styles.langRow}>
        <View style={styles.flex}>
          <GhostButton label="ไทย" onPress={() => setLang("th")} disabled={lang === "th"} />
        </View>
        <View style={styles.flex}>
          <GhostButton label="English" onPress={() => setLang("en")} disabled={lang === "en"} />
        </View>
      </Card>

      <SectionTitle title={t("บัญชี", "Account")} />
      <Card style={styles.card}>
        <Text style={styles.meta}>Crewdesk Mobile v{appVersion}</Text>
        <GhostButton label={t("ออกจากระบบ", "Disconnect")} danger onPress={() => void disconnect()} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10 },
  card: { gap: 12 },
  langRow: { flexDirection: "row", gap: 8 },
  flex: { flex: 1 },
  saved: { color: colors.text, fontSize: 13 },
  meta: { color: colors.muted, fontSize: 13 },
});
