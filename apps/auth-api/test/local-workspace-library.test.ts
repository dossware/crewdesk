import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  deleteLibraryBytes,
  libraryStorageKey,
  MAX_FILE_BYTES,
  quotaExceeded,
  readLibraryBytes,
  sanitizeFileName,
  sanitizeFolder,
  textToBytes,
  writeLibraryBytes,
} from "../src/server/local-workspace-library";

describe("library store", () => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  it("rejects path traversal in names and folders", () => {
    expect(sanitizeFileName("../secret")).toBe("secret");
    expect(sanitizeFileName("ok.md")).toBe("ok.md");
    expect(sanitizeFileName("..")).toBeNull();
    expect(sanitizeFolder("../etc/passwd")).toBe("etc/passwd");
    expect(sanitizeFolder("briefs/../x")).toBe("briefs/x");
  });

  it("writes, reads and deletes bytes under the library root", async () => {
    const root = await mkdtemp(join(tmpdir(), "lw-lib-"));
    roots.push(root);
    const key = libraryStorageKey("personal", "user-1", "file-1");
    await writeLibraryBytes(root, key, textToBytes("hello"));
    expect(new TextDecoder().decode(await readLibraryBytes(root, key))).toBe("hello");
    await deleteLibraryBytes(root, key);
    await expect(readLibraryBytes(root, key)).rejects.toThrow();
  });

  it("enforces the size limit", () => {
    expect(quotaExceeded(0, 10)).toBe(false);
    expect(quotaExceeded(0, MAX_FILE_BYTES + 1)).toBe(true);
    expect(quotaExceeded(200 * 1024 * 1024, 1)).toBe(true);
  });
});
