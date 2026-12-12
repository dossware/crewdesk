export const AGENT_SCOPES = ["personal", "shared"] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];

export function isAgentScope(value: unknown): value is AgentScope {
  return typeof value === "string" && AGENT_SCOPES.some((item) => item === value);
}

// This server is for the organization only, so items are shared with everyone by default.
// Pass "personal" explicitly to keep something private to its creator.
export function requestedScope(value: unknown, _isAdmin: boolean): AgentScope {
  return value === "personal" ? "personal" : "shared";
}

export function canCreateScope(_isAdmin: boolean, _scope: AgentScope): boolean {
  return true;
}

export function canViewAgent(userId: string, agent: { userId: string; scope: AgentScope }): boolean {
  return agent.scope === "shared" || agent.userId === userId;
}

export function canEditAgent(isAdmin: boolean, userId: string, agent: { userId: string; scope: AgentScope }): boolean {
  if (agent.scope === "shared") return isAdmin || agent.userId === userId;
  return agent.userId === userId;
}

export function canViewWorkflow(userId: string, workflow: { userId: string; scope: AgentScope }): boolean {
  return workflow.scope === "shared" || workflow.userId === userId;
}

export function canEditWorkflow(
  isAdmin: boolean,
  userId: string,
  workflow: { userId: string; scope: AgentScope },
): boolean {
  if (workflow.scope === "shared") return isAdmin || workflow.userId === userId;
  return workflow.userId === userId;
}

export function resolveAdminRole(input: {
  existingAdmins: readonly string[];
  userId: string;
  userEmail?: string | null;
  ownerEmail?: string | null;
  ownerUserId?: string | null;
}): { isAdmin: boolean; claim: boolean } {
  if (input.existingAdmins.includes(input.userId)) return { isAdmin: true, claim: false };
  const email = input.userEmail?.trim().toLowerCase() ?? "";
  const ownerEmail = input.ownerEmail?.trim().toLowerCase() ?? "";
  const ownerUserId = input.ownerUserId?.trim() ?? "";
  const namedOwner =
    (ownerUserId !== "" && ownerUserId === input.userId) || (ownerEmail !== "" && ownerEmail === email);
  if (namedOwner) return { isAdmin: true, claim: false };
  if (input.existingAdmins.length === 0) return { isAdmin: true, claim: true };
  return { isAdmin: false, claim: false };
}
