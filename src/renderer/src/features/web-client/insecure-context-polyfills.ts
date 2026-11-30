/**
 * Browsers only give `crypto.randomUUID` to secure contexts (HTTPS, or HTTP on localhost). A
 * self-hosted server opened over plain HTTP on an IP address or a LAN name is not one, and every
 * request id in the web client would throw a TypeError. `crypto.getRandomValues` is available in
 * every context, so build version 4 UUIDs from it there.
 */
export function randomUuidV4(random: (bytes: Uint8Array) => Uint8Array): string {
  const bytes = random(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

interface RandomSource {
  getRandomValues(bytes: Uint8Array): Uint8Array;
  randomUUID?: () => string;
}

export function installInsecureContextPolyfills(target: { crypto?: RandomSource } = globalThis): void {
  const crypto = target.crypto;
  if (!crypto || typeof crypto.randomUUID === "function" || typeof crypto.getRandomValues !== "function") return;
  Object.defineProperty(crypto, "randomUUID", {
    configurable: true,
    writable: true,
    value: () => randomUuidV4((bytes) => crypto.getRandomValues(bytes)),
  });
}

installInsecureContextPolyfills();
