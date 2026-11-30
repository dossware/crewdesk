import { describe, expect, it } from "vitest";
import { isScheduleDue, nextDailyRun, zonedLocalToUtc } from "../src/server/local-workspace-schedule";

describe("daily schedules", () => {
  it("computes the next 08:00 Asia/Bangkok run after a late afternoon instant", () => {
    // 2026-11-30 15:00 in Asia/Bangkok is 08:00 UTC.
    const now = zonedLocalToUtc(2026, 11, 30, 15, 0, "Asia/Bangkok");
    const next = nextDailyRun(now, 8, 0, "Asia/Bangkok");
    expect(next).toBe(zonedLocalToUtc(2026, 12, 1, 8, 0, "Asia/Bangkok"));
    expect(isScheduleDue(now, now, false)).toBe(true);
    expect(isScheduleDue(next, now, false)).toBe(false);
    expect(isScheduleDue(now, now, true)).toBe(false);
  });

  it("keeps today's run when it is still ahead", () => {
    const now = zonedLocalToUtc(2026, 11, 30, 7, 30, "Asia/Bangkok");
    expect(nextDailyRun(now, 8, 0, "Asia/Bangkok")).toBe(zonedLocalToUtc(2026, 11, 30, 8, 0, "Asia/Bangkok"));
  });
});
