CREATE TABLE IF NOT EXISTS local_workspace_search_settings (
  user_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('brave', 'tavily', 'searxng')),
  key_ciphertext TEXT,
  key_iv TEXT,
  key_last4 TEXT,
  endpoint TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS local_workspace_memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS local_workspace_memories_agent
  ON local_workspace_memories(user_id, agent_id, created_at DESC);
