import { describe, expect, it } from "vitest";
import {
  appendLog,
  isStaleJob,
  type JobHooks,
  type JobTask,
  runJobLoop,
  TASK_DONE_MARKER,
} from "../src/server/local-workspace-jobs";

function task(partial: Partial<JobTask> = {}): JobTask {
  return {
    id: "task-1",
    title: "Recap",
    prompt: "Write a recap",
    status: "queued",
    step: 0,
    stepCap: 3,
    log: "",
    result: null,
    conversationId: "convo-1",
    agentId: "a1",
    createdAt: 0,
    updatedAt: 0,
    ...partial,
  };
}

function hooks(options: {
  replies: string[];
  cancelAt?: number;
  failAt?: number;
}): JobHooks & { posted: string[]; saved: JobTask[] } {
  const posted: string[] = [];
  const saved: JobTask[] = [];
  const state = { current: task(), now: 1000, posted, saved };
  const api: JobHooks & { posted: string[]; saved: JobTask[] } = {
    posted,
    saved,
    now: () => state.now,
    async load() {
      return state.current;
    },
    async save(next) {
      state.current = next;
      state.saved.push(next);
    },
    async postResult(_task, content) {
      state.posted.push(content);
    },
    async completeStep(current) {
      state.now += 10;
      if (options.cancelAt === current.step) {
        state.current = { ...state.current, status: "cancelled", updatedAt: state.now };
        return "ignored";
      }
      if (options.failAt === current.step) throw new Error("step exploded");
      return options.replies[current.step - 1] ?? `step ${current.step}`;
    },
  };
  return api;
}

describe("job runner", () => {
  it("runs steps until TASK_DONE and posts the result", async () => {
    const api = hooks({ replies: ["outline", `final recap\n${TASK_DONE_MARKER}`] });
    const done = await runJobLoop("task-1", api);
    expect(done.status).toBe("completed");
    expect(done.step).toBe(2);
    expect(done.result).toContain("final recap");
    expect(done.result).not.toContain(TASK_DONE_MARKER);
    expect(api.posted).toEqual(["final recap"]);
    expect(done.log).toContain("Step 1: outline");
  });

  it("stops at the step cap and still posts a result", async () => {
    const api = hooks({ replies: ["one", "two", "three"] });
    const done = await runJobLoop("task-1", api);
    expect(done.status).toBe("completed");
    expect(done.step).toBe(3);
    expect(done.result).toBe("three");
    expect(api.posted).toHaveLength(1);
  });

  it("honours cancel during a step and does not post a result", async () => {
    const api = hooks({ replies: ["one", "two"], cancelAt: 2 });
    const done = await runJobLoop("task-1", api);
    expect(done.status).toBe("cancelled");
    expect(api.posted).toHaveLength(0);
  });

  it("records a failed step and posts the error", async () => {
    const api = hooks({ replies: ["one"], failAt: 2 });
    const done = await runJobLoop("task-1", api);
    expect(done.status).toBe("failed");
    expect(done.result).toBe("step exploded");
    expect(api.posted).toEqual(["step exploded"]);
  });

  it("treats queued and stale running jobs as resumable", () => {
    expect(isStaleJob({ status: "queued", updatedAt: 1 }, 10)).toBe(true);
    expect(isStaleJob({ status: "running", updatedAt: 1 }, 10_000)).toBe(false);
    expect(isStaleJob({ status: "running", updatedAt: 1 }, 200_000)).toBe(true);
    expect(appendLog("", "hello")).toBe("hello");
    expect(appendLog("hello", "there")).toBe("hello\nthere");
  });
});
