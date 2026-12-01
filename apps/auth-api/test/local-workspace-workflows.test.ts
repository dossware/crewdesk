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

class MemoryWorkflows implements WorkflowDb {
  workflows = new Map<string, WorkflowRecord>();
  versions = new Map<string, WorkflowVersionRecord>();

  async first(sql: string, ...values: unknown[]): Promise<unknown> {
    if (sql.includes("FROM local_workspace_workflows WHERE id")) {
      const row = this.workflows.get(textAt(values, 0));
      return row && row.user_id === textAt(values, 1) ? row : null;
    }
    if (sql.includes("FROM local_workspace_workflow_versions WHERE id")) {
      const row = this.versions.get(textAt(values, 0));
      return row && row.workflow_id === textAt(values, 1) ? row : null;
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
): Promise<{ status: number; value: unknown }> {
  const response = await handleLocalWorkflows({ db, userId, path, method: "POST", body });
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

  it("keeps other users' workflows private and stubs run endpoints", async () => {
    const db = new MemoryWorkflows();
    const created = await call(db, "v1/local/workflows/create", { title: "Private" });
    const id = workflowIdOf(created.value);
    const hidden = await call(db, "v1/local/workflows/get", { workflowId: id }, "user-2");
    expect(hidden.status).toBe(404);
    const start = await call(db, "v1/local/workflows/start-run", { workflowId: id, requestId: "req-1" });
    expect(start.status).toBe(501);
    const row = db.workflows.get(id);
    if (!row) throw new Error("row missing");
    expect(workflowSummary(row).title).toBe("Private");
    expect(workflowDetail(row).triggers).toEqual([]);
  });
});
