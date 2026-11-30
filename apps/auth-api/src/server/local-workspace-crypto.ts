import { decodeBase64Url, encodeBase64Url } from "./crypto";

async function importEncryptionKey(secret: string): Promise<CryptoKey> {
  const seed = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new TextEncoder().encode("local-workspace-api-key-v1"),
      info: new TextEncoder().encode("settings"),
    },
    seed,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptApiKey(secret: string, apiKey: string): Promise<{ ciphertext: string; iv: string }> {
  const key = await importEncryptionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(apiKey));
  return { ciphertext: encodeBase64Url(new Uint8Array(encrypted)), iv: encodeBase64Url(iv) };
}

export async function decryptApiKey(secret: string, ciphertext: string, iv: string): Promise<string> {
  const key = await importEncryptionKey(secret);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decodeBase64Url(iv) },
    key,
    decodeBase64Url(ciphertext),
  );
  return new TextDecoder().decode(decrypted);
}
