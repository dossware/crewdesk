CREATE TABLE IF NOT EXISTS local_workspace_workflow_runs (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  number INTEGER NOT NULL,
  trigger_node_id TEXT,
  source TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  request_id TEXT
);
CREATE INDEX IF NOT EXISTS local_workspace_workflow_runs_workflow
  ON local_workspace_workflow_runs(workflow_id, number DESC);

CREATE TABLE IF NOT EXISTS local_workspace_workflow_steps (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  agent_id TEXT,
  status TEXT NOT NULL,
  output TEXT,
  branch TEXT,
  error TEXT,
  started_at TEXT,
  ended_at TEXT
);
CREATE INDEX IF NOT EXISTS local_workspace_workflow_steps_run
  ON local_workspace_workflow_steps(run_id);
