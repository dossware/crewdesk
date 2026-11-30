// Runs the Worker's cron triggers (wrangler.jsonc `triggers.crons`: every minute and every five
// minutes) against the local workerd, which serves them on /__scheduled with --test-scheduled.
const port = process.argv[2] || "3100";
const run = (cron) =>
  fetch(`http://127.0.0.1:${port}/__scheduled?cron=${encodeURIComponent(cron)}`).catch(() => undefined);
let minute = 0;
setInterval(() => {
  minute += 1;
  void run("*/1 * * * *");
  if (minute % 5 === 0) void run("*/5 * * * *");
}, 60_000);
