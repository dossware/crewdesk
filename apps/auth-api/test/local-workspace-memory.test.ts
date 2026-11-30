import { describe, expect, it } from "vitest";
import { formatMemories, selectRelevantMemories } from "../src/server/local-workspace-memory";

describe("agent memory selection", () => {
  const memories = [
    { id: "1", content: "The user's favorite color is gold.", createdAt: 1 },
    { id: "2", content: "Meetings should stay under thirty minutes.", createdAt: 2 },
    { id: "3", content: "The Bangkok office opens at 08:00.", createdAt: 3 },
  ];

  it("prefers memories that share tokens with the query", () => {
    const picked = selectRelevantMemories(memories, "What color does the user like?");
    expect(picked[0]?.id).toBe("1");
    expect(formatMemories(picked)).toContain("favorite color is gold");
  });

  it("falls back to the most recent memories when nothing matches", () => {
    const picked = selectRelevantMemories(memories, "zzzz");
    expect(picked.map((item) => item.id)).toEqual(["3", "2", "1"]);
  });
});
