export const AGENT_SCOPES = ["personal", "shared"] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];

export function isAgentScope(value: unknown): value is AgentScope {
  return typeof value === "string" && AGENT_SCOPES.some((item) => item === value);
}

export function requestedScope(value: unknown, isAdmin: boolean): AgentScope {
  if (isAdmin && value === "shared") return "shared";
  return "personal";
}

export function canCreateScope(isAdmin: boolean, scope: AgentScope): boolean {
  return scope === "personal" || isAdmin;
}

export function canViewAgent(userId: string, agent: { userId: string; scope: AgentScope }): boolean {
  return agent.scope === "shared" || agent.userId === userId;
}

export function canEditAgent(isAdmin: boolean, userId: string, agent: { userId: string; scope: AgentScope }): boolean {
  if (agent.scope === "shared") return isAdmin;
  return agent.userId === userId;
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
