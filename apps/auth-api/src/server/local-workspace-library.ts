import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { AgentScope } from "./local-workspace-access";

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

export async function writeLibraryBytes(root: string, storageKey: string, bytes: Uint8Array): Promise<void> {
  const path = libraryFilePath(root, storageKey);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
}

export async function readLibraryBytes(root: string, storageKey: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(libraryFilePath(root, storageKey)));
}

export async function deleteLibraryBytes(root: string, storageKey: string): Promise<void> {
  try {
    await unlink(libraryFilePath(root, storageKey));
  } catch (error) {
    if (isMissingFile(error)) return;
    throw error;
  }
}

function isMissingFile(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}

export function textToBytes(content: string): Uint8Array {
  return new TextEncoder().encode(content);
}

export function bytesToText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}
