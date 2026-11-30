import { describe, expect, test } from "bun:test";
import { installInsecureContextPolyfills, randomUuidV4 } from "./insecure-context-polyfills";

describe("insecure context polyfills", () => {
  test("builds version 4 UUIDs", () => {
    const id = randomUuidV4((bytes) => bytes.fill(0xff));
    expect(id).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
    expect(randomUuidV4((bytes) => crypto.getRandomValues(bytes))).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
  });

  test("adds randomUUID only where it is missing", () => {
    const getRandomValues = (bytes: Uint8Array) => crypto.getRandomValues(bytes);
    const insecure: { getRandomValues: typeof getRandomValues; randomUUID?: () => string } = { getRandomValues };
    installInsecureContextPolyfills({ crypto: insecure });
    expect(insecure.randomUUID?.()).toMatch(/^[0-9a-f-]{36}$/u);

    const native = () => "native";
    const secure = { getRandomValues, randomUUID: native };
    installInsecureContextPolyfills({ crypto: secure });
    expect(secure.randomUUID).toBe(native);
  });
});
