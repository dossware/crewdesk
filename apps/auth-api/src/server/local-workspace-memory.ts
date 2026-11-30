export interface MemoryItem {
  id: string;
  content: string;
  createdAt: number;
}

const STOP = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "to",
  "of",
  "in",
  "on",
  "for",
  "is",
  "it",
  "this",
  "that",
  "with",
  "at",
]);

export function memoryTokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 1 && !STOP.has(token));
}

export function selectRelevantMemories(memories: readonly MemoryItem[], query: string, limit = 8): MemoryItem[] {
  if (memories.length === 0) return [];
  const queryTokens = new Set(memoryTokens(query));
  const scored = memories.map((item, index) => {
    const tokens = memoryTokens(item.content);
    let score = 0;
    for (const token of tokens) {
      if (queryTokens.has(token)) score += 1;
    }
    return { item, score, index };
  });
  scored.sort((a, b) => b.score - a.score || b.item.createdAt - a.item.createdAt || a.index - b.index);
  const picked = scored.filter((row) => row.score > 0).slice(0, limit);
  if (picked.length > 0) return picked.map((row) => row.item);
  return [...memories].sort((a, b) => b.createdAt - a.createdAt).slice(0, Math.min(3, limit));
}

export function formatMemories(memories: readonly MemoryItem[]): string {
  if (memories.length === 0) return "";
  return `Memories you have saved:\n${memories.map((item) => `- ${item.content}`).join("\n")}`;
}
