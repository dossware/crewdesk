-- Shared/central groups: visible to every workspace user; admins edit. Chats stay per-user.
ALTER TABLE local_workspace_groups ADD COLUMN scope TEXT NOT NULL DEFAULT 'personal';

CREATE INDEX IF NOT EXISTS local_workspace_groups_scope_updated
  ON local_workspace_groups (scope, updated_at DESC);
