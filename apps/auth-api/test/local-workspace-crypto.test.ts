import { describe, expect, it } from "vitest";
import { decryptApiKey, encryptApiKey } from "../src/server/local-workspace-crypto";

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
