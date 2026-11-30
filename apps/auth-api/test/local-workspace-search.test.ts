import { describe, expect, it } from "vitest";
import { formatSearchHits, webSearch } from "../src/server/local-workspace-search";

describe("web search providers", () => {
  it("calls Brave with the subscription header and returns hits", async () => {
    const key = "brave-secret-key";
    let seen = "";
    const fetchImpl = async (input: string | URL, init?: RequestInit) => {
      seen = String(input);
      const headers = new Headers(init?.headers);
      expect(headers.get("x-subscription-token")).toBe(key);
      return new Response(
        JSON.stringify({
          web: { results: [{ title: "Crewdesk", url: "https://example.com", description: "Workspace docs" }] },
        }),
        { headers: { "content-type": "application/json" } },
      );
    };
    const hits = await webSearch({ provider: "brave", query: "crewdesk", apiKey: key, fetchImpl });
    expect(seen).toContain("api.search.brave.com");
    expect(hits[0]?.title).toBe("Crewdesk");
    expect(formatSearchHits(hits)).toContain("https://example.com");
  });

  it("calls Tavily with a JSON body and does not require an endpoint", async () => {
    const fetchImpl = async (_input: string | URL, init?: RequestInit) => {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
      expect(body.api_key).toBe("tvly-secret");
      expect(body.query).toBe("openbot");
      return new Response(
        JSON.stringify({ results: [{ title: "OpenBot", url: "https://openbot.example", content: "Docs" }] }),
        { headers: { "content-type": "application/json" } },
      );
    };
    const hits = await webSearch({ provider: "tavily", query: "openbot", apiKey: "tvly-secret", fetchImpl });
    expect(hits).toHaveLength(1);
  });

  it("rejects a private SearXNG endpoint", async () => {
    await expect(
      webSearch({
        provider: "searxng",
        query: "test",
        endpoint: "http://127.0.0.1:8888",
        resolve: async () => ["127.0.0.1"],
      }),
    ).rejects.toThrow(/private/i);
  });
});
