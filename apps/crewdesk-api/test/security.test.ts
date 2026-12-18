import { describe, expect, test } from "bun:test";
import { loadConfig } from "../src/config";
import { openHarness, testConfig } from "./harness";

describe("security hardening", () => {
  test("every response carries baseline security headers and /readyz answers", async () => {
    const h = await openHarness("sqlite");
    try {
      const res = await h.api.fetch(new Request("http://localhost/healthz"));
      expect(res.headers.get("strict-transport-security")).toBe("max-age=63072000; includeSubDomains; preload");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("x-frame-options")).toBe("DENY");
      expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
      expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
      expect((await h.api.fetch(new Request("http://localhost/readyz"))).status).toBe(200);
    } finally {
      await h.close();
    }
  });

  test("repeated bad bearer tokens are throttled per client", async () => {
    const h = await openHarness("sqlite", testConfig({ apiToken: "0123456789abcdef-token" }));
    try {
      const bad = () =>
        h.api.fetch(
          new Request("http://localhost/api/v1/agents", { headers: { authorization: "Bearer wrong" } }),
          "10.1.1.1",
        );
      let last = 0;
      for (let i = 0; i < 20; i++) last = (await bad()).status;
      expect(last).toBe(401);
      expect((await bad()).status).toBe(429);
      const other = await h.api.fetch(
        new Request("http://localhost/api/v1/agents", { headers: { authorization: "Bearer wrong" } }),
        "10.1.1.2",
      );
      expect(other.status).toBe(401);
    } finally {
      await h.close();
    }
  });

  test("CORS_ORIGIN=* is rejected", () => {
    expect(() => loadConfig({ CORS_ORIGIN: "*" })).toThrow();
    expect(loadConfig({ CORS_ORIGIN: "https://app.example" }).corsOrigin).toBe("https://app.example");
  });
});
