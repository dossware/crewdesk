import { join, resolve } from "node:path";
import type { AgentScope } from "./local-workspace-access";

/**
 * Library bytes live on the VM disk. The worker runtime cannot write to disk (EPERM),
 * so every read/write/delete goes through the vertex-live bridge (a real Node process).
 */
export interface LibraryStore {
  write(storageKey: string, bytes: Uint8Array): Promise<void>;
  read(storageKey: string): Promise<Uint8Array>;
  remove(storageKey: string): Promise<void>;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_LIBRARY_BYTES = 200 * 1024 * 1024;
export const DEFAULT_LIBRARY_ROOT = "/data/library";

export function libraryRoot(dataDir?: string | null): string {
  const root =
    dataDir?.trim() || process.env.WORKSPACE_DATA_DIR?.trim() || process.env.CREWDESK_DATA_DIR?.trim() || "/data";
  return join(root, "library");
}

export function sanitizeFileName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replaceAll("\\", "/").split("/").pop()?.trim() ?? "";
  if (!name || name === "." || name === ".." || name.includes("\0") || name.length > 200) return null;
  return name;
}

export function sanitizeFolder(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .replaceAll("\\", "/")
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part && part !== "." && part !== "..")
    .join("/")
    .slice(0, 200);
}

export function isTextMime(mime: string): boolean {
  return mime.startsWith("text/") || mime === "application/json" || mime === "application/markdown";
}

export function libraryStorageKey(scope: AgentScope, userId: string, fileId: string): string {
  return scope === "shared" ? `shared/${fileId}` : `personal/${userId}/${fileId}`;
}

export function libraryFilePath(root: string, storageKey: string): string {
  const resolvedRoot = resolve(root);
  const path = resolve(join(resolvedRoot, storageKey));
  if (path !== resolvedRoot && !path.startsWith(`${resolvedRoot}/`)) {
    throw new Error("Invalid library path.");
  }
  return path;
}

export function quotaExceeded(usedBytes: number, incomingBytes: number, cap = MAX_LIBRARY_BYTES): boolean {
  return incomingBytes > MAX_FILE_BYTES || usedBytes + incomingBytes > cap;
}

export async function writeLibraryBytes(store: LibraryStore, storageKey: string, bytes: Uint8Array): Promise<void> {
  await store.write(storageKey, bytes);
}

export async function readLibraryBytes(store: LibraryStore, storageKey: string): Promise<Uint8Array> {
  return store.read(storageKey);
}

export async function deleteLibraryBytes(store: LibraryStore, storageKey: string): Promise<void> {
  await store.remove(storageKey);
}

export function textToBytes(content: string): Uint8Array {
  return new TextEncoder().encode(content);
}

export function bytesToText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}
