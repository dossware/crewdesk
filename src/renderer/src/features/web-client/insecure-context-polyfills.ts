/**
 * Browsers only give `crypto.randomUUID` to secure contexts (HTTPS, or HTTP on localhost). A
 * self-hosted server opened over plain HTTP on an IP address or a LAN name is not one, and every
 * request id in the web client would throw a TypeError. `crypto.getRandomValues` is available in
 * every context, so build version 4 UUIDs from it there.
 */
export function randomUuidV4(random: (bytes: Uint8Array) => ArrayBufferView): string {
  const view = random(new Uint8Array(16));
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

interface RandomSource {
  getRandomValues(bytes: Uint8Array): ArrayBufferView;
  randomUUID?: () => string;
}

function fillFromWebCrypto(bytes: Uint8Array): Uint8Array {
  const copy = new Uint8Array(bytes.length);
  globalThis.crypto.getRandomValues(copy);
  bytes.set(copy);
  return bytes;
}

export function installInsecureContextPolyfills(target?: { crypto?: RandomSource }): void {
  const crypto = target?.crypto ?? globalThis.crypto;
  if (!crypto || typeof crypto.randomUUID === "function" || typeof crypto.getRandomValues !== "function") return;
  const source = target?.crypto;
  const random = source ? (bytes: Uint8Array) => source.getRandomValues(bytes) : fillFromWebCrypto;
  Object.defineProperty(crypto, "randomUUID", {
    configurable: true,
    writable: true,
    value: () => randomUuidV4(random),
  });
}

installInsecureContextPolyfills();
