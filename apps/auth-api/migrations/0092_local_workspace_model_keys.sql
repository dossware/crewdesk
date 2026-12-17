-- Preferred chat model + per-provider API keys for local workspace.
ALTER TABLE local_workspace_settings ADD COLUMN model TEXT;

CREATE TABLE IF NOT EXISTS local_workspace_provider_keys (
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('anthropic', 'openai', 'gemini')),
  key_ciphertext TEXT NOT NULL,
  key_iv TEXT NOT NULL,
  key_last4 TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, provider)
);
