CREATE TABLE IF NOT EXISTS local_workspace_workflows (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  graph_json TEXT NOT NULL,
  revision INTEGER NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0,
  webhook_secrets_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS local_workspace_workflows_user_updated
  ON local_workspace_workflows (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS local_workspace_workflow_versions (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  kind TEXT NOT NULL,
  graph_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workflow_id) REFERENCES local_workspace_workflows (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS local_workspace_workflow_versions_workflow
  ON local_workspace_workflow_versions (workflow_id, revision DESC);
