/** Longest report body we will typeset; keeps the PDF bridge request small. */
export const REPORT_BODY_MAX = 200_000;

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/gu, (ch) => HTML_ESCAPES[ch] ?? ch);
}

/** Escapes one line of text and applies **bold** emphasis. */
function inlineHtml(text: string): string {
  return escapeHtml(text).replace(/\*\*([^*]+)\*\*/gu, "<strong>$1</strong>");
}

/**
 * Turns plain or lightly-marked-up text (blank-line paragraphs, `#` headings, `-` / `*` bullets)
 * into a standalone HTML document. The text is escaped, so model output cannot inject markup.
 */
export function buildReportHtml(title: string, body: string, now: Date = new Date()): string {
  const heading = title.trim() || "Report";
  const lines = body.slice(0, REPORT_BODY_MAX).replace(/\r\n?/gu, "\n").split("\n");
  const blocks: string[] = [];
  let items: string[] = [];
  const flushList = () => {
    if (items.length === 0) return;
    blocks.push(`<ul>${items.join("")}</ul>`);
    items = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    const bullet = /^[-*•]\s+(.*)$/u.exec(line);
    if (bullet) {
      items.push(`<li>${inlineHtml(bullet[1] ?? "")}</li>`);
      continue;
    }
    flushList();
    if (!line) continue;
    const marks = /^(#{1,3})\s+(.*)$/u.exec(line);
    if (marks) {
      // Body headings sit under the document title, so `#` becomes h2.
      const level = Math.min((marks[1]?.length ?? 1) + 1, 4);
      blocks.push(`<h${level}>${inlineHtml(marks[2] ?? "")}</h${level}>`);
      continue;
    }
    blocks.push(`<p>${inlineHtml(line)}</p>`);
  }
  flushList();
  const stamp = now.toISOString().slice(0, 10);
  return [
    "<!doctype html>",
    '<html lang="th"><head><meta charset="utf-8">',
    `<title>${escapeHtml(heading)}</title>`,
    "<style>",
    'body{font-family:Loma,"Noto Sans Thai","Noto Sans",sans-serif;font-size:14px;line-height:1.7;color:#1f2328;margin:0}',
    "h1{font-size:24px;margin:0 0 4px;padding-bottom:8px;border-bottom:1px solid #d0d7de}",
    "h2{font-size:19px;margin:22px 0 8px}h3{font-size:16px;margin:18px 0 6px}h4{font-size:15px;margin:14px 0 4px}",
    "p{margin:8px 0}ul{margin:8px 0;padding-left:22px}li{margin:3px 0}",
    ".meta{color:#656d76;font-size:12px;margin-bottom:18px}",
    "</style></head><body>",
    `<h1>${escapeHtml(heading)}</h1>`,
    `<div class="meta">Generated ${stamp}</div>`,
    ...blocks,
    "</body></html>",
  ].join("");
}
