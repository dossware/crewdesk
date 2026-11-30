import { describe, expect, it } from "vitest";
import { assertPublicHttpUrl, fetchPublicUrl, isBlockedHostname, SsrfError } from "../src/server/local-workspace-net";

describe("SSRF guard", () => {
  it("blocks private hostnames and IP literals", () => {
    expect(isBlockedHostname("localhost")).toBe(true);
    expect(isBlockedHostname("127.0.0.1")).toBe(true);
    expect(isBlockedHostname("127.1")).toBe(true);
    expect(isBlockedHostname("10.0.0.8")).toBe(true);
    expect(isBlockedHostname("192.168.1.1")).toBe(true);
    expect(isBlockedHostname("172.16.9.1")).toBe(true);
    expect(isBlockedHostname("169.254.169.254")).toBe(true);
    expect(isBlockedHostname("::1")).toBe(true);
    expect(isBlockedHostname("metadata.google.internal")).toBe(true);
    expect(isBlockedHostname("example.com")).toBe(false);
  });

  it("rejects file, loopback and unresolved-to-private URLs", async () => {
    await expect(assertPublicHttpUrl("file:///etc/passwd")).rejects.toBeInstanceOf(SsrfError);
    await expect(assertPublicHttpUrl("http://127.0.0.1/")).rejects.toBeInstanceOf(SsrfError);
    await expect(assertPublicHttpUrl("http://localhost/admin")).rejects.toBeInstanceOf(SsrfError);
    await expect(assertPublicHttpUrl("http://example.internal", async () => ["10.0.0.4"])).rejects.toBeInstanceOf(
      SsrfError,
    );
    await expect(assertPublicHttpUrl("http://example.com", async () => ["127.0.0.1"])).rejects.toBeInstanceOf(
      SsrfError,
    );
    const url = await assertPublicHttpUrl("https://example.com/path", async () => ["93.184.216.34"]);
    expect(url.toString()).toBe("https://example.com/path");
  });

  it("does not follow redirects onto a private address", async () => {
    const fetchImpl = async (input: string | URL) => {
      const href = String(input);
      if (href === "https://example.com/go") {
        return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/secret" } });
      }
      throw new Error(`unexpected fetch ${href}`);
    };
    await expect(
      fetchPublicUrl({
        url: "https://example.com/go",
        fetchImpl,
        resolve: async () => ["93.184.216.34"],
      }),
    ).rejects.toBeInstanceOf(SsrfError);
  });

  it("returns text from a public page", async () => {
    const fetchImpl = async () =>
      new Response("<html><body><h1>Hello</h1><script>secret()</script></body></html>", {
        headers: { "content-type": "text/html" },
      });
    const result = await fetchPublicUrl({
      url: "https://example.com/page",
      fetchImpl,
      resolve: async () => ["93.184.216.34"],
    });
    expect(result.text).toContain("Hello");
    expect(result.text).not.toContain("secret()");
  });
});
