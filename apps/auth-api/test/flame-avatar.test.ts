import {
  encodeFlameLook,
  flameAvatarSeed,
  lookFromAgentId,
  parseFlameLook,
  randomFlameLook,
  storedFlameLook,
} from "@openbot/contracts/flame-avatar";
import { describe, expect, it } from "vitest";
import { isAvatarLook } from "../src/server/local-workspace-tools";

describe("flame avatar looks", () => {
  it("parses dotted, hyphen, and flame seed forms", () => {
    const look = { style: "blaze", color: "gold", shape: "beast" } as const;
    expect(parseFlameLook("blaze.gold.beast")).toEqual(look);
    expect(parseFlameLook("blaze-gold-beast")).toEqual(look);
    expect(parseFlameLook("flame:blaze-gold-beast")).toEqual(look);
    expect(parseFlameLook("FLAME:Blaze.Gold.Beast")).toEqual(look);
    expect(parseFlameLook("s/agent/215/")).toBeNull();
    expect(parseFlameLook("aura.blue")).toBeNull();
    expect(parseFlameLook("aura.blue.dragon")).toBeNull();
  });

  it("encodes a storage look and a valid client seed", () => {
    const look = { style: "aura", color: "purple", shape: "mage" } as const;
    expect(encodeFlameLook(look)).toBe("aura.purple.mage");
    expect(flameAvatarSeed(look)).toBe("flame:aura-purple-mage");
    expect(storedFlameLook("flame:aura-purple-mage")).toBe("aura.purple.mage");
    expect(storedFlameLook("s/face/0/")).toBeNull();
  });

  it("accepts every stored form as a valid avatar look", () => {
    expect(isAvatarLook("aura.blue.knight")).toBe(true);
    expect(isAvatarLook("wisps-red-rogue")).toBe(true);
    expect(isAvatarLook("flame:blaze-gold-beast")).toBe(true);
    expect(isAvatarLook("s/agent/215/blue")).toBe(false);
    expect(isAvatarLook("")).toBe(false);
  });

  it("picks a stable default look from an agent id", () => {
    const first = lookFromAgentId("agent-abc-123");
    const second = lookFromAgentId("agent-abc-123");
    const other = lookFromAgentId("agent-xyz-999");
    expect(first).toEqual(second);
    expect(first).not.toEqual(other);
    expect(parseFlameLook(encodeFlameLook(first))).toEqual(first);
  });

  it("can roll a random look within the allowed set", () => {
    let next = 0;
    const sequence = [0, 0.5, 0.99];
    const look = randomFlameLook(() => {
      const value = sequence[next] ?? 0;
      next += 1;
      return value;
    });
    expect(look).toEqual({ style: "aura", color: "purple", shape: "rogue" });
  });
});
