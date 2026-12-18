import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { GlassCluster, GlassPillButton } from "@/components/glass";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  Field,
  GhostButton,
  KpiTile,
  PillChip,
  PrimaryButton,
  ScreenHeader,
  SectionTitle,
} from "@/components/ui";
import { useLang } from "@/hooks/use-lang";
import { colors, space } from "@/theme";
import {
  type Agent,
  type AgentTask,
  CrewdeskApiError,
  closeTask,
  createTask,
  listAgents,
  listTasks,
} from "@/utils/api";

type TaskRow = AgentTask & { agentName: string };

export default function TasksScreen() {
  const { t } = useLang();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [targetAgent, setTargetAgent] = useState("");
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [title, setTitle] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setRefreshing(true);
    setErr("");
    try {
      const ags = await listAgents();
      setAgents(ags);
      if (!targetAgent && ags[0]) setTargetAgent(ags[0].id);
      const lists = await Promise.all(
        ags.map(async (ag) => {
          const items = await listTasks(ag.id).catch(() => []);
          return items.map((item) => ({ ...item, agentName: ag.name }));
        }),
      );
      setTasks(lists.flat());
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("โหลดงานไม่สำเร็จ", "Failed to load tasks"));
    } finally {
      setRefreshing(false);
    }
  }, [targetAgent, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const addTask = async () => {
    if (!targetAgent || !title.trim()) return;
    setBusy(true);
    setErr("");
    try {
      await createTask(targetAgent, title.trim());
      setTitle("");
      await load();
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("สร้างงานไม่สำเร็จ", "Failed to create task"));
    } finally {
      setBusy(false);
    }
  };

  const markClosed = async (taskId: string) => {
    setBusy(true);
    setErr("");
    try {
      await closeTask(taskId);
      await load();
    } catch (e) {
      setErr(e instanceof CrewdeskApiError ? e.message : t("ปิดงานไม่สำเร็จ", "Failed to close task"));
    } finally {
      setBusy(false);
    }
  };

  const openTasks = tasks.filter((x) => !x.closed);
  const closedTasks = tasks.filter((x) => x.closed);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} tintColor={colors.text} />}
    >
      <ScreenHeader
        title={t("งาน", "Tasks")}
        subtitle={t("สั่งงานและติดตามความคืบหน้า", "Assign and close agent tasks")}
        right={
          <GlassCluster>
            <GlassPillButton label={t("รีเฟรช", "Refresh")} onPress={() => void load()} disabled={refreshing} />
          </GlassCluster>
        }
      />

      <ErrorBanner message={err} />

      <View style={styles.kpiRow}>
        <KpiTile value={openTasks.length} label={t("กำลังทำ", "Open")} />
        <KpiTile value={closedTasks.length} label={t("ปิดแล้ว", "Closed")} />
      </View>

      {agents.length > 0 ? (
        <Card style={styles.formCard}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {agents.map((ag) => (
              <PillChip
                key={ag.id}
                label={ag.name}
                active={targetAgent === ag.id}
                onPress={() => setTargetAgent(ag.id)}
              />
            ))}
          </ScrollView>
          <Field
            label={t("งานใหม่", "New task")}
            value={title}
            onChangeText={setTitle}
            placeholder={t("พิมพ์หัวข้องาน...", "Describe the task...")}
          />
          <PrimaryButton
            label={t("สร้างงาน", "Create task")}
            onPress={() => void addTask()}
            loading={busy}
            disabled={!targetAgent || !title.trim()}
          />
        </Card>
      ) : null}

      <SectionTitle title={t("งานที่เปิดอยู่", "Open Tasks")} right={String(openTasks.length)} />
      {openTasks.length === 0 && !refreshing ? (
        <EmptyState title={t("ไม่มีงานค้าง", "No open tasks")} />
      ) : (
        openTasks.map((task) => (
          <Card key={task.id} style={styles.rowCard}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <Text style={styles.rowTitle} numberOfLines={2}>
                  {task.title}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {task.agentName}
                </Text>
              </View>
              <GhostButton
                label={t("ปิดงาน", "Close")}
                compact
                disabled={busy}
                onPress={() => void markClosed(task.id)}
              />
            </View>
          </Card>
        ))
      )}

      {closedTasks.length > 0 ? (
        <>
          <SectionTitle title={t("ปิดแล้ว", "Closed")} right={String(closedTasks.length)} />
          {closedTasks.slice(0, 8).map((task) => (
            <Card key={task.id} style={styles.rowCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {task.title}
                </Text>
                <Badge label={t("เสร็จ", "Closed")} />
              </View>
              <Text style={styles.rowSub} numberOfLines={1}>
                {task.agentName}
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
  kpiRow: { flexDirection: "row", gap: space.sm },
  formCard: { gap: space.md },
  chipRow: { flexDirection: "row", gap: space.sm },
  rowCard: { gap: 4 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  flex: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 16, fontWeight: "700", flex: 1 },
  rowSub: { color: colors.muted, fontSize: 14 },
});
