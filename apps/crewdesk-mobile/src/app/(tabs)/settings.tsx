import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import {
  Card,
  ErrorBanner,
  Field,
  GhostButton,
  PillChip,
  PrimaryButton,
  ScreenHeader,
  SectionTitle,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/hooks/use-lang";
import { colors, space } from "@/theme";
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
    <ScrollView style={styles.root} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ScreenHeader title={t("ตั้งค่า", "Settings")} subtitle={`Crewdesk v${appVersion}`} />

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
      <View style={styles.langRow}>
        <PillChip label="ไทย" active={lang === "th"} onPress={() => setLang("th")} />
        <PillChip label="English" active={lang === "en"} onPress={() => setLang("en")} />
      </View>

      <SectionTitle title={t("บัญชี", "Account")} />
      <Card style={styles.card}>
        <GhostButton label={t("ออกจากระบบ", "Disconnect")} danger onPress={() => void disconnect()} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: 120, gap: space.md },
  card: { gap: space.md },
  langRow: { flexDirection: "row", gap: space.sm },
  saved: { color: colors.text, fontSize: 13, fontWeight: "600" },
});
