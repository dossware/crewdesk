import { decodeBase64Url, encodeBase64Url } from "./crypto";

const API_KEY_SALT = "local-workspace-api-key-v1";
const API_KEY_INFO = "settings";
const MCP_AUTH_SALT = "local-workspace-mcp-auth-v1";
const MCP_AUTH_INFO = "mcp-auth";

async function importEncryptionKey(secret: string, salt: string, info: string): Promise<CryptoKey> {
  const seed = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new TextEncoder().encode(salt),
      info: new TextEncoder().encode(info),
    },
    seed,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptValue(
  secret: string,
  value: string,
  salt: string,
  info: string,
): Promise<{ ciphertext: string; iv: string }> {
  const key = await importEncryptionKey(secret, salt, info);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(value));
  return { ciphertext: encodeBase64Url(new Uint8Array(encrypted)), iv: encodeBase64Url(iv) };
}

async function decryptValue(
  secret: string,
  ciphertext: string,
  iv: string,
  salt: string,
  info: string,
): Promise<string> {
  const key = await importEncryptionKey(secret, salt, info);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decodeBase64Url(iv) },
    key,
    decodeBase64Url(ciphertext),
  );
  return new TextDecoder().decode(decrypted);
}

export async function encryptApiKey(secret: string, apiKey: string): Promise<{ ciphertext: string; iv: string }> {
  return encryptValue(secret, apiKey, API_KEY_SALT, API_KEY_INFO);
}

export async function decryptApiKey(secret: string, ciphertext: string, iv: string): Promise<string> {
  return decryptValue(secret, ciphertext, iv, API_KEY_SALT, API_KEY_INFO);
}

export async function encryptMcpAuth(secret: string, value: string): Promise<{ ciphertext: string; iv: string }> {
  return encryptValue(secret, value, MCP_AUTH_SALT, MCP_AUTH_INFO);
}

export async function decryptMcpAuth(secret: string, ciphertext: string, iv: string): Promise<string> {
  return decryptValue(secret, ciphertext, iv, MCP_AUTH_SALT, MCP_AUTH_INFO);
}

const SEARCH_KEY_SALT = "local-workspace-search-key-v1";
const SEARCH_KEY_INFO = "search";

export async function encryptSearchKey(secret: string, value: string): Promise<{ ciphertext: string; iv: string }> {
  return encryptValue(secret, value, SEARCH_KEY_SALT, SEARCH_KEY_INFO);
}

export async function decryptSearchKey(secret: string, ciphertext: string, iv: string): Promise<string> {
  return decryptValue(secret, ciphertext, iv, SEARCH_KEY_SALT, SEARCH_KEY_INFO);
}
