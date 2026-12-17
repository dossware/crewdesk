import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";

/** Compose service name for the headless Chromium container (internal network only). */
export const BROWSER_BRIDGE_URL = "http://crewdesk-browser:3102";

export type BrowserAction = "open" | "read" | "click" | "type" | "press" | "screenshot";

export interface BrowserActionRequest {
  sessionKey: string;
  action: BrowserAction;
  url?: string;
  target?: string;
  text?: string;
  submit?: boolean;
  key?: string;
}

export interface BrowserActionResult {
  url: string;
  title: string;
  text?: string;
  message?: string;
  screenshotBase64?: string;
}

export interface BrowserBridgeOptions {
  browserBridgeSecret?: string;
  browserBridgeUrl?: string;
  fetchImpl?: (input: string | URL, init?: RequestInit) => Promise<Response>;
}

/** Run one browser action on the crewdesk-browser container. Private addresses are refused there. */
export async function runBrowserAction(
  request: BrowserActionRequest,
  options: BrowserBridgeOptions,
): Promise<BrowserActionResult> {
  const secret = options.browserBridgeSecret?.trim();
  if (!secret) throw new Error("The browser is not configured on this server.");
  const fetchImpl = options.fetchImpl ?? fetch;
  const base = (options.browserBridgeUrl?.trim() || BROWSER_BRIDGE_URL).replace(/\/$/u, "");
  const response = await fetchImpl(`${base}/v1/local/browser/act`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-workspace-secret": secret,
    },
    body: JSON.stringify(request),
  });
  const raw = await response.text();
  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const message =
      isDynamicRecord(body) && isString(body.error) ? body.error : `The browser failed (${response.status}).`;
    throw new Error(message);
  }
  if (!isDynamicRecord(body) || !isString(body.url)) throw new Error("The browser returned an empty response.");
  return {
    url: body.url,
    title: isString(body.title) ? body.title : "",
    text: isString(body.text) ? body.text : undefined,
    message: isString(body.message) ? body.message : undefined,
    screenshotBase64: isString(body.screenshot) ? body.screenshot : undefined,
  };
}

/** Render a finished HTML document to PDF bytes on the browser container (scripts and network are off there). */
export async function renderPdfWithBrowser(html: string, options: BrowserBridgeOptions): Promise<Uint8Array> {
  const secret = options.browserBridgeSecret?.trim();
  if (!secret) throw new Error("The browser is not configured on this server.");
  const fetchImpl = options.fetchImpl ?? fetch;
  const base = (options.browserBridgeUrl?.trim() || BROWSER_BRIDGE_URL).replace(/\/$/u, "");
  const response = await fetchImpl(`${base}/v1/local/browser/pdf`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-workspace-secret": secret,
    },
    body: JSON.stringify({ html }),
  });
  const raw = await response.text();
  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const message =
      isDynamicRecord(body) && isString(body.error) ? body.error : `The PDF renderer failed (${response.status}).`;
    throw new Error(message);
  }
  if (!isDynamicRecord(body) || !isString(body.pdf)) throw new Error("The PDF renderer returned an empty response.");
  const binary = atob(body.pdf);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Short, model-friendly summary of what the browser saw. */
export function formatBrowserResult(result: BrowserActionResult): string {
  const head = [result.message, result.title ? `Page: ${result.title}` : null, `URL: ${result.url}`]
    .filter((line): line is string => Boolean(line))
    .join("\n");
  return result.text ? `${head}\n\n${result.text}` : head;
}
