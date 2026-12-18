import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Badge, Card, EmptyState, ErrorBanner, GhostButton, SectionTitle } from "@/components/ui";
import { useLang } from "@/hooks/use-lang";
import { colors } from "@/theme";
import { type Agent, CrewdeskApiError, listAgents, type QueueState, queueState, setQueuePaused } from "@/utils/api";

export default function TeamScreen() {
  const { t } = useLang();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [queues, setQueues] = useState<Record<string, QueueState>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setErr("");
    try {
      const ags = await listAgents();
      setAgents(ags);
      const qEntries = await Promise.all(
        ags.map(async (ag) => {
          const q = await queueState(ag.id).catch(() => null);
          return [ag.id, q] as const;
        }),
      );
      const next: Record<string, QueueState> = {};
      for (const [id, q] of qEntries) {
        if (q) next[id] = q;
      }
      setQueues(next);
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("โหลดรายชื่อทีมไม่สำเร็จ", "Failed to load teammates"));
    } finally {
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleQueue = async (agentId: string, paused: boolean) => {
    setBusyId(agentId);
    setErr("");
    try {
      const updated = await setQueuePaused(agentId, paused);
      setQueues((prev) => ({ ...prev, [agentId]: updated }));
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("เปลี่ยนสถานะคิวไม่สำเร็จ", "Failed to update queue"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} tintColor={colors.text} />}
    >
      <ErrorBanner message={err} />
      <SectionTitle title={t("สมาชิกทีม", "Teammates")} right={`${agents.length}`} />

      {agents.length === 0 && !refreshing ? (
        <EmptyState title={t("ยังไม่มีสมาชิกทีม", "No teammates found")} />
      ) : (
        agents.map((ag) => {
          const q = queues[ag.id];
          return (
            <Card key={ag.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={styles.flex}>
                  <Text style={styles.name}>{ag.name}</Text>
                  <Text style={styles.meta}>{ag.title || ag.model}</Text>
                </View>
                {q ? (
                  <Badge
                    label={q.paused ? t("หยุดคิว", "Paused") : t(`คิว ${q.queued}`, `Queue ${q.queued}`)}
                    critical={q.paused}
                  />
                ) : null}
              </View>
              <Text style={styles.model}>
                {ag.provider} · {ag.model}
              </Text>
              {q ? (
                <View style={styles.actions}>
                  <GhostButton
                    label={q.paused ? t("เดินคิวต่อ", "Resume queue") : t("หยุดคิวชั่วคราว", "Pause queue")}
                    disabled={busyId === ag.id}
                    onPress={() => void toggleQueue(ag.id, !q.paused)}
                  />
                </View>
              ) : null}
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10 },
  card: { gap: 8 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  flex: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 13 },
  model: { color: colors.subtle, fontSize: 12 },
  actions: { flexDirection: "row", marginTop: 2 },
});
