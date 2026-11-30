import { describe, expect, it, vi } from "vitest";
import { assertRemoteHttpUrl, callMcpTool, listMcpTools, mcpToolName } from "../src/server/local-workspace-mcp";

describe("MCP connectors", () => {
  it("allows only remote HTTP URLs and rejects stdio or file targets", () => {
    expect(assertRemoteHttpUrl("https://mcp.example.com/mcp")).toBe("https://mcp.example.com/mcp");
    expect(() => assertRemoteHttpUrl("stdio://server")).toThrow(/http/i);
    expect(() => assertRemoteHttpUrl("file:///etc/passwd")).toThrow(/http/i);
    expect(() => assertRemoteHttpUrl("command")).toThrow(/valid/i);
  });

  it("lists and calls tools over Streamable HTTP without logging the auth token", async () => {
    const token = "super-secret-mcp-token";
    const logs: string[] = [];
    const spy = vi.spyOn(console, "info").mockImplementation((...args) => {
      logs.push(args.map(String).join(" "));
    });
    const spyWarn = vi.spyOn(console, "warn").mockImplementation((...args) => {
      logs.push(args.map(String).join(" "));
    });
    const spyError = vi.spyOn(console, "error").mockImplementation((...args) => {
      logs.push(args.map(String).join(" "));
    });
    const fetchImpl = async (_url: string | URL, init?: RequestInit) => {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
      if (body.method === "initialize") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-03-26" } }), {
          headers: { "content-type": "application/json", "mcp-session-id": "s1" },
        });
      }
      if (body.method === "notifications/initialized") return new Response(null, { status: 204 });
      if (body.method === "tools/list") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 2,
            result: {
              tools: [
                {
                  name: "search",
                  description: "Search docs",
                  inputSchema: { type: "object", properties: { q: { type: "string" } } },
                },
              ],
            },
          }),
          { headers: { "content-type": "application/json" } },
        );
      }
      if (body.method === "tools/call") {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: 2, result: { content: [{ type: "text", text: "found it" }] } }),
          { headers: { "content-type": "application/json" } },
        );
      }
      return new Response("nope", { status: 404 });
    };
    const tools = await listMcpTools({
      url: "https://mcp.example.com/mcp",
      transport: "http",
      headerName: "Authorization",
      authValue: `Bearer ${token}`,
      fetchImpl,
    });
    expect(tools[0]?.name).toBe("search");
    const result = await callMcpTool({
      url: "https://mcp.example.com/mcp",
      transport: "http",
      authValue: `Bearer ${token}`,
      name: "search",
      arguments: { q: "hello" },
      fetchImpl,
    });
    expect(result).toBe("found it");
    expect(mcpToolName("abcd-1234-efgh", "search")).toBe("mcp_abcd1234_search");
    expect(logs.join("\n")).not.toContain(token);
    spy.mockRestore();
    spyWarn.mockRestore();
    spyError.mockRestore();
  });
});
