-- OAuth sign-in for MCP connectors added from chat.
-- Flows are short-lived and single-use; the callback consumes them by state.
CREATE TABLE IF NOT EXISTS local_workspace_mcp_oauth_flows (
  state TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  token_endpoint TEXT NOT NULL,
  client_id TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  resource TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Refresh material for connectors that signed in through OAuth. The access token
-- itself lives in local_workspace_mcp_servers.auth_ciphertext like any other header.
CREATE TABLE IF NOT EXISTS local_workspace_mcp_oauth (
  server_id TEXT PRIMARY KEY,
  token_endpoint TEXT NOT NULL,
  client_id TEXT NOT NULL,
  resource TEXT NOT NULL,
  refresh_ciphertext TEXT,
  refresh_iv TEXT,
  access_expires_at INTEGER NOT NULL DEFAULT 0
);
