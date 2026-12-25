import type { WorkflowGraph } from "@openbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { upstreamOutputs } from "./workflow-walk";

const node = (id: string, kind: string) => ({ id, kind, fields: {}, x: 0, y: 0 });
const edge = (from: string, to: string) => ({ id: `${from}->${to}`, from, to });

describe("upstreamOutputs", () => {
  it("collects every upstream output once, oldest first, skipping the trigger", () => {
    const graph = {
      nodes: [
        node("trigger", "trigger"),
        node("news", "agent"),
        node("pdf", "agent"),
        node("approve", "approval"),
        node("check", "condition"),
        node("out", "output"),
      ],
      edges: [
        edge("trigger", "news"),
        edge("news", "pdf"),
        edge("pdf", "approve"),
        edge("approve", "check"),
        edge("check", "out"),
      ],
    } as unknown as WorkflowGraph;
    const latest = new Map([
      ["trigger", { output: "schedule", createdAt: "2026-12-03T08:00:00Z" }],
      ["news", { output: "ข่าววันนี้", createdAt: "2026-12-03T08:00:01Z", endedAt: "2026-12-03T08:01:00Z" }],
      ["pdf", { output: "สรุป PDF", createdAt: "2026-12-03T08:01:00Z", endedAt: "2026-12-03T08:02:00Z" }],
      ["approve", { output: "สรุป PDF", createdAt: "2026-12-03T08:02:00Z", endedAt: "2026-12-03T08:03:00Z" }],
      ["check", { output: "สรุป PDF", createdAt: "2026-12-03T08:03:00Z", endedAt: "2026-12-03T08:03:01Z" }],
    ]);

    expect(upstreamOutputs(graph, "out", latest)).toEqual(["ข่าววันนี้", "สรุป PDF"]);
  });

  it("returns nothing when no upstream step has text", () => {
    const graph = {
      nodes: [node("a", "agent"), node("out", "output")],
      edges: [edge("a", "out")],
    } as unknown as WorkflowGraph;
    expect(upstreamOutputs(graph, "out", new Map())).toEqual([]);
  });
});
