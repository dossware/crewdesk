import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  type Agent,
  type AgentMessage,
  type AgentTask,
  closeTask,
  createTask,
  getAgent,
  listMessages,
  listTasks,
  problemMessage,
  type QueueState,
  queueState,
  sendMessage,
  setQueuePaused,
} from "@/lib/api";
import { providerName, t } from "@/lib/text";

function messageStatus(status: string): string {
  if (status === "queued") return t("crewdeskWeb.message.queued");
  if (status === "delivered") return t("crewdeskWeb.message.delivered");
  if (status === "completed") return t("crewdeskWeb.message.completed");
  if (status === "failed") return t("crewdeskWeb.message.failed");
  if (status === "cancelled") return t("crewdeskWeb.message.cancelled");
  return t("crewdeskWeb.message.queued");
}

export function TeammateScreen(props: { agentId: string; onBack: () => void }) {
  const [agent, setAgent] = useState<Agent | null>(null);
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [queue, setQueue] = useState<QueueState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState("");
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState<"task" | "message" | "queue" | "close" | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [nextAgent, nextTasks, nextMessages, nextQueue] = await Promise.all([
          getAgent(props.agentId),
          listTasks(props.agentId),
          listMessages(props.agentId),
          queueState(props.agentId),
        ]);
        if (!active) return;
        setAgent(nextAgent);
        setTasks(nextTasks);
        setMessages(nextMessages);
        setQueue(nextQueue);
      } catch (reason) {
        if (active) setError(problemMessage(reason));
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [props.agentId]);

  const giveTask = async () => {
    const title = taskTitle.trim();
    if (!title) return;
    setWorking("task");
    setError(null);
    try {
      const task = await createTask(props.agentId, title);
      setTaskTitle("");
      setTasks((current) => [...current, task]);
    } catch (reason) {
      setError(problemMessage(reason));
    } finally {
      setWorking(null);
    }
  };

  const send = async () => {
    const text = message.trim();
    if (!text) return;
    setWorking("message");
    setError(null);
    try {
      const created = await sendMessage(props.agentId, text);
      setMessage("");
      setMessages((current) => [...current, ...created]);
      setQueue(await queueState(props.agentId));
    } catch (reason) {
      setError(problemMessage(reason));
    } finally {
      setWorking(null);
    }
  };

  return (
    <section className="grid gap-6">
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={props.onBack}>
          {t("crewdeskWeb.teammate.back")}
        </Button>
      </div>
      {agent === null ? (
        <p role="status">{t("crewdeskWeb.loading")}</p>
      ) : (
        <>
          <header className="grid gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">{agent.name}</h1>
            <p className="text-sm text-muted-foreground">
              {agent.title ? `${agent.title} · ` : ""}
              {providerName(agent.provider)} · {agent.model}
            </p>
          </header>
          {error ? <Alert>{error}</Alert> : null}
          <Card>
            <CardHeader>
              <CardTitle>{t("crewdeskWeb.teammate.giveTask")}</CardTitle>
              <CardDescription>{t("crewdeskWeb.teammate.taskLead")}</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="flex items-end gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void giveTask();
                }}
              >
                <div className="grid flex-1 gap-2">
                  <label className="text-sm font-medium" htmlFor="task-title">
                    {t("crewdeskWeb.teammate.taskLabel")}
                  </label>
                  <Input
                    id="task-title"
                    value={taskTitle}
                    autoFocus
                    required
                    onChange={(event) => setTaskTitle(event.currentTarget.value)}
                  />
                </div>
                <Button type="submit" disabled={working !== null || taskTitle.trim() === ""}>
                  {working === "task" ? t("crewdeskWeb.working") : t("crewdeskWeb.teammate.giveTask")}
                </Button>
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("crewdeskWeb.teammate.message")}</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <label className="text-sm font-medium" htmlFor="teammate-message">
                  {t("crewdeskWeb.teammate.message")}
                </label>
                <Textarea
                  id="teammate-message"
                  value={message}
                  onChange={(event) => setMessage(event.currentTarget.value)}
                />
                <div>
                  <Button type="submit" variant="secondary" disabled={working !== null || message.trim() === ""}>
                    {working === "message" ? t("crewdeskWeb.working") : t("crewdeskWeb.teammate.send")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
          <div className="flex items-center justify-between gap-4 rounded-xl border px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium">{t("crewdeskWeb.teammate.queue")}</span>
              <Badge variant={queue?.paused ? "outline" : "secondary"}>
                {queue?.paused ? t("crewdeskWeb.status.paused") : t("crewdeskWeb.status.running")}
              </Badge>
              <span className="text-sm text-muted-foreground">
                {t("crewdeskWeb.queue.waiting", { count: queue?.queued ?? 0 })}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={queue === null || working !== null}
              onClick={() => {
                if (!queue) return;
                setWorking("queue");
                void setQueuePaused(props.agentId, !queue.paused)
                  .then((next) => setQueue(next))
                  .catch((reason: unknown) => setError(problemMessage(reason)))
                  .finally(() => setWorking(null));
              }}
            >
              {queue?.paused ? t("crewdeskWeb.teammate.resume") : t("crewdeskWeb.teammate.pause")}
            </Button>
          </div>
          <div className="grid gap-3">
            <h2 className="text-lg font-semibold">{t("crewdeskWeb.teammate.tasks")}</h2>
            {tasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("crewdeskWeb.teammate.noTasks")}</p>
            ) : (
              <ul className="grid gap-2">
                {tasks.map((task) => (
                  <li key={task.id} className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
                    <span className="font-medium">{task.title}</span>
                    <span className="flex items-center gap-2">
                      <Badge>{task.closed ? t("crewdeskWeb.status.closed") : t("crewdeskWeb.status.open")}</Badge>
                      {task.closed ? null : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={working !== null}
                          onClick={() => {
                            setWorking("close");
                            void closeTask(task.id)
                              .then((closed) => {
                                setTasks((current) => current.map((item) => (item.id === closed.id ? closed : item)));
                              })
                              .catch((reason: unknown) => setError(problemMessage(reason)))
                              .finally(() => setWorking(null));
                          }}
                        >
                          {t("crewdeskWeb.teammate.closeTask")}
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Separator />
          <div className="grid gap-3">
            <h2 className="text-lg font-semibold">{t("crewdeskWeb.teammate.messages")}</h2>
            {messages.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("crewdeskWeb.teammate.noMessages")}</p>
            ) : (
              <ul className="grid gap-2">
                {messages.map((item) => (
                  <li key={item.id} className="rounded-lg border px-4 py-3">
                    <p>{item.text}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{messageStatus(item.status)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
