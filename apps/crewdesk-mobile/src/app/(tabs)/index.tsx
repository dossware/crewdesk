import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Card, EmptyState, ErrorBanner, Field, PrimaryButton, SectionTitle } from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/hooks/use-lang";
import { colors, radius } from "@/theme";
import {
  type Channel,
  type ChannelMessage,
  CrewdeskApiError,
  listChannelMessages,
  listChannels,
  postChannelMessage,
} from "@/utils/api";

export default function ChannelsScreen() {
  const { authorName } = useAuth();
  const { t } = useLang();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setErr("");
    try {
      const chs = await listChannels();
      setChannels(chs);
      const selected = activeId || chs[0]?.id || "";
      if (selected) {
        setActiveId(selected);
        setMessages(await listChannelMessages(selected));
      } else {
        setMessages([]);
      }
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("โหลดช่องคุยไม่สำเร็จ", "Failed to load channels"));
    } finally {
      setRefreshing(false);
    }
  }, [activeId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectChannel = async (id: string) => {
    setActiveId(id);
    setErr("");
    try {
      setMessages(await listChannelMessages(id));
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("โหลดข้อความไม่สำเร็จ", "Failed to load messages"));
    }
  };

  const sendMsg = async () => {
    if (!activeId || !draft.trim()) return;
    setSending(true);
    setErr("");
    try {
      await postChannelMessage(activeId, authorName, draft.trim());
      setDraft("");
      setMessages(await listChannelMessages(activeId));
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("ส่งข้อความไม่สำเร็จ", "Failed to send message"));
    } finally {
      setSending(false);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} tintColor={colors.text} />}
    >
      <ErrorBanner message={err} />

      <SectionTitle title={t("ช่องคุย", "Channels")} right={`${channels.length}`} />
      {channels.length === 0 && !refreshing ? (
        <EmptyState title={t("ยังไม่มีช่องคุย", "No channels yet")} />
      ) : (
        <View style={styles.chipWrap}>
          {channels.map((ch) => (
            <Pressable
              key={ch.id}
              onPress={() => void selectChannel(ch.id)}
              style={[styles.chip, activeId === ch.id && styles.chipActive]}
            >
              <Text style={[styles.chipText, activeId === ch.id && styles.chipTextActive]}>#{ch.name || ch.title}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {activeId ? (
        <>
          <SectionTitle title={t("ข้อความ", "Messages")} right={`${messages.length}`} />
          {messages.length === 0 ? (
            <EmptyState title={t("ยังไม่มีข้อความในช่องนี้", "No messages in this channel")} />
          ) : (
            messages.map((m) => (
              <Card key={m.id} style={styles.msgCard}>
                <Text style={styles.author}>{m.author.name}</Text>
                <Text style={styles.msgText}>{m.text}</Text>
              </Card>
            ))
          )}

          <Card style={styles.composer}>
            <Field
              label={t("ส่งข้อความ", "Send Message")}
              value={draft}
              onChangeText={setDraft}
              placeholder={t("พิมพ์ข้อความถึงทีม...", "Write a message...")}
              multiline
            />
            <PrimaryButton
              label={t("ส่ง", "Send")}
              loading={sending}
              disabled={!draft.trim()}
              onPress={() => void sendMsg()}
            />
          </Card>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primaryBg, borderColor: colors.primaryBg },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: colors.primaryText },
  msgCard: { gap: 4 },
  author: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  msgText: { color: colors.text, fontSize: 14, lineHeight: 20 },
  composer: { gap: 12, marginTop: 6 },
});
