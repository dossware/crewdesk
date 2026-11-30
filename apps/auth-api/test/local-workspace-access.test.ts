import { describe, expect, it } from "vitest";
import {
  canCreateScope,
  canEditAgent,
  canViewAgent,
  requestedScope,
  resolveAdminRole,
} from "../src/server/local-workspace-access";

describe("shared versus personal access", () => {
  it("makes the first user an admin and honours a named owner later", () => {
    expect(resolveAdminRole({ existingAdmins: [], userId: "u1" })).toEqual({ isAdmin: true, claim: true });
    expect(
      resolveAdminRole({
        existingAdmins: ["u1"],
        userId: "u2",
        userEmail: "owner@example.com",
        ownerEmail: "owner@example.com",
      }),
    ).toEqual({ isAdmin: true, claim: false });
    expect(resolveAdminRole({ existingAdmins: ["u1"], userId: "u3", userEmail: "other@example.com" })).toEqual({
      isAdmin: false,
      claim: false,
    });
  });

  it("lets everyone use shared agents, but only admins edit or create them", () => {
    const shared = { userId: "u1", scope: "shared" as const };
    const personal = { userId: "u2", scope: "personal" as const };
    expect(canViewAgent("u3", shared)).toBe(true);
    expect(canViewAgent("u3", personal)).toBe(false);
    expect(canViewAgent("u2", personal)).toBe(true);
    expect(canEditAgent(false, "u1", shared)).toBe(false);
    expect(canEditAgent(true, "u3", shared)).toBe(true);
    expect(canEditAgent(false, "u2", personal)).toBe(true);
    expect(canCreateScope(false, "shared")).toBe(false);
    expect(canCreateScope(true, "shared")).toBe(true);
    expect(requestedScope("shared", false)).toBe("personal");
    expect(requestedScope("shared", true)).toBe("shared");
  });
});
