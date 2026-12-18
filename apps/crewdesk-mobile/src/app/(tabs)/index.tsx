import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text } from "react-native";
import { GlassCluster, GlassPillButton } from "@/components/glass";
import {
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  PillChip,
  PrimaryButton,
  ScreenHeader,
  SectionTitle,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { useLang } from "@/hooks/use-lang";
import { colors, space } from "@/theme";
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

  const switchChannel = async (id: string) => {
    setActiveId(id);
    setErr("");
    try {
      setMessages(await listChannelMessages(id));
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("โหลดข้อความไม่สำเร็จ", "Failed to load messages"));
    }
  };

  const sendMessage = async () => {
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

  const activeChannel = channels.find((c) => c.id === activeId);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} tintColor={colors.text} />}
    >
      <ScreenHeader
        title={t("ช่องคุย", "Channels")}
        subtitle={activeChannel ? `#${activeChannel.name}` : t("ห้องคุยทีมและเอเจนต์", "Team & agent channels")}
        right={
          <GlassCluster>
            <GlassPillButton label={t("รีเฟรช", "Refresh")} onPress={() => void load()} disabled={refreshing} />
          </GlassCluster>
        }
      />

      <ErrorBanner message={err} />

      {channels.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {channels.map((ch) => (
            <PillChip
              key={ch.id}
              label={`#${ch.name}`}
              active={ch.id === activeId}
              onPress={() => void switchChannel(ch.id)}
            />
          ))}
        </ScrollView>
      ) : null}

      {activeId ? (
        <Card style={styles.composer}>
          <Field
            label={t("ส่งข้อความใหม่", "New message")}
            value={draft}
            onChangeText={setDraft}
            placeholder={t("พิมพ์ข้อความถึงทีม...", "Write to the channel...")}
          />
          <PrimaryButton
            label={t("ส่งข้อความ", "Send")}
            onPress={() => void sendMessage()}
            loading={sending}
            disabled={!draft.trim()}
          />
        </Card>
      ) : null}

      <SectionTitle title={t("ข้อความล่าสุด", "Recent Messages")} right={String(messages.length)} />
      {messages.length === 0 && !refreshing ? (
        <EmptyState title={t("ยังไม่มีข้อความในช่องนี้", "No messages yet")} />
      ) : (
        messages
          .slice(-25)
          .reverse()
          .map((m) => (
            <Card key={m.id} style={styles.msgCard}>
              <Text style={styles.author} numberOfLines={1}>
                {m.author.name}
              </Text>
              <Text style={styles.body}>{m.text}</Text>
            </Card>
          ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: 120, gap: space.md },
  chipRow: { flexDirection: "row", gap: space.sm },
  composer: { gap: space.md },
  msgCard: { gap: 4 },
  author: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  body: { color: colors.text, fontSize: 15, lineHeight: 22 },
});
