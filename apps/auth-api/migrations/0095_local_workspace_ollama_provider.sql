-- Allow Ollama as a local workspace provider (OpenAI-compatible host).
CREATE TABLE local_workspace_settings_next (
  user_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('anthropic', 'openai', 'gemini', 'ollama')),
  key_ciphertext TEXT NOT NULL,
  key_iv TEXT NOT NULL,
  key_last4 TEXT NOT NULL,
  model TEXT,
  updated_at INTEGER NOT NULL
);
INSERT INTO local_workspace_settings_next (
  user_id, provider, key_ciphertext, key_iv, key_last4, model, updated_at
)
SELECT user_id, provider, key_ciphertext, key_iv, key_last4, model, updated_at
FROM local_workspace_settings;
DROP TABLE local_workspace_settings;
ALTER TABLE local_workspace_settings_next RENAME TO local_workspace_settings;

CREATE TABLE local_workspace_provider_keys_next (
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('anthropic', 'openai', 'gemini', 'ollama')),
  key_ciphertext TEXT NOT NULL,
  key_iv TEXT NOT NULL,
  key_last4 TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, provider)
);
INSERT INTO local_workspace_provider_keys_next (
  user_id, provider, key_ciphertext, key_iv, key_last4, updated_at
)
SELECT user_id, provider, key_ciphertext, key_iv, key_last4, updated_at
FROM local_workspace_provider_keys;
DROP TABLE local_workspace_provider_keys;
ALTER TABLE local_workspace_provider_keys_next RENAME TO local_workspace_provider_keys;
