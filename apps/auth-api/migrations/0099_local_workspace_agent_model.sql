-- Per-agent AI model. NULL provider = follow the account default in Settings.
ALTER TABLE local_workspace_agents ADD COLUMN provider TEXT;
ALTER TABLE local_workspace_agents ADD COLUMN model TEXT;
