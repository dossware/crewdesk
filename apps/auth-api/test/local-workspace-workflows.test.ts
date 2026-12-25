import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { describe, expect, it } from "vitest";
import {
  EMPTY_GRAPH,
  handleLocalWorkflows,
  readWorkflowGraph,
  trimWorkflowTitle,
  type WorkflowDb,
  type WorkflowRecord,
  type WorkflowVersionRecord,
  workflowDetail,
  workflowSummary,
} from "../src/server/local-workspace-workflows";

function textAt(values: unknown[], index: number): string {
  const value = values[index];
  return isString(value) ? value : "";
}

function numberAt(values: unknown[], index: number): number {
  const value = values[index];
  return typeof value === "number" ? value : 0;
}

type RunRow = {
  id: string;
  workflow_id: string;
  user_id: string;
  number: number;
  trigger_node_id: string | null;
  source: string;
  status: string;
  error: string | null;
  started_at: string;
  ended_at: string | null;
  request_id: string | null;
};

type StepRow = {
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
};

class MemoryWorkflows implements WorkflowDb {
  workflows = new Map<string, WorkflowRecord>();
  versions = new Map<string, WorkflowVersionRecord>();
  runs = new Map<string, RunRow>();
  steps = new Map<string, StepRow>();

  async first(sql: string, ...values: unknown[]): Promise<unknown> {
    if (sql.includes("FROM local_workspace_workflows WHERE id")) {
      const row = this.workflows.get(textAt(values, 0));
      return row && row.user_id === textAt(values, 1) ? row : null;
    }
    if (sql.includes("FROM local_workspace_workflow_versions WHERE id")) {
      const row = this.versions.get(textAt(values, 0));
      return row && row.workflow_id === textAt(values, 1) ? row : null;
    }
    if (sql.includes("FROM local_workspace_workflow_runs WHERE user_id") && sql.includes("request_id")) {
      const userId = textAt(values, 0);
      const requestId = textAt(values, 1);
      return [...this.runs.values()].find((run) => run.user_id === userId && run.request_id === requestId) ?? null;
    }
    if (sql.includes("COUNT(*) AS n FROM local_workspace_workflow_runs")) {
      const workflowId = textAt(values, 0);
      return { n: [...this.runs.values()].filter((run) => run.workflow_id === workflowId).length };
    }
    if (sql.includes("FROM local_workspace_workflow_steps WHERE run_id") && sql.includes("node_id")) {
      const runId = textAt(values, 0);
      const nodeId = textAt(values, 1);
      const matches = [...this.steps.values()]
        .filter((step) => step.run_id === runId && step.node_id === nodeId)
        .sort((left, right) => right.attempt - left.attempt);
      return matches[0] ?? null;
    }
    if (sql.includes("FROM local_workspace_workflow_steps WHERE id")) {
      return this.steps.get(textAt(values, 0)) ?? null;
    }
    if (sql.includes("FROM local_workspace_workflow_runs WHERE id")) {
      const run = this.runs.get(textAt(values, 0));
      return run && run.user_id === textAt(values, 1) ? run : null;
    }
    return null;
  }

  async all(sql: string, ...values: unknown[]): Promise<unknown[]> {
    if (sql.includes("FROM local_workspace_workflows WHERE user_id")) {
      const userId = textAt(values, 0);
      return [...this.workflows.values()]
        .filter((row) => row.user_id === userId)
        .sort((left, right) => right.updated_at.localeCompare(left.updated_at));
    }
    if (sql.includes("FROM local_workspace_workflow_versions WHERE workflow_id")) {
      const workflowId = textAt(values, 0);
      return [...this.versions.values()]
        .filter((row) => row.workflow_id === workflowId)
        .sort((left, right) => right.revision - left.revision);
    }
    if (sql.includes("FROM local_workspace_workflow_runs WHERE workflow_id")) {
      const workflowId = textAt(values, 0);
      const userId = textAt(values, 1);
      return [...this.runs.values()]
        .filter((run) => run.workflow_id === workflowId && run.user_id === userId)
        .sort((left, right) => right.number - left.number);
    }
    if (sql.includes("FROM local_workspace_workflow_steps WHERE run_id")) {
      const runId = textAt(values, 0);
      return [...this.steps.values()]
        .filter((step) => step.run_id === runId)
        .sort((left, right) => String(left.started_at).localeCompare(String(right.started_at)));
    }
    return [];
  }

  async run(sql: string, ...values: unknown[]): Promise<void> {
    if (sql.startsWith("INSERT INTO local_workspace_workflows")) {
      this.workflows.set(textAt(values, 0), {
        id: textAt(values, 0),
        user_id: textAt(values, 1),
        title: textAt(values, 2),
        graph_json: textAt(values, 3),
        revision: numberAt(values, 4),
        paused: numberAt(values, 5),
        webhook_secrets_json: textAt(values, 6),
        created_at: textAt(values, 7),
        updated_at: textAt(values, 8),
      });
      return;
    }
    if (sql.startsWith("INSERT INTO local_workspace_workflow_versions")) {
      this.versions.set(textAt(values, 0), {
        id: textAt(values, 0),
        workflow_id: textAt(values, 1),
        revision: numberAt(values, 2),
        kind: textAt(values, 3),
        graph_json: textAt(values, 4),
        created_at: textAt(values, 5),
      });
      return;
    }
    if (sql.startsWith("INSERT INTO local_workspace_workflow_runs")) {
      this.runs.set(textAt(values, 0), {
        id: textAt(values, 0),
        workflow_id: textAt(values, 1),
        user_id: textAt(values, 2),
        number: numberAt(values, 3),
        trigger_node_id: isString(values[4]) ? values[4] : null,
        source: textAt(values, 5),
        status: textAt(values, 6),
        error: isString(values[7]) ? values[7] : null,
        started_at: textAt(values, 8),
        ended_at: isString(values[9]) ? values[9] : null,
        request_id: isString(values[10]) ? values[10] : null,
      });
      return;
    }
    if (sql.startsWith("INSERT INTO local_workspace_workflow_steps")) {
      this.steps.set(textAt(values, 0), {
        id: textAt(values, 0),
        workflow_id: textAt(values, 1),
        run_id: textAt(values, 2),
        node_id: textAt(values, 3),
        attempt: numberAt(values, 4),
        agent_id: isString(values[5]) ? values[5] : null,
        status: textAt(values, 6),
        output: isString(values[7]) ? values[7] : null,
        branch: isString(values[8]) ? values[8] : null,
        error: isString(values[9]) ? values[9] : null,
        started_at: isString(values[10]) ? values[10] : null,
        ended_at: isString(values[11]) ? values[11] : null,
      });
      return;
    }
    if (sql.startsWith("UPDATE local_workspace_workflow_runs SET status")) {
      const run = this.runs.get(textAt(values, 3));
      if (run) {
        this.runs.set(run.id, {
          ...run,
          status: textAt(values, 0),
          error: isString(values[1]) ? values[1] : null,
          ended_at: isString(values[2]) ? values[2] : null,
        });
      }
      return;
    }
    if (sql.startsWith("UPDATE local_workspace_workflows SET title")) {
      const row = this.workflows.get(textAt(values, 2));
      if (row && row.user_id === textAt(values, 3)) {
        this.workflows.set(row.id, { ...row, title: textAt(values, 0), updated_at: textAt(values, 1) });
      }
      return;
    }
    if (sql.startsWith("UPDATE local_workspace_workflows SET graph_json")) {
      const row = this.workflows.get(textAt(values, 3));
      if (row && row.user_id === textAt(values, 4)) {
        this.workflows.set(row.id, {
          ...row,
          graph_json: textAt(values, 0),
          revision: numberAt(values, 1),
          updated_at: textAt(values, 2),
        });
      }
      return;
    }
    if (sql.startsWith("UPDATE local_workspace_workflows SET webhook_secrets_json")) {
      const row = this.workflows.get(textAt(values, 2));
      if (row && row.user_id === textAt(values, 3)) {
        this.workflows.set(row.id, {
          ...row,
          webhook_secrets_json: textAt(values, 0),
          updated_at: textAt(values, 1),
        });
      }
      return;
    }
    if (sql.startsWith("DELETE FROM local_workspace_workflow_versions")) {
      const workflowId = textAt(values, 0);
      for (const [id, row] of this.versions) {
        if (row.workflow_id === workflowId) this.versions.delete(id);
      }
      return;
    }
    if (sql.startsWith("DELETE FROM local_workspace_workflows")) {
      const row = this.workflows.get(textAt(values, 0));
      if (row && row.user_id === textAt(values, 1)) this.workflows.delete(row.id);
    }
  }
}

async function call(
  db: MemoryWorkflows,
  path: string,
  body: unknown = {},
  userId = "user-1",
  runAgent?: (agentId: string, prompt: string) => Promise<string>,
): Promise<{ status: number; value: unknown }> {
  const response = await handleLocalWorkflows({ db, userId, path, method: "POST", body, runAgent });
  if (!response) throw new Error("unhandled");
  return { status: response.status, value: await response.json() };
}

function workflowIdOf(value: unknown): string {
  if (!isDynamicRecord(value) || !isDynamicRecord(value.summary) || !isString(value.summary.id)) {
    throw new Error("missing workflow id");
  }
  return value.summary.id;
}

describe("local workspace workflows", () => {
  it("trims titles and defaults an empty graph", () => {
    expect(trimWorkflowTitle("  Draft  ")).toBe("Draft");
    expect(trimWorkflowTitle("")).toBeNull();
    expect(readWorkflowGraph(null)).toEqual(EMPTY_GRAPH);
  });

  it("creates, lists, saves, and deletes a workflow", async () => {
    const db = new MemoryWorkflows();
    const created = await call(db, "v1/local/workflows/create", { title: "Launch checklist" });
    expect(created.status).toBe(200);
    expect(isDynamicRecord(created.value) && isDynamicRecord(created.value.summary)).toBe(true);
    const summary =
      isDynamicRecord(created.value) && isDynamicRecord(created.value.summary) ? created.value.summary : {};
    expect(summary.title).toBe("Launch checklist");
    expect(summary.steps).toBe(0);
    expect(isDynamicRecord(created.value) ? created.value.revision : null).toBe(1);
    const id = workflowIdOf(created.value);

    const listed = await call(db, "v1/local/workflows/list");
    const workflows =
      isDynamicRecord(listed.value) && Array.isArray(listed.value.workflows) ? listed.value.workflows : [];
    expect(isDynamicRecord(workflows[0]) ? workflows[0].title : null).toBe("Launch checklist");

    const saved = await call(db, "v1/local/workflows/save-graph", {
      workflowId: id,
      baseRevision: 1,
      graph: {
        nodes: [{ id: "n1", kind: "note", at: { x: 0, y: 0 }, fields: {} }],
        edges: [],
        strokes: [],
      },
    });
    expect(saved.status).toBe(200);
    expect(isDynamicRecord(saved.value) ? saved.value.ok : null).toBe(true);
    expect(isDynamicRecord(saved.value) ? saved.value.revision : null).toBe(2);

    const conflict = await call(db, "v1/local/workflows/save-graph", {
      workflowId: id,
      baseRevision: 1,
      graph: EMPTY_GRAPH,
    });
    expect(isDynamicRecord(conflict.value) ? conflict.value.ok : null).toBe(false);

    const fetched = await call(db, "v1/local/workflows/get", { workflowId: id });
    expect(
      isDynamicRecord(fetched.value) && isDynamicRecord(fetched.value.summary) ? fetched.value.summary.steps : null,
    ).toBe(1);

    const removed = await call(db, "v1/local/workflows/delete", { workflowId: id });
    expect(removed.status).toBe(200);
    const empty = await call(db, "v1/local/workflows/list");
    expect(isDynamicRecord(empty.value) && Array.isArray(empty.value.workflows) ? empty.value.workflows : null).toEqual(
      [],
    );
  });

  it("keeps other users' workflows private", async () => {
    const db = new MemoryWorkflows();
    const created = await call(db, "v1/local/workflows/create", { title: "Private" });
    const id = workflowIdOf(created.value);
    const hidden = await call(db, "v1/local/workflows/get", { workflowId: id }, "user-2");
    expect(hidden.status).toBe(404);
    const row = db.workflows.get(id);
    if (!row) throw new Error("row missing");
    expect(workflowSummary(row).title).toBe("Private");
    expect(workflowDetail(row).triggers).toEqual([]);
  });

  it("runs a workflow and individual steps", async () => {
    const db = new MemoryWorkflows();
    const created = await call(db, "v1/local/workflows/create", { title: "Morning" });
    const id = workflowIdOf(created.value);
    const saved = await call(db, "v1/local/workflows/save-graph", {
      workflowId: id,
      baseRevision: 1,
      graph: {
        nodes: [
          { id: "t1", kind: "trigger", at: { x: 0, y: 0 }, fields: {} },
          { id: "a1", kind: "agent", at: { x: 200, y: 0 }, fields: { agentId: "agent-1", task: "Write a brief" } },
          { id: "o1", kind: "output", at: { x: 400, y: 0 }, fields: { title: "Morning brief" } },
        ],
        edges: [
          { id: "e1", from: "t1", to: "a1" },
          { id: "e2", from: "a1", to: "o1" },
        ],
        strokes: [],
      },
    });
    expect(saved.status).toBe(200);

    const start = await call(
      db,
      "v1/local/workflows/start-run",
      { workflowId: id, requestId: "req-run-1" },
      "user-1",
      async (_agentId, prompt) => `OUT:${prompt}`,
    );
    expect(start.status).toBe(200);
    expect(isDynamicRecord(start.value) && isDynamicRecord(start.value.run) ? start.value.run.status : null).toBe(
      "done",
    );
    expect(isDynamicRecord(start.value) && Array.isArray(start.value.steps) ? start.value.steps.length : 0).toBe(3);

    const empty = await call(db, "v1/local/workflows/start-run", { workflowId: id, requestId: "req-empty" });
    // Without runAgent, agent step fails but HTTP still succeeds with failed run status.
    expect(empty.status).toBe(200);
    expect(isDynamicRecord(empty.value) && isDynamicRecord(empty.value.run) ? empty.value.run.status : null).toBe(
      "failed",
    );

    const step = await call(
      db,
      "v1/local/workflows/run-step",
      { workflowId: id, nodeId: "a1", requestId: "req-step-1" },
      "user-1",
      async () => "step-output",
    );
    expect(step.status).toBe(200);
    expect(isDynamicRecord(step.value) ? step.value.status : null).toBe("done");
    expect(isDynamicRecord(step.value) ? step.value.output : null).toBe("step-output");

    const stop = await call(db, "v1/local/workflows/stop-run", { runId: "any" });
    expect(stop.status).toBe(200);
  });
});
