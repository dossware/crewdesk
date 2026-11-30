CREATE TABLE IF NOT EXISTS local_workspace_settings (
  user_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('anthropic', 'openai', 'gemini')),
  key_ciphertext TEXT NOT NULL,
  key_iv TEXT NOT NULL,
  key_last4 TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS local_workspace_agents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS local_workspace_agents_user
  ON local_workspace_agents(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS local_workspace_conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  title TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS local_workspace_conversations_user
  ON local_workspace_conversations(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS local_workspace_conversations_agent
  ON local_workspace_conversations(agent_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS local_workspace_messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS local_workspace_messages_conversation
  ON local_workspace_messages(conversation_id, created_at);
