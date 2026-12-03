import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import {
  type AgentScope,
  canEditWorkflow,
  canViewWorkflow,
  isAgentScope,
  requestedScope,
} from "./local-workspace-access";

const TITLE_MAX = 160;
const GRAPH_MAX = 1_000_000;

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function parseRecord(text: string) {
  try {
    const value = JSON.parse(text);
    return isDynamicRecord(value) ? value : null;
  } catch {
    return null;
  }
}

export interface WorkflowDb {
  first(sql: string, ...values: unknown[]): Promise<unknown>;
  all(sql: string, ...values: unknown[]): Promise<unknown[]>;
  run(sql: string, ...values: unknown[]): Promise<void>;
}

export interface WorkflowGraph {
  nodes: unknown[];
  edges: unknown[];
  strokes: unknown[];
}

export interface WorkflowRecord {
  id: string;
  user_id: string;
  title: string;
  graph_json: string;
  revision: number;
  paused: number;
  webhook_secrets_json: string;
  scope: AgentScope;
  created_at: string;
  updated_at: string;
}

const WORKFLOW_SELECT =
  "id, user_id, title, graph_json, revision, paused, webhook_secrets_json, COALESCE(scope, 'personal') AS scope, created_at, updated_at";

export interface WorkflowVersionRecord {
  id: string;
  workflow_id: string;
  revision: number;
  kind: string;
  graph_json: string;
  created_at: string;
}

export const EMPTY_GRAPH: WorkflowGraph = { nodes: [], edges: [], strokes: [] };

function isWorkflowRecord(value: unknown): value is WorkflowRecord {
  return (
    isDynamicRecord(value) &&
    isString(value.id) &&
    isString(value.user_id) &&
    isString(value.title) &&
    isString(value.graph_json) &&
    typeof value.revision === "number" &&
    typeof value.paused === "number" &&
    isString(value.webhook_secrets_json) &&
    isAgentScope(value.scope) &&
    isString(value.created_at) &&
    isString(value.updated_at)
  );
}

function isWorkflowVersionRecord(value: unknown): value is WorkflowVersionRecord {
  return (
    isDynamicRecord(value) &&
    isString(value.id) &&
    isString(value.workflow_id) &&
    typeof value.revision === "number" &&
    isString(value.kind) &&
    isString(value.graph_json) &&
    isString(value.created_at)
  );
}

export function workflowFailure(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status);
}

export function trimWorkflowTitle(value: unknown): string | null {
  if (!isString(value)) return null;
  const title = value.trim().replace(/\s+/gu, " ");
  if (!title || title.length > TITLE_MAX) return null;
  return title;
}

export function readWorkflowGraph(value: unknown): WorkflowGraph {
  if (!isDynamicRecord(value)) return { ...EMPTY_GRAPH };
  return {
    nodes: Array.isArray(value.nodes) ? value.nodes : [],
    edges: Array.isArray(value.edges) ? value.edges : [],
    strokes: Array.isArray(value.strokes) ? value.strokes : [],
  };
}

export function parseWorkflowGraph(jsonText: string): WorkflowGraph {
  try {
    return readWorkflowGraph(parseRecord(jsonText));
  } catch {
    return { ...EMPTY_GRAPH };
  }
}

export function workflowSummary(row: WorkflowRecord) {
  const graph = parseWorkflowGraph(row.graph_json);
  return {
    id: row.id,
    title: row.title,
    steps: graph.nodes.length,
    updatedAt: row.updated_at,
    lastRun: null,
    ...(row.paused === 1 ? { paused: true } : {}),
    // Extra field for local UI; Team codecs ignore unknown keys on decode.
    scope: row.scope,
  };
}

export function workflowDetail(row: WorkflowRecord) {
  return {
    summary: workflowSummary(row),
    graph: parseWorkflowGraph(row.graph_json),
    revision: row.revision,
    triggers: [],
  };
}

export function workflowVersion(row: WorkflowVersionRecord) {
  return { id: row.id, at: row.created_at, kind: row.kind, revision: row.revision };
}

function actionName(path: string): string | null {
  const match = /^v1\/local\/workflows\/([a-z0-9-]+)$/u.exec(path);
  return match?.[1] ?? null;
}

async function loadWorkflow(db: WorkflowDb, userId: string, workflowId: string): Promise<WorkflowRecord | null> {
  const row = await db.first(`SELECT ${WORKFLOW_SELECT} FROM local_workspace_workflows WHERE id = ?`, workflowId);
  if (!isWorkflowRecord(row)) return null;
  if (!canViewWorkflow(userId, { userId: row.user_id, scope: row.scope })) return null;
  return row;
}

async function insertVersion(db: WorkflowDb, row: WorkflowRecord, kind: "create" | "save" | "restore"): Promise<void> {
  await db.run(
    "INSERT INTO local_workspace_workflow_versions (id, workflow_id, revision, kind, graph_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    crypto.randomUUID(),
    row.id,
    row.revision,
    kind,
    row.graph_json,
    row.updated_at,
  );
}

type GraphNode = { id: string; kind: string; fields: Record<string, unknown> };
type GraphEdge = { id: string; from: string; to: string };

function asGraphNodes(graph: WorkflowGraph): GraphNode[] {
  const nodes: GraphNode[] = [];
  for (const raw of graph.nodes) {
    if (!isDynamicRecord(raw) || !isString(raw.id) || !isString(raw.kind)) continue;
    const fields: Record<string, unknown> = {};
    if (isDynamicRecord(raw.fields)) {
      for (const [key, value] of Object.entries(raw.fields)) fields[key] = value;
    }
    nodes.push({ id: raw.id, kind: raw.kind, fields });
  }
  return nodes;
}

function asGraphEdges(graph: WorkflowGraph): GraphEdge[] {
  const edges: GraphEdge[] = [];
  for (const raw of graph.edges) {
    if (!isDynamicRecord(raw) || !isString(raw.id) || !isString(raw.from) || !isString(raw.to)) continue;
    edges.push({ id: raw.id, from: raw.from, to: raw.to });
  }
  return edges;
}

function fieldString(fields: Record<string, unknown>, key: string): string {
  const value = fields[key];
  return isString(value) ? value.trim() : "";
}

function topologicalOrder(nodes: GraphNode[], edges: GraphEdge[], startId: string | null): GraphNode[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const outgoing = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const node of nodes) {
    outgoing.set(node.id, []);
    indegree.set(node.id, 0);
  }
  for (const edge of edges) {
    if (!byId.has(edge.from) || !byId.has(edge.to)) continue;
    outgoing.get(edge.from)!.push(edge.to);
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  }
  const queue: string[] = [];
  if (startId && byId.has(startId)) {
    queue.push(startId);
  } else {
    for (const node of nodes) {
      if ((indegree.get(node.id) ?? 0) === 0) queue.push(node.id);
    }
  }
  const seen = new Set<string>();
  const ordered: GraphNode[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = byId.get(id);
    if (node) ordered.push(node);
    for (const next of outgoing.get(id) ?? []) {
      if (!seen.has(next)) queue.push(next);
    }
  }
  return ordered;
}

function publicStep(row: {
  id: string;
  workflow_id: string;
  run_id: string;
  node_id: string;
  attempt: number;
  agent_id: string | null;
  status: string;
  output: string | null;
  branch: string | null;
  error: string | null;
  started_at: string | null;
  ended_at: string | null;
}) {
  return {
    id: row.id,
    workflowId: row.workflow_id,
    runId: row.run_id,
    nodeId: row.node_id,
    attempt: row.attempt,
    agentId: row.agent_id,
    status: row.status,
    output: row.output,
    branch: row.branch,
    error: row.error,
    startedAt: row.started_at,
    endedAt: row.ended_at,
  };
}

function publicRun(row: {
  id: string;
  workflow_id: string;
  number: number;
  trigger_node_id: string | null;
  source: string;
  status: string;
  error: string | null;
  started_at: string;
  ended_at: string | null;
}) {
  return {
    id: row.id,
    workflowId: row.workflow_id,
    number: row.number,
    triggerNodeId: row.trigger_node_id,
    source: row.source,
    status: row.status,
    error: row.error,
    startedAt: row.started_at,
    endedAt: row.ended_at,
  };
}

const UNSUPPORTED_RUN = "Running a workflow is not available on this server yet.";

const VERBOSE_OUTPUT_HINT =
  "ตอบยาวและละเอียดที่สุดเท่าที่ทำได้ อย่าสรุปสั้นเกิน ครอบคลุมทุกประเด็น มีหัวข้อ ตัวอย่าง และข้อความพร้อมโพสต์ถ้าเกี่ยวข้อง";

const OCR_OUTPUT_HINT =
  "นี่คืองาน OCR: อ่านข้อความจากอินพุตให้ครบทุกบรรทัด รักษาภาษาเดิม (ไทย/อังกฤษ) จัดย่อหน้าให้อ่านง่าย และใส่รายละเอียดที่มองเห็นทั้งหมด (หัวข้อ ราคา ป้าย ตาราง หมายเหตุ) ห้ามสรุปสั้น";

const DEFAULT_OCR_MODEL = "scb10x/typhoon-ocr1.5-3b:latest";

function enrichWorkflowPrompt(kind: string, model: string, prompt: string): string {
  const ocr = kind === "ocr" || /ocr/i.test(model) || /ocr/i.test(prompt);
  const hint = ocr ? OCR_OUTPUT_HINT : VERBOSE_OUTPUT_HINT;
  return `${prompt}\n\n---\n${hint}`;
}

/** Typesets text as a PDF, saves it to the Library, and returns where it can be downloaded. */
export type WorkflowReportSaver = (report: {
  title: string;
  body: string;
  name?: string;
}) => Promise<{ name: string; folder: string; downloadPath: string }>;

async function executeNode(
  node: GraphNode,
  carry: string,
  runAgent: ((agentId: string, prompt: string, model?: string | null) => Promise<string>) | undefined,
  saveReport?: WorkflowReportSaver,
): Promise<{
  status: "done" | "failed";
  output: string | null;
  error: string | null;
  agentId: string | null;
  carry: string;
}> {
  const agentId = fieldString(node.fields, "agentId") || null;
  const model = fieldString(node.fields, "model");
  try {
    if (node.kind === "schedule" || node.kind === "trigger" || node.kind === "webhook" || node.kind === "manual") {
      const output = carry || "Triggered";
      return { status: "done", output, error: null, agentId, carry: output };
    }
    if (node.kind === "prompt") {
      const prompt = fieldString(node.fields, "prompt") || fieldString(node.fields, "task");
      const next = [carry, prompt].filter(Boolean).join("\n\n");
      return { status: "done", output: prompt || next, error: null, agentId, carry: next };
    }
    if (node.kind === "agent" || node.kind === "llm" || node.kind === "ocr") {
      const task =
        fieldString(node.fields, "task") ||
        fieldString(node.fields, "prompt") ||
        (node.kind === "ocr" ? "ทำ OCR อ่านข้อความจากอินพุตให้ครบ" : "");
      const raw = [carry, task].filter(Boolean).join("\n\n") || "Continue the workflow.";
      const prompt = enrichWorkflowPrompt(node.kind, model, raw);
      if (!agentId) throw new Error("Choose an agent for this step.");
      if (!runAgent) throw new Error(UNSUPPORTED_RUN);
      const modelOverride =
        model || (node.kind === "ocr" || /ocr/i.test(task) || /ocr/i.test(carry) ? DEFAULT_OCR_MODEL : null);
      const output = await runAgent(agentId, prompt, modelOverride);
      return { status: "done", output, error: null, agentId, carry: output };
    }
    if (node.kind === "output" || node.kind === "notify" || node.kind === "channel") {
      const target = fieldString(node.fields, "target") || "notify";
      const title = fieldString(node.fields, "title");
      const message = fieldString(node.fields, "message");
      const path = fieldString(node.fields, "path");
      if (target === "file" && saveReport) {
        // File output is a PDF: the step's text (plus any message) is typeset and kept in the Library.
        const reportBody = [message, carry].filter(Boolean).join("\n\n").trim();
        if (!reportBody) throw new Error("The file step has no text to put in the PDF.");
        const reportTitle = title || "Workflow report";
        const file = await saveReport({ title: reportTitle, body: reportBody, name: path || undefined });
        const link = `[${file.name}](${file.downloadPath})`;
        const output = `Saved the PDF "${reportTitle}" to your Library as ${file.folder ? `${file.folder}/` : ""}${file.name}.\n\n${link}`;
        return { status: "done", output, error: null, agentId, carry: output };
      }
      // Prefer the full upstream text; fall back to title/message so File/Notify keep long content.
      const body = [title && target !== "file" ? title : "", message, carry].filter(Boolean).join("\n\n");
      const output = target === "file" ? body || path || "Saved" : body || title || "Done";
      return { status: "done", output, error: null, agentId, carry: output };
    }
    const output = carry || `${node.kind} skipped`;
    return { status: "done", output, error: null, agentId, carry: output };
  } catch (err) {
    const error = err instanceof Error && err.message ? err.message : "Step failed.";
    return { status: "failed", output: null, error, agentId, carry };
  }
}

export async function handleLocalWorkflows(input: {
  db: WorkflowDb;
  userId: string;
  isAdmin?: boolean;
  path: string;
  method: string;
  body: unknown;
  runAgent?: (agentId: string, prompt: string, model?: string | null) => Promise<string>;
  saveReport?: WorkflowReportSaver;
}): Promise<Response | null> {
  if (!input.path.startsWith("v1/local/workflows")) return null;
  if (input.method !== "POST" && input.method !== "GET") {
    return workflowFailure(405, "method_not_allowed", "Use POST for workflow requests.");
  }
  const action = actionName(input.path);
  if (!action) return workflowFailure(404, "not_found", "This path was not found.");
  const body = isDynamicRecord(input.body) ? input.body : {};
  const workflowId = isString(body.workflowId) ? body.workflowId : "";
  const isAdmin = input.isAdmin === true;

  if (action === "list") {
    const rows = (
      await input.db.all(
        `SELECT ${WORKFLOW_SELECT} FROM local_workspace_workflows WHERE user_id = ? OR scope = 'shared' ORDER BY updated_at DESC`,
        input.userId,
      )
    ).filter(isWorkflowRecord);
    return json({ workflows: rows.map(workflowSummary) });
  }

  if (action === "create") {
    const title = trimWorkflowTitle(body.title);
    if (!title) return workflowFailure(400, "invalid_title", "Enter a name for this workflow.");
    // Shared with the whole organization by default; "personal" keeps it private.
    const scope = requestedScope(body.scope, isAdmin);
    const graph = readWorkflowGraph(body.graph);
    const graphJson = JSON.stringify(graph);
    if (graphJson.length > GRAPH_MAX) return workflowFailure(400, "invalid_graph", "That workflow is too large.");
    const now = new Date().toISOString();
    const row: WorkflowRecord = {
      id: crypto.randomUUID(),
      user_id: input.userId,
      title,
      graph_json: graphJson,
      revision: 1,
      paused: body.paused === true ? 1 : 0,
      webhook_secrets_json: "{}",
      scope,
      created_at: now,
      updated_at: now,
    };
    await input.db.run(
      "INSERT INTO local_workspace_workflows (id, user_id, title, graph_json, revision, paused, webhook_secrets_json, scope, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      row.id,
      row.user_id,
      row.title,
      row.graph_json,
      row.revision,
      row.paused,
      row.webhook_secrets_json,
      row.scope,
      row.created_at,
      row.updated_at,
    );
    await insertVersion(input.db, row, "create");
    return json(workflowDetail(row));
  }

  if (action === "get" || action === "rename" || action === "delete" || action === "save-graph") {
    if (!workflowId) return workflowFailure(400, "invalid_id", "Choose a workflow.");
    const row = await loadWorkflow(input.db, input.userId, workflowId);
    if (!row) return workflowFailure(404, "not_found", "That workflow was not found.");
    if (action === "get") return json(workflowDetail(row));
    if (!canEditWorkflow(isAdmin, input.userId, { userId: row.user_id, scope: row.scope })) {
      return workflowFailure(403, "forbidden", "Only an admin can change a shared workflow.");
    }
    if (action === "delete") {
      await input.db.run("DELETE FROM local_workspace_workflow_versions WHERE workflow_id = ?", row.id);
      await input.db.run("DELETE FROM local_workspace_workflows WHERE id = ?", row.id);
      return json({});
    }
    if (action === "rename") {
      const title = trimWorkflowTitle(body.title);
      if (!title) return workflowFailure(400, "invalid_title", "Enter a name for this workflow.");
      const now = new Date().toISOString();
      await input.db.run(
        "UPDATE local_workspace_workflows SET title = ?, updated_at = ? WHERE id = ?",
        title,
        now,
        row.id,
      );
      return json(workflowSummary({ ...row, title, updated_at: now }));
    }
    if (typeof body.baseRevision !== "number" || !Number.isSafeInteger(body.baseRevision)) {
      return workflowFailure(400, "invalid_revision", "That workflow could not be saved.");
    }
    if (body.baseRevision !== row.revision) {
      return json({ ok: false, conflict: workflowDetail(row) });
    }
    const graph = readWorkflowGraph(body.graph);
    const graphJson = JSON.stringify(graph);
    if (graphJson.length > GRAPH_MAX) return workflowFailure(400, "invalid_graph", "That workflow is too large.");
    const now = new Date().toISOString();
    const next: WorkflowRecord = {
      ...row,
      graph_json: graphJson,
      revision: row.revision + 1,
      updated_at: now,
    };
    await input.db.run(
      "UPDATE local_workspace_workflows SET graph_json = ?, revision = ?, updated_at = ? WHERE id = ?",
      next.graph_json,
      next.revision,
      next.updated_at,
      next.id,
    );
    await insertVersion(input.db, next, "save");
    return json({ ok: true, revision: next.revision });
  }

  if (action === "versions" || action === "version-graph" || action === "restore-version") {
    if (!workflowId) return workflowFailure(400, "invalid_id", "Choose a workflow.");
    const row = await loadWorkflow(input.db, input.userId, workflowId);
    if (!row) return workflowFailure(404, "not_found", "That workflow was not found.");
    if (action === "versions") {
      const versions = (
        await input.db.all(
          "SELECT id, workflow_id, revision, kind, graph_json, created_at FROM local_workspace_workflow_versions WHERE workflow_id = ? ORDER BY revision DESC LIMIT 100",
          row.id,
        )
      ).filter(isWorkflowVersionRecord);
      return json({ versions: versions.map(workflowVersion) });
    }
    const versionId = isString(body.versionId) ? body.versionId : "";
    if (!versionId) return workflowFailure(400, "invalid_id", "Choose a version.");
    const versionValue = await input.db.first(
      "SELECT id, workflow_id, revision, kind, graph_json, created_at FROM local_workspace_workflow_versions WHERE id = ? AND workflow_id = ?",
      versionId,
      row.id,
    );
    if (!isWorkflowVersionRecord(versionValue)) return workflowFailure(404, "not_found", "That version was not found.");
    const version = versionValue;
    if (action === "version-graph") return json({ graph: parseWorkflowGraph(version.graph_json) });
    if (!canEditWorkflow(isAdmin, input.userId, { userId: row.user_id, scope: row.scope })) {
      return workflowFailure(403, "forbidden", "Only an admin can change a shared workflow.");
    }
    const now = new Date().toISOString();
    const next: WorkflowRecord = {
      ...row,
      graph_json: version.graph_json,
      revision: row.revision + 1,
      updated_at: now,
    };
    await input.db.run(
      "UPDATE local_workspace_workflows SET graph_json = ?, revision = ?, updated_at = ? WHERE id = ?",
      next.graph_json,
      next.revision,
      next.updated_at,
      next.id,
    );
    await insertVersion(input.db, next, "restore");
    return json(workflowDetail(next));
  }

  if (action === "rotate-webhook-secret") {
    if (!workflowId || !isString(body.nodeId) || !body.nodeId) {
      return workflowFailure(400, "invalid_id", "Choose a workflow trigger.");
    }
    const row = await loadWorkflow(input.db, input.userId, workflowId);
    if (!row) return workflowFailure(404, "not_found", "That workflow was not found.");
    if (!canEditWorkflow(isAdmin, input.userId, { userId: row.user_id, scope: row.scope })) {
      return workflowFailure(403, "forbidden", "Only an admin can change a shared workflow.");
    }
    const secrets: Record<string, string> = {};
    const parsed = parseRecord(row.webhook_secrets_json || "{}");
    if (parsed) {
      for (const [key, value] of Object.entries(parsed)) {
        if (isString(value)) secrets[key] = value;
      }
    }
    const secret = crypto.randomUUID().replaceAll("-", "").slice(0, 32);
    secrets[body.nodeId] = secret;
    await input.db.run(
      "UPDATE local_workspace_workflows SET webhook_secrets_json = ?, updated_at = ? WHERE id = ?",
      JSON.stringify(secrets),
      new Date().toISOString(),
      row.id,
    );
    return json({ secret });
  }

  if (action === "runs") {
    if (!workflowId) return workflowFailure(400, "invalid_id", "Choose a workflow.");
    const limit =
      typeof body.limit === "number" && Number.isSafeInteger(body.limit) ? Math.min(50, Math.max(1, body.limit)) : 20;
    const runs = (await input.db.all(
      "SELECT id, workflow_id, number, trigger_node_id, source, status, error, started_at, ended_at FROM local_workspace_workflow_runs WHERE workflow_id = ? AND user_id = ? ORDER BY number DESC LIMIT ?",
      workflowId,
      input.userId,
      limit,
    )) as Array<Record<string, unknown>>;
    const details = [];
    for (const run of runs) {
      if (!isString(run.id)) continue;
      const steps = (await input.db.all(
        "SELECT id, workflow_id, run_id, node_id, attempt, agent_id, status, output, branch, error, started_at, ended_at FROM local_workspace_workflow_steps WHERE run_id = ? ORDER BY started_at ASC",
        run.id,
      )) as Array<Record<string, unknown>>;
      details.push({
        run: publicRun({
          id: String(run.id),
          workflow_id: String(run.workflow_id),
          number: Number(run.number),
          trigger_node_id: isString(run.trigger_node_id) ? run.trigger_node_id : null,
          source: String(run.source),
          status: String(run.status),
          error: isString(run.error) ? run.error : null,
          started_at: String(run.started_at),
          ended_at: isString(run.ended_at) ? run.ended_at : null,
        }),
        steps: steps.map((step) =>
          publicStep({
            id: String(step.id),
            workflow_id: String(step.workflow_id),
            run_id: String(step.run_id),
            node_id: String(step.node_id),
            attempt: Number(step.attempt) || 1,
            agent_id: isString(step.agent_id) ? step.agent_id : null,
            status: String(step.status),
            output: isString(step.output) ? step.output : null,
            branch: isString(step.branch) ? step.branch : null,
            error: isString(step.error) ? step.error : null,
            started_at: isString(step.started_at) ? step.started_at : null,
            ended_at: isString(step.ended_at) ? step.ended_at : null,
          }),
        ),
      });
    }
    return json({ runs: details, soloSteps: [], nextBefore: null });
  }

  if (action === "run") {
    const runId = isString(body.runId) ? body.runId : "";
    if (!runId) return workflowFailure(400, "invalid_id", "Choose a run.");
    const run = (await input.db.first(
      "SELECT id, workflow_id, number, trigger_node_id, source, status, error, started_at, ended_at FROM local_workspace_workflow_runs WHERE id = ? AND user_id = ?",
      runId,
      input.userId,
    )) as Record<string, unknown> | null;
    if (!run || !isString(run.id)) return workflowFailure(404, "not_found", "That run was not found.");
    const steps = (await input.db.all(
      "SELECT id, workflow_id, run_id, node_id, attempt, agent_id, status, output, branch, error, started_at, ended_at FROM local_workspace_workflow_steps WHERE run_id = ? ORDER BY started_at ASC",
      run.id,
    )) as Array<Record<string, unknown>>;
    return json({
      run: publicRun({
        id: String(run.id),
        workflow_id: String(run.workflow_id),
        number: Number(run.number),
        trigger_node_id: isString(run.trigger_node_id) ? run.trigger_node_id : null,
        source: String(run.source),
        status: String(run.status),
        error: isString(run.error) ? run.error : null,
        started_at: String(run.started_at),
        ended_at: isString(run.ended_at) ? run.ended_at : null,
      }),
      steps: steps.map((step) =>
        publicStep({
          id: String(step.id),
          workflow_id: String(step.workflow_id),
          run_id: String(step.run_id),
          node_id: String(step.node_id),
          attempt: Number(step.attempt) || 1,
          agent_id: isString(step.agent_id) ? step.agent_id : null,
          status: String(step.status),
          output: isString(step.output) ? step.output : null,
          branch: isString(step.branch) ? step.branch : null,
          error: isString(step.error) ? step.error : null,
          started_at: isString(step.started_at) ? step.started_at : null,
          ended_at: isString(step.ended_at) ? step.ended_at : null,
        }),
      ),
    });
  }

  if (action === "start-run") {
    if (!workflowId) return workflowFailure(400, "invalid_id", "Choose a workflow.");
    const requestId = isString(body.requestId) ? body.requestId : "";
    if (!requestId) return workflowFailure(400, "invalid_id", "Missing request id.");
    const existing = (await input.db.first(
      "SELECT id FROM local_workspace_workflow_runs WHERE user_id = ? AND request_id = ?",
      input.userId,
      requestId,
    )) as { id?: string } | null;
    if (existing && isString(existing.id)) {
      const rerunBody = { runId: existing.id };
      const nested = await handleLocalWorkflows({ ...input, path: "v1/local/workflows/run", body: rerunBody });
      return nested ?? workflowFailure(404, "not_found", "That run was not found.");
    }
    const row = await loadWorkflow(input.db, input.userId, workflowId);
    if (!row) return workflowFailure(404, "not_found", "That workflow was not found.");
    const graph = parseWorkflowGraph(row.graph_json);
    const nodes = asGraphNodes(graph);
    const edges = asGraphEdges(graph);
    if (nodes.length === 0) return workflowFailure(400, "invalid_graph", "Add at least one step before running.");
    const fromNodeId = isString(body.fromNodeId) ? body.fromNodeId : null;
    const order = topologicalOrder(nodes, edges, fromNodeId);
    const startedAt = new Date().toISOString();
    const runId = crypto.randomUUID();
    const countRow = (await input.db.first(
      "SELECT COUNT(*) AS n FROM local_workspace_workflow_runs WHERE workflow_id = ?",
      workflowId,
    )) as { n?: number } | null;
    const number = Number(countRow?.n ?? 0) + 1;
    const triggerNode =
      order.find((node) => node.kind === "schedule" || node.kind === "trigger" || node.kind === "webhook") ??
      order[0] ??
      null;
    await input.db.run(
      "INSERT INTO local_workspace_workflow_runs (id, workflow_id, user_id, number, trigger_node_id, source, status, error, started_at, ended_at, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      runId,
      workflowId,
      input.userId,
      number,
      triggerNode?.id ?? null,
      "manual",
      "running",
      null,
      startedAt,
      null,
      requestId,
    );

    const stepRows: ReturnType<typeof publicStep>[] = [];
    let carry = "";
    let failed: string | null = null;
    for (const node of order) {
      const stepId = crypto.randomUUID();
      const stepStarted = new Date().toISOString();
      const result = await executeNode(node, carry, input.runAgent, input.saveReport);
      carry = result.carry;
      if (result.status === "failed") failed = result.error;
      const stepEnded = new Date().toISOString();
      await input.db.run(
        "INSERT INTO local_workspace_workflow_steps (id, workflow_id, run_id, node_id, attempt, agent_id, status, output, branch, error, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        stepId,
        workflowId,
        runId,
        node.id,
        1,
        result.agentId,
        result.status,
        result.output,
        null,
        result.error,
        stepStarted,
        stepEnded,
      );
      stepRows.push(
        publicStep({
          id: stepId,
          workflow_id: workflowId,
          run_id: runId,
          node_id: node.id,
          attempt: 1,
          agent_id: result.agentId,
          status: result.status,
          output: result.output,
          branch: null,
          error: result.error,
          started_at: stepStarted,
          ended_at: stepEnded,
        }),
      );
      if (failed) break;
    }
    const endedAt = new Date().toISOString();
    const runStatus = failed ? "failed" : "done";
    await input.db.run(
      "UPDATE local_workspace_workflow_runs SET status = ?, error = ?, ended_at = ? WHERE id = ?",
      runStatus,
      failed,
      endedAt,
      runId,
    );
    return json({
      run: publicRun({
        id: runId,
        workflow_id: workflowId,
        number,
        trigger_node_id: triggerNode?.id ?? null,
        source: "manual",
        status: runStatus,
        error: failed,
        started_at: startedAt,
        ended_at: endedAt,
      }),
      steps: stepRows,
    });
  }

  if (action === "run-step") {
    if (!workflowId) return workflowFailure(400, "invalid_id", "Choose a workflow.");
    const nodeId = isString(body.nodeId) ? body.nodeId : "";
    const requestId = isString(body.requestId) ? body.requestId : "";
    if (!nodeId) return workflowFailure(400, "invalid_id", "Choose a step.");
    if (!requestId) return workflowFailure(400, "invalid_id", "Missing request id.");
    const existingByRequest = (await input.db.first(
      "SELECT id FROM local_workspace_workflow_runs WHERE user_id = ? AND request_id = ?",
      input.userId,
      requestId,
    )) as { id?: string } | null;
    if (existingByRequest && isString(existingByRequest.id)) {
      const step = (await input.db.first(
        "SELECT id, workflow_id, run_id, node_id, attempt, agent_id, status, output, branch, error, started_at, ended_at FROM local_workspace_workflow_steps WHERE run_id = ? AND node_id = ? ORDER BY attempt DESC",
        existingByRequest.id,
        nodeId,
      )) as Record<string, unknown> | null;
      if (step && isString(step.id)) {
        return json(
          publicStep({
            id: String(step.id),
            workflow_id: String(step.workflow_id),
            run_id: String(step.run_id),
            node_id: String(step.node_id),
            attempt: Number(step.attempt) || 1,
            agent_id: isString(step.agent_id) ? step.agent_id : null,
            status: String(step.status),
            output: isString(step.output) ? step.output : null,
            branch: isString(step.branch) ? step.branch : null,
            error: isString(step.error) ? step.error : null,
            started_at: isString(step.started_at) ? step.started_at : null,
            ended_at: isString(step.ended_at) ? step.ended_at : null,
          }),
        );
      }
    }
    const row = await loadWorkflow(input.db, input.userId, workflowId);
    if (!row) return workflowFailure(404, "not_found", "That workflow was not found.");
    const graph = parseWorkflowGraph(row.graph_json);
    const nodes = asGraphNodes(graph);
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) return workflowFailure(404, "not_found", "That step was not found.");
    const startedAt = new Date().toISOString();
    const runId = crypto.randomUUID();
    const countRow = (await input.db.first(
      "SELECT COUNT(*) AS n FROM local_workspace_workflow_runs WHERE workflow_id = ?",
      workflowId,
    )) as { n?: number } | null;
    const number = Number(countRow?.n ?? 0) + 1;
    await input.db.run(
      "INSERT INTO local_workspace_workflow_runs (id, workflow_id, user_id, number, trigger_node_id, source, status, error, started_at, ended_at, request_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      runId,
      workflowId,
      input.userId,
      number,
      node.kind === "schedule" || node.kind === "trigger" || node.kind === "webhook" ? node.id : null,
      "manual",
      "running",
      null,
      startedAt,
      null,
      requestId,
    );
    const stepId = crypto.randomUUID();
    const stepStarted = new Date().toISOString();
    const result = await executeNode(node, "", input.runAgent, input.saveReport);
    const stepEnded = new Date().toISOString();
    await input.db.run(
      "INSERT INTO local_workspace_workflow_steps (id, workflow_id, run_id, node_id, attempt, agent_id, status, output, branch, error, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      stepId,
      workflowId,
      runId,
      node.id,
      1,
      result.agentId,
      result.status,
      result.output,
      null,
      result.error,
      stepStarted,
      stepEnded,
    );
    const runStatus = result.status === "failed" ? "failed" : "done";
    await input.db.run(
      "UPDATE local_workspace_workflow_runs SET status = ?, error = ?, ended_at = ? WHERE id = ?",
      runStatus,
      result.error,
      stepEnded,
      runId,
    );
    return json(
      publicStep({
        id: stepId,
        workflow_id: workflowId,
        run_id: runId,
        node_id: node.id,
        attempt: 1,
        agent_id: result.agentId,
        status: result.status,
        output: result.output,
        branch: null,
        error: result.error,
        started_at: stepStarted,
        ended_at: stepEnded,
      }),
    );
  }

  if (action === "stop-step" || action === "stop-run" || action === "decide") {
    // Local runs finish synchronously, so stop/decide are acknowledged no-ops.
    return json({});
  }

  if (action === "retry-step") {
    const stepId = isString(body.stepId) ? body.stepId : "";
    const requestId = isString(body.requestId) ? body.requestId : "";
    if (!stepId) return workflowFailure(400, "invalid_id", "Choose a step.");
    if (!requestId) return workflowFailure(400, "invalid_id", "Missing request id.");
    const step = (await input.db.first(
      "SELECT id, workflow_id, run_id, node_id, attempt, agent_id, status, output, branch, error, started_at, ended_at FROM local_workspace_workflow_steps WHERE id = ?",
      stepId,
    )) as Record<string, unknown> | null;
    if (!step || !isString(step.workflow_id) || !isString(step.node_id) || !isString(step.run_id)) {
      return workflowFailure(404, "not_found", "That step was not found.");
    }
    const owned = await loadWorkflow(input.db, input.userId, step.workflow_id);
    if (!owned) return workflowFailure(404, "not_found", "That step was not found.");
    const graph = parseWorkflowGraph(owned.graph_json);
    const node = asGraphNodes(graph).find((item) => item.id === step.node_id);
    if (!node) return workflowFailure(404, "not_found", "That step was not found.");
    const attempt = (Number(step.attempt) || 1) + 1;
    const stepStarted = new Date().toISOString();
    const result = await executeNode(node, isString(step.output) ? "" : "", input.runAgent, input.saveReport);
    const stepEnded = new Date().toISOString();
    const nextId = crypto.randomUUID();
    await input.db.run(
      "INSERT INTO local_workspace_workflow_steps (id, workflow_id, run_id, node_id, attempt, agent_id, status, output, branch, error, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      nextId,
      step.workflow_id,
      step.run_id,
      node.id,
      attempt,
      result.agentId,
      result.status,
      result.output,
      null,
      result.error,
      stepStarted,
      stepEnded,
    );
    await input.db.run(
      "UPDATE local_workspace_workflow_runs SET status = ?, error = ?, ended_at = ? WHERE id = ?",
      result.status === "failed" ? "failed" : "done",
      result.error,
      stepEnded,
      step.run_id,
    );
    return json(
      publicStep({
        id: nextId,
        workflow_id: step.workflow_id,
        run_id: step.run_id,
        node_id: node.id,
        attempt,
        agent_id: result.agentId,
        status: result.status,
        output: result.output,
        branch: null,
        error: result.error,
        started_at: stepStarted,
        ended_at: stepEnded,
      }),
    );
  }

  return workflowFailure(404, "not_found", "This path was not found.");
}
