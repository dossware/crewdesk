import { isString } from "@openbot/contracts/runtime-values";

export const FETCH_TIMEOUT_MS = 15_000;
export const FETCH_MAX_BYTES = 1_000_000;
export const FETCH_MAX_REDIRECTS = 3;

export class SsrfError extends Error {
  constructor(message = "That URL is not allowed.") {
    super(message);
    this.name = "SsrfError";
  }
}

export type HostResolver = (hostname: string) => Promise<string[]>;

function decodeHost(hostname: string): string {
  try {
    return decodeURIComponent(hostname).trim().toLowerCase();
  } catch {
    return hostname.trim().toLowerCase();
  }
}

function stripBrackets(hostname: string): string {
  return hostname.replace(/^\[/u, "").replace(/\]$/u, "");
}

export function parseIpv4(hostname: string): [number, number, number, number] | null {
  const host = stripBrackets(hostname).toLowerCase();
  if (/^\d+$/u.test(host)) {
    const value = Number(host);
    if (!Number.isInteger(value) || value < 0 || value > 0xff_ff_ff_ff) return null;
    return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  }
  const parts = host.split(".");
  if (parts.length < 2 || parts.length > 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/u.test(part)) return null;
    const value = Number(part);
    if (!Number.isInteger(value) || value < 0 || value > 255) return null;
    nums.push(value);
  }
  while (nums.length < 4) nums.splice(nums.length - 1, 0, 0);
  const first = nums[0];
  const second = nums[1];
  const third = nums[2];
  const fourth = nums[3];
  if (first === undefined || second === undefined || third === undefined || fourth === undefined) return null;
  return [first, second, third, fourth];
}

export function isPrivateIpv4(address: [number, number, number, number]): boolean {
  const [a, b] = address;
  if (a === undefined || b === undefined) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return false;
}

export function isPrivateIpv6(hostname: string): boolean {
  const host = stripBrackets(hostname).toLowerCase();
  if (host === "::" || host === "::1" || host === "0:0:0:0:0:0:0:0" || host === "0:0:0:0:0:0:0:1") return true;
  if (host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd")) return true;
  const mapped = host.startsWith("::ffff:") ? host.slice(7) : "";
  if (mapped) {
    const ipv4 = parseIpv4(mapped);
    return ipv4 ? isPrivateIpv4(ipv4) : false;
  }
  return false;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = decodeHost(stripBrackets(hostname));
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  if (host === "metadata.google.internal" || host.endsWith(".metadata.google.internal")) return true;
  const ipv4 = parseIpv4(host);
  if (ipv4) return isPrivateIpv4(ipv4);
  if (host.includes(":")) return isPrivateIpv6(host);
  return false;
}

export function isPrivateIp(address: string): boolean {
  const host = stripBrackets(address).toLowerCase();
  const ipv4 = parseIpv4(host);
  if (ipv4) return isPrivateIpv4(ipv4);
  if (host.includes(":")) return isPrivateIpv6(host);
  return false;
}

async function defaultResolve(hostname: string): Promise<string[]> {
  try {
    const dns = await import("node:dns/promises");
    const [v4, v6] = await Promise.allSettled([dns.resolve4(hostname), dns.resolve6(hostname)]);
    const addresses: string[] = [];
    if (v4.status === "fulfilled") addresses.push(...v4.value);
    if (v6.status === "fulfilled") addresses.push(...v6.value);
    return addresses;
  } catch {
    return [];
  }
}

export async function assertPublicHttpUrl(value: unknown, resolve: HostResolver = defaultResolve): Promise<URL> {
  if (!isString(value)) throw new SsrfError("Enter a valid http or https URL.");
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new SsrfError("Enter a valid http or https URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SsrfError("Only http and https URLs can be fetched.");
  }
  const hostname = stripBrackets(url.hostname);
  if (isBlockedHostname(hostname)) throw new SsrfError("That URL points at a private address.");
  const ipv4 = parseIpv4(hostname);
  const isLiteral = Boolean(ipv4) || hostname.includes(":");
  if (!isLiteral) {
    const addresses = await resolve(hostname);
    if (addresses.length === 0) throw new SsrfError("The host could not be resolved.");
    if (addresses.some((address) => isPrivateIp(address) || isBlockedHostname(address))) {
      throw new SsrfError("That URL points at a private address.");
    }
  }
  return url;
}

function textFromHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/giu, " ")
    .replace(/<style[\s\S]*?<\/style>/giu, " ")
    .replace(/<[^>]+>/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

export async function fetchPublicUrl(options: {
  url: string;
  fetchImpl?: (input: string | URL, init?: RequestInit) => Promise<Response>;
  resolve?: HostResolver;
  timeoutMs?: number;
}): Promise<{ url: string; contentType: string; text: string }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const resolve = options.resolve ?? defaultResolve;
  let current = (await assertPublicHttpUrl(options.url, resolve)).toString();
  for (let hop = 0; hop <= FETCH_MAX_REDIRECTS; hop += 1) {
    await assertPublicHttpUrl(current, resolve);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? FETCH_TIMEOUT_MS);
    try {
      const response = await fetchImpl(current, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { accept: "text/html,text/plain,application/json,application/xhtml+xml;q=0.9,*/*;q=0.1" },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) throw new SsrfError("The server returned a redirect without a location.");
        current = new URL(location, current).toString();
        continue;
      }
      if (!response.ok) throw new Error("The page could not be fetched.");
      const buffer = new Uint8Array(await response.arrayBuffer());
      const clipped = buffer.byteLength > FETCH_MAX_BYTES ? buffer.slice(0, FETCH_MAX_BYTES) : buffer;
      const contentType = response.headers.get("content-type") ?? "text/plain";
      let text = new TextDecoder().decode(clipped);
      if (contentType.includes("html")) text = textFromHtml(text);
      if (text.length > FETCH_MAX_BYTES) text = text.slice(0, FETCH_MAX_BYTES);
      return { url: current, contentType, text: text.trim() };
    } catch (error) {
      if (error instanceof SsrfError) throw error;
      if (error instanceof Error && error.name === "AbortError") throw new Error("The request timed out.");
      if (error instanceof Error && error.message) throw error;
      throw new Error("The page could not be fetched.");
    } finally {
      clearTimeout(timer);
    }
  }
  throw new SsrfError("Too many redirects.");
}
