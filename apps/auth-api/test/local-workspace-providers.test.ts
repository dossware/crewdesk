import { describe, expect, it } from "vitest";
import { runToolLoop } from "../src/server/local-workspace-providers";
import { WORKSPACE_TOOLS } from "../src/server/local-workspace-tools";

describe("provider tool loop", () => {
  it("runs Anthropic native tool calls through the abstraction and returns the final text", async () => {
    let calls = 0;
    const fetchImpl = async (_url: string | URL, init?: RequestInit) => {
      calls += 1;
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
      if (calls === 1) {
        expect(Array.isArray(body.tools)).toBe(true);
        expect(body.tools[0].name).toBe("create_agent");
        return new Response(
          JSON.stringify({
            content: [
              { type: "text", text: "I will make one." },
              { type: "tool_use", id: "toolu_1", name: "create_agent", input: { name: "Bolt" } },
            ],
          }),
          { headers: { "content-type": "application/json" } },
        );
      }
      const last = body.messages[body.messages.length - 1];
      expect(last.role).toBe("user");
      expect(last.content[0].type).toBe("tool_result");
      expect(last.content[0].content).toContain("Created");
      return new Response(JSON.stringify({ content: [{ type: "text", text: "Bolt is ready." }] }), {
        headers: { "content-type": "application/json" },
      });
    };
    const text = await runToolLoop({
      provider: "anthropic",
      apiKey: "sk-test-key-should-not-appear-in-assertions-as-logs",
      instructions: "You are helpful.",
      history: [],
      userMessage: "Make Bolt",
      tools: WORKSPACE_TOOLS,
      dispatch: async (call) => `Created personal agent ${String(call.input.name)} (agent-9).`,
      bindings: { endpoint: (fallback) => fallback, fetchImpl },
    });
    expect(text).toBe("Bolt is ready.");
    expect(calls).toBe(2);
  });
});
