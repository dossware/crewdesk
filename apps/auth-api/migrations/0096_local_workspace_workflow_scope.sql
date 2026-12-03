-- Shared/central workflows: visible to every workspace user; admins edit.
ALTER TABLE local_workspace_workflows ADD COLUMN scope TEXT NOT NULL DEFAULT 'personal';

CREATE INDEX IF NOT EXISTS local_workspace_workflows_scope_updated
  ON local_workspace_workflows (scope, updated_at DESC);
