import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";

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
  created_at: string;
  updated_at: string;
}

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
  const row = await db.first(
    "SELECT id, user_id, title, graph_json, revision, paused, webhook_secrets_json, created_at, updated_at FROM local_workspace_workflows WHERE id = ? AND user_id = ?",
    workflowId,
    userId,
  );
  return isWorkflowRecord(row) ? row : null;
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

const UNSUPPORTED_RUN = "Running a workflow is not available on this server yet.";

export async function handleLocalWorkflows(input: {
  db: WorkflowDb;
  userId: string;
  path: string;
  method: string;
  body: unknown;
}): Promise<Response | null> {
  if (!input.path.startsWith("v1/local/workflows")) return null;
  if (input.method !== "POST" && input.method !== "GET") {
    return workflowFailure(405, "method_not_allowed", "Use POST for workflow requests.");
  }
  const action = actionName(input.path);
  if (!action) return workflowFailure(404, "not_found", "This path was not found.");
  const body = isDynamicRecord(input.body) ? input.body : {};
  const workflowId = isString(body.workflowId) ? body.workflowId : "";

  if (action === "list") {
    const rows = (
      await input.db.all(
        "SELECT id, user_id, title, graph_json, revision, paused, webhook_secrets_json, created_at, updated_at FROM local_workspace_workflows WHERE user_id = ? ORDER BY updated_at DESC",
        input.userId,
      )
    ).filter(isWorkflowRecord);
    return json({ workflows: rows.map(workflowSummary) });
  }

  if (action === "create") {
    const title = trimWorkflowTitle(body.title);
    if (!title) return workflowFailure(400, "invalid_title", "Enter a name for this workflow.");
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
      created_at: now,
      updated_at: now,
    };
    await input.db.run(
      "INSERT INTO local_workspace_workflows (id, user_id, title, graph_json, revision, paused, webhook_secrets_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      row.id,
      row.user_id,
      row.title,
      row.graph_json,
      row.revision,
      row.paused,
      row.webhook_secrets_json,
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
    if (action === "delete") {
      await input.db.run("DELETE FROM local_workspace_workflow_versions WHERE workflow_id = ?", row.id);
      await input.db.run("DELETE FROM local_workspace_workflows WHERE id = ? AND user_id = ?", row.id, input.userId);
      return json({});
    }
    if (action === "rename") {
      const title = trimWorkflowTitle(body.title);
      if (!title) return workflowFailure(400, "invalid_title", "Enter a name for this workflow.");
      const now = new Date().toISOString();
      await input.db.run(
        "UPDATE local_workspace_workflows SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?",
        title,
        now,
        row.id,
        input.userId,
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
      "UPDATE local_workspace_workflows SET graph_json = ?, revision = ?, updated_at = ? WHERE id = ? AND user_id = ?",
      next.graph_json,
      next.revision,
      next.updated_at,
      next.id,
      input.userId,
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
    const now = new Date().toISOString();
    const next: WorkflowRecord = {
      ...row,
      graph_json: version.graph_json,
      revision: row.revision + 1,
      updated_at: now,
    };
    await input.db.run(
      "UPDATE local_workspace_workflows SET graph_json = ?, revision = ?, updated_at = ? WHERE id = ? AND user_id = ?",
      next.graph_json,
      next.revision,
      next.updated_at,
      next.id,
      input.userId,
    );
    await insertVersion(input.db, next, "restore");
    return json(workflowDetail(next));
  }

  if (action === "runs") {
    return json({ runs: [], soloSteps: [], nextBefore: null });
  }

  if (action === "rotate-webhook-secret") {
    if (!workflowId || !isString(body.nodeId) || !body.nodeId) {
      return workflowFailure(400, "invalid_id", "Choose a workflow trigger.");
    }
    const row = await loadWorkflow(input.db, input.userId, workflowId);
    if (!row) return workflowFailure(404, "not_found", "That workflow was not found.");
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
      "UPDATE local_workspace_workflows SET webhook_secrets_json = ?, updated_at = ? WHERE id = ? AND user_id = ?",
      JSON.stringify(secrets),
      new Date().toISOString(),
      row.id,
      input.userId,
    );
    return json({ secret });
  }

  if (
    action === "start-run" ||
    action === "run-step" ||
    action === "stop-step" ||
    action === "stop-run" ||
    action === "retry-step" ||
    action === "decide" ||
    action === "run"
  ) {
    return workflowFailure(501, "unsupported", UNSUPPORTED_RUN);
  }

  return workflowFailure(404, "not_found", "This path was not found.");
}
