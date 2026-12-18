import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { GlassCluster, GlassPillButton } from "@/components/glass";
import { Badge, Card, EmptyState, ErrorBanner, GhostButton, ScreenHeader, SectionTitle } from "@/components/ui";
import { useLang } from "@/hooks/use-lang";
import { colors, space } from "@/theme";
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
      <ScreenHeader
        title={t("ทีม", "Team")}
        subtitle={t("สมาชิกเอเจนต์และคิวงาน", "AI teammates & queue controls")}
        right={
          <GlassCluster>
            <GlassPillButton label={t("รีเฟรช", "Refresh")} onPress={() => void load()} disabled={refreshing} />
          </GlassCluster>
        }
      />

      <ErrorBanner message={err} />
      <SectionTitle title={t("สมาชิกทีม", "Teammates")} right={String(agents.length)} />

      {agents.length === 0 && !refreshing ? (
        <EmptyState title={t("ยังไม่มีสมาชิกทีม", "No teammates found")} />
      ) : (
        agents.map((ag) => {
          const q = queues[ag.id];
          return (
            <Card key={ag.id} style={styles.rowCard}>
              <View style={styles.rowBetween}>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {ag.name}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {[ag.title, ag.model, q ? t(`คิว ${q.queued}`, `${q.queued} queued`) : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                {q ? (
                  <GhostButton
                    label={q.paused ? t("ทำงานต่อ", "Resume") : t("พักคิว", "Pause")}
                    compact
                    disabled={busyId === ag.id}
                    onPress={() => void toggleQueue(ag.id, !q.paused)}
                  />
                ) : (
                  <Badge label={ag.provider} />
                )}
              </View>
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: 120, gap: space.md },
  rowCard: { gap: 6 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  flex: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  rowSub: { color: colors.muted, fontSize: 14 },
});
