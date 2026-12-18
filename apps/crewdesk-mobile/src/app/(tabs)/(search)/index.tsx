import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { GlassCluster, GlassPillButton } from "@/components/glass";
import { Badge, Card, EmptyState, ErrorBanner, PillChip, ScreenHeader, SectionTitle } from "@/components/ui";
import { useLang } from "@/hooks/use-lang";
import { colors, radius, space } from "@/theme";
import {
  type Agent,
  type AgentTask,
  type Channel,
  CrewdeskApiError,
  listAgents,
  listChannels,
  listTasks,
} from "@/utils/api";

type Scope = "all" | "channels" | "tasks" | "team";
type TaskRow = AgentTask & { agentName: string };

export default function SearchScreen() {
  const { t } = useLang();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [channels, setChannels] = useState<Channel[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setErr("");
    try {
      const [chs, ags] = await Promise.all([listChannels(), listAgents()]);
      setChannels(chs);
      setAgents(ags);
      const lists = await Promise.all(
        ags.map(async (ag) => {
          const items = await listTasks(ag.id).catch(() => []);
          return items.map((item) => ({ ...item, agentName: ag.name }));
        }),
      );
      setTasks(lists.flat());
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("โหลดข้อมูลค้นหาไม่สำเร็จ", "Failed to load search data"));
    } finally {
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const q = query.trim().toLowerCase();

  const matchedChannels = useMemo(() => {
    if (scope !== "all" && scope !== "channels") return [];
    if (!q) return channels.slice(0, 5);
    return channels.filter((c) => `${c.name} ${c.title}`.toLowerCase().includes(q));
  }, [channels, scope, q]);

  const matchedTasks = useMemo(() => {
    if (scope !== "all" && scope !== "tasks") return [];
    if (!q) return tasks.slice(0, 5);
    return tasks.filter((x) => `${x.title} ${x.agentName}`.toLowerCase().includes(q));
  }, [tasks, scope, q]);

  const matchedAgents = useMemo(() => {
    if (scope !== "all" && scope !== "team") return [];
    if (!q) return agents.slice(0, 5);
    return agents.filter((a) => `${a.name} ${a.title} ${a.model}`.toLowerCase().includes(q));
  }, [agents, scope, q]);

  const total = matchedChannels.length + matchedTasks.length + matchedAgents.length;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} tintColor={colors.text} />}
    >
      <ScreenHeader
        title={t("ค้นหา", "Search")}
        subtitle={t("ค้นหาช่องคุย งาน และสมาชิกทีม", "Find channels, tasks, and teammates fast")}
        right={
          query ? (
            <GlassCluster>
              <GlassPillButton label={t("ล้าง", "Clear")} onPress={() => setQuery("")} />
            </GlassCluster>
          ) : null
        }
      />

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t("ชื่อช่องคุย งาน หรือสมาชิกทีม...", "Channel, task, or teammate...")}
        placeholderTextColor={colors.subtle}
        selectionColor={colors.text}
        returnKeyType="search"
        clearButtonMode="while-editing"
        style={styles.searchInput}
      />

      <View style={styles.filterRow}>
        <PillChip label={t("ทั้งหมด", "All")} active={scope === "all"} onPress={() => setScope("all")} />
        <PillChip label={t("ช่องคุย", "Channels")} active={scope === "channels"} onPress={() => setScope("channels")} />
        <PillChip label={t("งาน", "Tasks")} active={scope === "tasks"} onPress={() => setScope("tasks")} />
        <PillChip label={t("ทีม", "Team")} active={scope === "team"} onPress={() => setScope("team")} />
      </View>

      <ErrorBanner message={err} />

      {total === 0 && !refreshing ? (
        <EmptyState
          title={t("ไม่พบรายการที่ตรงกัน", "No matches")}
          subtitle={t("ลองค้นหาด้วยชื่อช่อง ชื่องาน หรือชื่อสมาชิก", "Try a channel, task title, or teammate name")}
        />
      ) : null}

      {matchedChannels.length > 0 ? (
        <>
          <SectionTitle title={t("ช่องคุย", "Channels")} right={String(matchedChannels.length)} />
          {matchedChannels.map((ch) => (
            <Card key={ch.id} style={styles.rowCard}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                #{ch.name}
              </Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {ch.title}
              </Text>
            </Card>
          ))}
        </>
      ) : null}

      {matchedTasks.length > 0 ? (
        <>
          <SectionTitle title={t("งาน", "Tasks")} right={String(matchedTasks.length)} />
          {matchedTasks.map((task) => (
            <Card key={task.id} style={styles.rowCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {task.title}
                </Text>
                <Badge label={task.closed ? t("ปิดแล้ว", "Closed") : t("กำลังทำ", "Open")} />
              </View>
              <Text style={styles.rowSub} numberOfLines={1}>
                {task.agentName}
              </Text>
            </Card>
          ))}
        </>
      ) : null}

      {matchedAgents.length > 0 ? (
        <>
          <SectionTitle title={t("ทีม", "Teammates")} right={String(matchedAgents.length)} />
          {matchedAgents.map((ag) => (
            <Card key={ag.id} style={styles.rowCard}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {ag.name}
              </Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {[ag.title, ag.model].filter(Boolean).join(" · ")}
              </Text>
            </Card>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: 120, gap: space.md },
  searchInput: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.pill,
    paddingHorizontal: space.xl,
    minHeight: 50,
    color: colors.text,
    fontSize: 16,
  },
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  rowCard: { gap: 4 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  rowTitle: { color: colors.text, fontSize: 16, fontWeight: "700", flex: 1 },
  rowSub: { color: colors.muted, fontSize: 14 },
});
