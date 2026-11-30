ALTER TABLE local_workspace_conversations ADD COLUMN group_id TEXT;
ALTER TABLE local_workspace_conversations ADD COLUMN turn_agent_id TEXT;
ALTER TABLE local_workspace_messages ADD COLUMN agent_id TEXT;
ALTER TABLE local_workspace_agents ADD COLUMN scope TEXT NOT NULL DEFAULT 'personal';

CREATE TABLE IF NOT EXISTS local_workspace_groups (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS local_workspace_groups_user
  ON local_workspace_groups(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS local_workspace_group_members (
  group_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, agent_id)
);

CREATE TABLE IF NOT EXISTS local_workspace_tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  conversation_id TEXT,
  agent_id TEXT,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  step INTEGER NOT NULL DEFAULT 0,
  step_cap INTEGER NOT NULL,
  log TEXT NOT NULL DEFAULT '',
  result TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS local_workspace_tasks_user
  ON local_workspace_tasks(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS local_workspace_tasks_open
  ON local_workspace_tasks(status, updated_at);

CREATE TABLE IF NOT EXISTS local_workspace_admins (
  user_id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS local_workspace_mcp_servers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  transport TEXT NOT NULL CHECK (transport IN ('http', 'sse')),
  auth_header TEXT,
  auth_ciphertext TEXT,
  auth_iv TEXT,
  auth_present INTEGER NOT NULL DEFAULT 0,
  tools_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS local_workspace_mcp_servers_user
  ON local_workspace_mcp_servers(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS local_workspace_mcp_agent_access (
  server_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  PRIMARY KEY (server_id, agent_id)
);

CREATE TABLE IF NOT EXISTS local_workspace_files (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'personal',
  folder TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream',
  size INTEGER NOT NULL,
  storage_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS local_workspace_files_user
  ON local_workspace_files(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS local_workspace_files_shared
  ON local_workspace_files(scope, updated_at DESC);

CREATE TABLE IF NOT EXISTS local_workspace_schedules (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  prompt TEXT NOT NULL,
  agent_id TEXT,
  group_id TEXT,
  hour INTEGER NOT NULL,
  minute INTEGER NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Bangkok',
  paused INTEGER NOT NULL DEFAULT 0,
  last_run_at INTEGER,
  next_run_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS local_workspace_schedules_user
  ON local_workspace_schedules(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS local_workspace_schedules_due
  ON local_workspace_schedules(paused, next_run_at);
