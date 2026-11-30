import { describe, expect, it } from "vitest";
import {
  decryptApiKey,
  decryptMcpAuth,
  decryptSearchKey,
  encryptApiKey,
  encryptMcpAuth,
  encryptSearchKey,
} from "../src/server/local-workspace-crypto";

describe("local workspace key encryption", () => {
  it("round-trips an API key and never stores the plaintext", async () => {
    const apiKey = "sk-test-12345678";
    const sealed = await encryptApiKey("workspace-secret", apiKey);
    expect(sealed.ciphertext).not.toContain(apiKey);
    expect(sealed.iv).toBeTruthy();
    expect(await decryptApiKey("workspace-secret", sealed.ciphertext, sealed.iv)).toBe(apiKey);
  });

  it("rejects the same ciphertext with a different secret", async () => {
    const sealed = await encryptApiKey("workspace-secret", "sk-test-12345678");
    await expect(decryptApiKey("other-secret", sealed.ciphertext, sealed.iv)).rejects.toThrow();
  });
});

describe("MCP auth encryption", () => {
  it("round-trips a token and does not decrypt with the API-key key", async () => {
    const token = "mcp-secret-token";
    const sealed = await encryptMcpAuth("workspace-secret", token);
    expect(sealed.ciphertext).not.toContain(token);
    expect(await decryptMcpAuth("workspace-secret", sealed.ciphertext, sealed.iv)).toBe(token);
    await expect(decryptApiKey("workspace-secret", sealed.ciphertext, sealed.iv)).rejects.toThrow();
  });
});

describe("search key encryption", () => {
  it("round-trips a search key and does not decrypt with the API-key key", async () => {
    const token = "brave-secret-key";
    const sealed = await encryptSearchKey("workspace-secret", token);
    expect(sealed.ciphertext).not.toContain(token);
    expect(await decryptSearchKey("workspace-secret", sealed.ciphertext, sealed.iv)).toBe(token);
    await expect(decryptApiKey("workspace-secret", sealed.ciphertext, sealed.iv)).rejects.toThrow();
  });
});
