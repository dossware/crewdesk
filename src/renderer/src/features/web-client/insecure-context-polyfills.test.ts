import { describe, expect, test } from "vitest";
import { installInsecureContextPolyfills, randomUuidV4 } from "./insecure-context-polyfills";

function fillWithCrypto(bytes: Uint8Array): Uint8Array {
  const copy = new Uint8Array(bytes.length);
  crypto.getRandomValues(copy);
  bytes.set(copy);
  return bytes;
}

describe("insecure context polyfills", () => {
  test("builds version 4 UUIDs", () => {
    const id = randomUuidV4((bytes) => bytes.fill(0xff));
    expect(id).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
    expect(randomUuidV4(fillWithCrypto)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
  });

  test("adds randomUUID only where it is missing", () => {
    const insecure: { getRandomValues: typeof fillWithCrypto; randomUUID?: () => string } = {
      getRandomValues: fillWithCrypto,
    };
    installInsecureContextPolyfills({ crypto: insecure });
    expect(insecure.randomUUID?.()).toMatch(/^[0-9a-f-]{36}$/u);

    const native = () => "native";
    const secure = { getRandomValues: fillWithCrypto, randomUUID: native };
    installInsecureContextPolyfills({ crypto: secure });
    expect(secure.randomUUID).toBe(native);
  });
});
