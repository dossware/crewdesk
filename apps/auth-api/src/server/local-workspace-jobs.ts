export const DEFAULT_STEP_CAP = 8;
export const TASK_DONE_MARKER = "TASK_DONE";
export const STALE_TASK_MS = 120_000;

export const TASK_STATUSES = ["queued", "running", "completed", "failed", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface JobTask {
  id: string;
  title: string;
  prompt: string;
  status: TaskStatus;
  step: number;
  stepCap: number;
  log: string;
  result: string | null;
  conversationId: string | null;
  agentId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface JobHooks {
  now(): number;
  load(id: string): Promise<JobTask | null>;
  save(task: JobTask): Promise<void>;
  postResult(task: JobTask, content: string): Promise<void>;
  completeStep(task: JobTask): Promise<string>;
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && TASK_STATUSES.some((item) => item === value);
}

export function isTerminalStatus(status: TaskStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

export function isStaleJob(task: Pick<JobTask, "status" | "updatedAt">, now: number, staleMs = STALE_TASK_MS): boolean {
  if (task.status === "queued") return true;
  return task.status === "running" && now - task.updatedAt >= staleMs;
}

export function appendLog(log: string, line: string): string {
  const entry = line.trim();
  if (!entry) return log;
  return log ? `${log}\n${entry}` : entry;
}

export function stripDoneMarker(text: string): string {
  return text.replace(new RegExp(`\\s*${TASK_DONE_MARKER}\\s*`, "gu"), " ").trim();
}

export async function runJobLoop(taskId: string, hooks: JobHooks): Promise<JobTask> {
  for (;;) {
    const current = await hooks.load(taskId);
    if (!current) throw new Error("The task was not found.");
    if (isTerminalStatus(current.status)) return current;
    if (current.step >= current.stepCap) {
      return finish(current, "completed", current.result ?? current.log ?? "The task reached its step limit.", hooks);
    }
    const running: JobTask = {
      ...current,
      status: "running",
      step: current.step + 1,
      updatedAt: hooks.now(),
    };
    await hooks.save(running);
    try {
      const output = await hooks.completeStep(running);
      const latest = await hooks.load(taskId);
      if (latest && latest.status === "cancelled") return latest;
      const log = appendLog(running.log, `Step ${running.step}: ${output}`);
      const reachedCap = running.step >= running.stepCap;
      const done = output.includes(TASK_DONE_MARKER) || reachedCap;
      const result = stripDoneMarker(output) || (reachedCap ? "The task reached its step limit." : "");
      if (done) return finish({ ...running, log }, "completed", result, hooks);
      await hooks.save({ ...running, log, updatedAt: hooks.now() });
    } catch (error) {
      const latest = await hooks.load(taskId);
      if (latest && latest.status === "cancelled") return latest;
      const message = error instanceof Error && error.message ? error.message : "The task failed.";
      return finish({ ...running, log: appendLog(running.log, message) }, "failed", message, hooks);
    }
  }
}

async function finish(
  task: JobTask,
  status: "completed" | "failed",
  result: string,
  hooks: JobHooks,
): Promise<JobTask> {
  const latest = await hooks.load(task.id);
  if (latest && latest.status === "cancelled") return latest;
  const done: JobTask = { ...task, status, result, updatedAt: hooks.now() };
  await hooks.save(done);
  await hooks.postResult(done, result || task.title);
  return done;
}

export function taskStepPrompt(task: JobTask): string {
  return [
    `You are running a background task: ${task.title}.`,
    "Do the next step only. When the work is finished, include the line TASK_DONE and give the final result.",
    `Step ${task.step} of ${task.stepCap}.`,
    task.log ? `Log so far:\n${task.log}` : "No log yet.",
    `Task prompt:\n${task.prompt}`,
  ].join("\n\n");
}
