import { type DynamicRecord, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { assertPublicHttpUrl, type HostResolver } from "./local-workspace-net";

export const SEARCH_PROVIDERS = ["brave", "tavily", "searxng"] as const;
export type SearchProvider = (typeof SEARCH_PROVIDERS)[number];

export function isSearchProvider(value: unknown): value is SearchProvider {
  return typeof value === "string" && SEARCH_PROVIDERS.some((item) => item === value);
}

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
}

export class SearchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearchError";
  }
}

function redact(message: string): string {
  return message.replace(
    /(authorization|api[_-]?key|token|secret|bearer|x-subscription-token)\s*[:=]\s*\S+/giu,
    "$1=[redacted]",
  );
}

function hit(title: unknown, url: unknown, snippet: unknown): SearchHit | null {
  if (!isString(url) || !url.trim()) return null;
  return {
    title: isString(title) && title.trim() ? title.trim() : url,
    url: url.trim(),
    snippet: isString(snippet) ? snippet.trim() : "",
  };
}

export function formatSearchHits(hits: readonly SearchHit[]): string {
  if (hits.length === 0) return "No search results.";
  return hits
    .map((item, index) => `${index + 1}. ${item.title}\n${item.url}${item.snippet ? `\n${item.snippet}` : ""}`)
    .join("\n\n");
}

export async function webSearch(options: {
  provider: SearchProvider;
  query: string;
  apiKey?: string;
  endpoint?: string;
  fetchImpl?: (input: string | URL, init?: RequestInit) => Promise<Response>;
  resolve?: HostResolver;
}): Promise<SearchHit[]> {
  const query = options.query.trim();
  if (!query) throw new SearchError("Enter a search query.");
  if (options.provider === "searxng") {
    if (!options.endpoint) throw new SearchError("Add a SearXNG URL in Settings.");
    const endpoint = await assertPublicHttpUrl(options.endpoint, options.resolve);
    const url = new URL("search", endpoint);
    url.searchParams.set("q", query);
    url.searchParams.set("format", "json");
    const headers = new Headers({ accept: "application/json" });
    if (options.apiKey) headers.set("Authorization", `Bearer ${options.apiKey}`);
    return readHits(await request(url.toString(), { method: "GET", headers }, options.fetchImpl), "searxng");
  }
  if (!options.apiKey) throw new SearchError("Add a search API key in Settings.");
  if (options.provider === "brave") {
    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    url.searchParams.set("q", query);
    return readHits(
      await request(
        url.toString(),
        { method: "GET", headers: { accept: "application/json", "x-subscription-token": options.apiKey } },
        options.fetchImpl,
      ),
      "brave",
    );
  }
  return readHits(
    await request(
      "https://api.tavily.com/search",
      {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ api_key: options.apiKey, query, search_depth: "basic", max_results: 5 }),
      },
      options.fetchImpl,
    ),
    "tavily",
  );
}

async function request(
  url: string,
  init: RequestInit,
  fetchImpl?: (input: string | URL, init?: RequestInit) => Promise<Response>,
): Promise<DynamicRecord> {
  const fetchFn = fetchImpl ?? fetch;
  const response = await fetchFn(url, init).catch((error: unknown) => {
    throw new SearchError(
      redact(error instanceof Error && error.message ? error.message : "The search request failed."),
    );
  });
  const text = await response.text();
  if (!response.ok) throw new SearchError("The search provider rejected the request.");
  return parseSearchBody(text);
}

function parseSearchBody(text: string): DynamicRecord {
  try {
    const value = JSON.parse(text);
    if (isDynamicRecord(value)) return value;
  } catch {
    // Invalid JSON is reported as the same error as a non-object body.
  }
  throw new SearchError("The search provider returned an invalid response.");
}

function readHits(value: DynamicRecord, provider: SearchProvider): SearchHit[] {
  const hits: SearchHit[] = [];
  if (provider === "brave") {
    const web = isDynamicRecord(value) && isDynamicRecord(value.web) ? value.web : null;
    const results = web && Array.isArray(web.results) ? web.results : [];
    for (const item of results) {
      if (!isDynamicRecord(item)) continue;
      const parsed = hit(item.title, item.url, item.description);
      if (parsed) hits.push(parsed);
    }
  } else if (provider === "tavily") {
    const results = isDynamicRecord(value) && Array.isArray(value.results) ? value.results : [];
    for (const item of results) {
      if (!isDynamicRecord(item)) continue;
      const parsed = hit(item.title, item.url, item.content);
      if (parsed) hits.push(parsed);
    }
  } else {
    const results = isDynamicRecord(value) && Array.isArray(value.results) ? value.results : [];
    for (const item of results) {
      if (!isDynamicRecord(item)) continue;
      const parsed = hit(item.title, item.url, item.content);
      if (parsed) hits.push(parsed);
    }
  }
  return hits.slice(0, 5);
}
