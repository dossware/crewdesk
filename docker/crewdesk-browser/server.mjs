#!/usr/bin/env node
/**
 * crewdesk-browser: headless Chromium for workspace agents (the browser_* tools).
 * auth-api posts one action at a time; each chat session (user + agent) keeps its own page.
 * Every request the browser makes is checked against the same private-address rules as fetch_url,
 * so a page cannot reach the Docker network, the VM metadata server, or loopback.
 */
import crypto from "node:crypto";
import dns from "node:dns/promises";
import http from "node:http";
import net from "node:net";
import { chromium } from "playwright-core";

const PORT = Number(process.env.BROWSER_BRIDGE_PORT || 3102);
const SECRET = (process.env.BROWSER_BRIDGE_SECRET || "").trim();
const IDLE_MS = 10 * 60_000;
const MAX_SESSIONS = 6;
const NAV_TIMEOUT_MS = 30_000;
const ACTION_TIMEOUT_MS = 15_000;
const TEXT_MAX = 8_000;
const BODY_MAX = 64_000;
const PDF_BODY_MAX = 2_000_000;
const DNS_TTL_MS = 60_000;
const ACTIONS = new Set(["open", "read", "click", "type", "press", "screenshot"]);

class PolicyError extends Error {}

const dnsCache = new Map();
const sessions = new Map();
let browserPromise = null;

function parseIpv4(host) {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  if (!parts.every((part) => /^\d{1,3}$/u.test(part))) return null;
  const nums = parts.map(Number);
  return nums.every((n) => n >= 0 && n <= 255) ? nums : null;
}

function isPrivateIp(address) {
  const host = address.replace(/^\[|\]$/gu, "").toLowerCase();
  const v4 = parseIpv4(host);
  if (v4) {
    const [a, b] = v4;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (net.isIPv6(host)) {
    if (host === "::" || host === "::1") return true;
    if (host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd")) return true;
    if (host.startsWith("::ffff:")) return isPrivateIp(host.slice(7));
    return false;
  }
  return false;
}

function blockedHostname(hostname) {
  const host = hostname
    .replace(/^\[|\]$/gu, "")
    .toLowerCase()
    .replace(/\.$/u, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  // Single-label names are Docker service names or intranet hosts, never public sites.
  if (!host.includes(".") && !host.includes(":")) return true;
  if (net.isIP(host)) return isPrivateIp(host);
  return false;
}

async function resolvePublic(host) {
  const hit = dnsCache.get(host);
  if (hit && hit.until > Date.now()) return hit.addresses;
  const [v4, v6] = await Promise.allSettled([dns.resolve4(host), dns.resolve6(host)]);
  const addresses = [...(v4.status === "fulfilled" ? v4.value : []), ...(v6.status === "fulfilled" ? v6.value : [])];
  dnsCache.set(host, { addresses, until: Date.now() + DNS_TTL_MS });
  return addresses;
}

async function assertPublicUrl(raw) {
  let url;
  try {
    url = new URL(String(raw ?? "").trim());
  } catch {
    throw new PolicyError("Enter a valid http or https URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PolicyError("Only http and https pages can be opened.");
  }
  if (blockedHostname(url.hostname)) throw new PolicyError("That address is not allowed.");
  const host = url.hostname.replace(/^\[|\]$/gu, "");
  if (!net.isIP(host)) {
    const addresses = await resolvePublic(host);
    if (addresses.length === 0) throw new PolicyError("The site could not be reached.");
    if (addresses.some((address) => isPrivateIp(address))) throw new PolicyError("That address is not allowed.");
  }
  return url;
}

function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium
      .launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
      .then((browser) => {
        browser.on("disconnected", () => {
          browserPromise = null;
          sessions.clear();
        });
        return browser;
      })
      .catch((error) => {
        browserPromise = null;
        throw error;
      });
  }
  return browserPromise;
}

async function closeSession(key) {
  const session = sessions.get(key);
  if (!session) return;
  sessions.delete(key);
  await session.context.close().catch(() => {});
}

async function openSession(key) {
  const existing = sessions.get(key);
  if (existing) {
    existing.last = Date.now();
    return existing;
  }
  if (sessions.size >= MAX_SESSIONS) {
    const oldest = [...sessions.entries()].sort((a, b) => a[1].last - b[1].last)[0];
    if (oldest) await closeSession(oldest[0]);
  }
  const browser = await getBrowser();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: "th-TH",
    acceptDownloads: false,
    serviceWorkers: "block",
  });
  await context.route("**/*", async (route) => {
    const target = route.request().url();
    if (!/^https?:/iu.test(target)) return route.continue();
    try {
      await assertPublicUrl(target);
      return route.continue();
    } catch {
      return route.abort("blockedbyclient");
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(ACTION_TIMEOUT_MS);
  const session = { context, page, last: Date.now(), queue: Promise.resolve() };
  sessions.set(key, session);
  return session;
}

function runExclusive(session, task) {
  const run = session.queue.then(task);
  session.queue = run.catch(() => {});
  return run;
}

async function summarize(page, withText) {
  const url = page.url();
  const title = await page.title().catch(() => "");
  if (!withText) return { url, title };
  const raw = await page.evaluate(() => (document.body ? document.body.innerText : "")).catch(() => "");
  const clean = String(raw)
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
  const text = clean.length > TEXT_MAX ? `${clean.slice(0, TEXT_MAX)}\n…(truncated)` : clean;
  return { url, title, text };
}

function locateForClick(page, target) {
  if (target.startsWith("css=")) return page.locator(target.slice(4)).first();
  return page
    .getByRole("button", { name: target })
    .or(page.getByRole("link", { name: target }))
    .or(page.getByLabel(target))
    .or(page.getByText(target))
    .first();
}

function locateForType(page, target) {
  if (target.startsWith("css=")) return page.locator(target.slice(4)).first();
  return page
    .getByLabel(target)
    .or(page.getByPlaceholder(target))
    .or(page.getByRole("textbox", { name: target }))
    .first();
}

async function waitSettled(page, ms) {
  await page.waitForLoadState("domcontentloaded", { timeout: ms }).catch(() => {});
}

async function perform(session, body) {
  const { page } = session;
  const target = typeof body.target === "string" ? body.target.trim().slice(0, 300) : "";
  switch (body.action) {
    case "open": {
      const url = await assertPublicUrl(body.url);
      await page.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });
      await page.waitForLoadState("load", { timeout: 5_000 }).catch(() => {});
      return { ...(await summarize(page, true)), message: "Opened the page." };
    }
    case "read":
      return { ...(await summarize(page, true)) };
    case "click": {
      if (!target) throw new PolicyError("Say what to click.");
      await locateForClick(page, target).click({ timeout: ACTION_TIMEOUT_MS });
      await waitSettled(page, 10_000);
      return { ...(await summarize(page, true)), message: `Clicked ${target}.` };
    }
    case "type": {
      if (!target) throw new PolicyError("Say which field to type into.");
      const value = typeof body.text === "string" ? body.text.slice(0, 2000) : "";
      const field = locateForType(page, target);
      await field.fill(value, { timeout: ACTION_TIMEOUT_MS });
      if (body.submit === true) {
        await field.press("Enter");
        await waitSettled(page, 10_000);
      }
      return { ...(await summarize(page, true)), message: `Typed into ${target}.` };
    }
    case "press": {
      const key = typeof body.key === "string" ? body.key.trim().slice(0, 30) : "";
      if (!key) throw new PolicyError("Say which key to press.");
      await page.keyboard.press(key);
      await waitSettled(page, 10_000);
      return { ...(await summarize(page, true)), message: `Pressed ${key}.` };
    }
    case "screenshot": {
      const png = await page.screenshot({ type: "png", fullPage: false });
      return { ...(await summarize(page, false)), screenshot: png.toString("base64") };
    }
    default:
      throw new PolicyError("Unknown browser action.");
  }
}

function authorized(req) {
  if (!SECRET) return false;
  const given = String(req.headers["x-workspace-secret"] || "");
  if (given.length !== SECRET.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(SECRET));
}

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Request body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

/**
 * Render HTML to an A4 PDF. Scripts are off and every network request is refused, so the HTML
 * the agent wrote cannot fetch anything; fonts come from the image (Thai: Loma).
 */
async function renderPdf(html) {
  const browser = await getBrowser();
  const context = await browser.newContext({
    javaScriptEnabled: false,
    acceptDownloads: false,
    serviceWorkers: "block",
  });
  try {
    await context.route("**/*", (route) => route.abort("blockedbyclient"));
    const page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT_MS);
    await page.setContent(html, { waitUntil: "load", timeout: NAV_TIMEOUT_MS });
    return await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" },
    });
  } finally {
    await context.close().catch(() => {});
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    send(res, 200, { ok: true, enabled: Boolean(SECRET), sessions: sessions.size });
    return;
  }
  if (req.method === "POST" && req.url === "/v1/local/browser/pdf") {
    if (!authorized(req)) {
      send(res, 401, { error: "Unauthorized." });
      return;
    }
    let body;
    try {
      body = await readJson(req, PDF_BODY_MAX);
    } catch {
      send(res, 400, { error: "Invalid request." });
      return;
    }
    const html = typeof body?.html === "string" ? body.html : "";
    if (!html || html.length > PDF_BODY_MAX) {
      send(res, 400, { error: "Send the report HTML." });
      return;
    }
    try {
      const pdf = await renderPdf(html);
      send(res, 200, { mimeType: "application/pdf", pdf: pdf.toString("base64") });
    } catch (error) {
      const detail = String(error?.message || "unknown error")
        .split("\n")[0]
        .slice(0, 300);
      send(res, 502, { error: `The PDF could not be rendered: ${detail}` });
    }
    return;
  }
  if (req.method !== "POST" || req.url !== "/v1/local/browser/act") {
    send(res, 404, { error: "Not found." });
    return;
  }
  if (!authorized(req)) {
    send(res, 401, { error: "Unauthorized." });
    return;
  }
  let body;
  try {
    body = await readJson(req, BODY_MAX);
  } catch {
    send(res, 400, { error: "Invalid request." });
    return;
  }
  const key = typeof body?.sessionKey === "string" && body.sessionKey.length <= 200 ? body.sessionKey : "";
  if (!key) {
    send(res, 400, { error: "Missing session." });
    return;
  }
  if (!ACTIONS.has(body.action)) {
    send(res, 400, { error: "Unknown browser action." });
    return;
  }
  try {
    const session = await openSession(key);
    const result = await runExclusive(session, () => perform(session, body));
    session.last = Date.now();
    send(res, 200, result);
  } catch (error) {
    if (error instanceof PolicyError) {
      send(res, 400, { error: error.message });
      return;
    }
    const detail = String(error?.message || "unknown error")
      .split("\n")[0]
      .slice(0, 300);
    send(res, 502, { error: `The browser action failed: ${detail}` });
  }
});

setInterval(() => {
  const now = Date.now();
  for (const [key, session] of sessions) {
    if (now - session.last > IDLE_MS) closeSession(key);
  }
}, 60_000).unref();

async function shutdown() {
  for (const key of [...sessions.keys()]) await closeSession(key);
  const browser = browserPromise ? await browserPromise.catch(() => null) : null;
  await browser?.close().catch(() => {});
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

if (!SECRET) console.warn("[crewdesk-browser] BROWSER_BRIDGE_SECRET is not set; every request will be refused.");
server.listen(PORT, "0.0.0.0", () => {
  console.log(`[crewdesk-browser] listening on :${PORT}`);
});
