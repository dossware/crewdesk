import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Badge, Card, EmptyState, ErrorBanner, Field, GhostButton, PrimaryButton, SectionTitle } from "@/components/ui";
import { useLang } from "@/hooks/use-lang";
import { colors, radius } from "@/theme";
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
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load()} tintColor={colors.text} />}
    >
      <ErrorBanner message={err} />

      <SectionTitle title={t("สั่งงานใหม่", "New Task")} />
      <Card style={styles.formCard}>
        <View style={styles.chipWrap}>
          {agents.map((ag) => (
            <Pressable
              key={ag.id}
              onPress={() => setTargetAgent(ag.id)}
              style={[styles.chip, targetAgent === ag.id && styles.chipActive]}
            >
              <Text style={[styles.chipText, targetAgent === ag.id && styles.chipTextActive]}>{ag.name}</Text>
            </Pressable>
          ))}
        </View>
        <Field
          label={t("รายละเอียดงาน", "Task title")}
          value={title}
          onChangeText={setTitle}
          placeholder={t("เช่น สรุปรายงานประจำวัน", "e.g. Prepare daily summary")}
        />
        <PrimaryButton
          label={t("สร้างงาน", "Create Task")}
          loading={busy}
          disabled={!targetAgent || !title.trim()}
          onPress={() => void addTask()}
        />
      </Card>

      <SectionTitle title={t("งานที่เปิดอยู่", "Open Tasks")} right={`${openTasks.length}`} />
      {openTasks.length === 0 && !refreshing ? (
        <EmptyState title={t("ไม่มีงานค้าง", "No open tasks")} />
      ) : (
        openTasks.map((item) => (
          <Card key={item.id} style={styles.itemCard}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.meta}>{item.agentName}</Text>
              </View>
              <GhostButton label={t("ปิดงาน", "Close")} disabled={busy} onPress={() => void markClosed(item.id)} />
            </View>
          </Card>
        ))
      )}

      {closedTasks.length > 0 ? (
        <>
          <SectionTitle title={t("ปิดแล้ว", "Closed")} right={`${closedTasks.length}`} />
          {closedTasks.slice(0, 10).map((item) => (
            <Card key={item.id} style={styles.itemCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.meta}>{item.title}</Text>
                <Badge label={item.agentName} />
              </View>
            </Card>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 10 },
  formCard: { gap: 12 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primaryBg, borderColor: colors.primaryBg },
  chipText: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: colors.primaryText },
  itemCard: { gap: 6 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  flex: { flex: 1, gap: 2 },
  itemTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 13 },
});
