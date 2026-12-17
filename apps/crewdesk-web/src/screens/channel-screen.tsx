import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  type Channel,
  type ChannelMessage,
  type ChannelTask,
  createChannelTask,
  getChannel,
  listChannelMessages,
  listChannelTasks,
  postChannelMessage,
  problemMessage,
  saveAuthorName,
  savedAuthorName,
} from "@/lib/api";
import { t } from "@/lib/text";

function workState(state: string): string {
  if (state === "running") return t("crewdeskWeb.status.running");
  if (state === "paused") return t("crewdeskWeb.status.paused");
  if (state === "completed") return t("crewdeskWeb.status.closed");
  if (state === "failed") return t("crewdeskWeb.message.failed");
  if (state === "cancelled") return t("crewdeskWeb.message.cancelled");
  return t("crewdeskWeb.status.waiting");
}

export function ChannelScreen(props: { channelId: string; onBack: () => void }) {
  const [channel, setChannel] = useState<Channel | null>(null);
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [tasks, setTasks] = useState<ChannelTask[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [instruction, setInstruction] = useState("");
  const [authorName, setAuthorName] = useState(savedAuthorName);
  const [working, setWorking] = useState<"message" | "work" | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [nextChannel, nextMessages, nextTasks] = await Promise.all([
          getChannel(props.channelId),
          listChannelMessages(props.channelId),
          listChannelTasks(props.channelId),
        ]);
        if (!active) return;
        setChannel(nextChannel);
        setMessages(nextMessages);
        setTasks(nextTasks);
      } catch (reason) {
        if (active) setError(problemMessage(reason));
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [props.channelId]);

  const send = async () => {
    const body = text.trim();
    const name = authorName.trim();
    if (!body || !name) return;
    setWorking("message");
    setError(null);
    saveAuthorName(name);
    try {
      const created = await postChannelMessage(props.channelId, name, body);
      setText("");
      setMessages((current) => [...current, created]);
    } catch (reason) {
      setError(problemMessage(reason));
    } finally {
      setWorking(null);
    }
  };

  const ask = async () => {
    const body = instruction.trim();
    if (!body) return;
    setWorking("work");
    setError(null);
    try {
      const created = await createChannelTask(props.channelId, body);
      setInstruction("");
      setTasks((current) => [...current, created]);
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
          {t("crewdeskWeb.channel.back")}
        </Button>
      </div>
      {channel === null ? (
        <p role="status">{t("crewdeskWeb.loading")}</p>
      ) : (
        <>
          <header className="grid gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">{channel.title || channel.name}</h1>
            <p className="text-sm text-muted-foreground">{t("crewdeskWeb.channel.lead")}</p>
          </header>
          {error ? <Alert>{error}</Alert> : null}
          <Card>
            <CardHeader>
              <CardTitle>{t("crewdeskWeb.channel.send")}</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <div className="grid gap-2">
                  <label className="text-sm font-medium" htmlFor="author-name">
                    {t("crewdeskWeb.channel.you")}
                  </label>
                  <Input
                    id="author-name"
                    value={authorName}
                    required
                    onChange={(event) => setAuthorName(event.currentTarget.value)}
                  />
                </div>
                <div className="grid gap-2">
                  <label className="text-sm font-medium" htmlFor="channel-message">
                    {t("crewdeskWeb.channel.placeholder")}
                  </label>
                  <Textarea
                    id="channel-message"
                    value={text}
                    autoFocus
                    onChange={(event) => setText(event.currentTarget.value)}
                  />
                </div>
                <div>
                  <Button type="submit" disabled={working !== null || text.trim() === "" || authorName.trim() === ""}>
                    {working === "message" ? t("crewdeskWeb.working") : t("crewdeskWeb.channel.send")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
          {messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("crewdeskWeb.channel.noMessages")}</p>
          ) : (
            <ul className="grid gap-2">
              {messages.map((item) => (
                <li key={item.id} className="rounded-lg border px-4 py-3">
                  <p className="text-sm font-medium">{item.author.name}</p>
                  <p className="mt-1">{item.text}</p>
                </li>
              ))}
            </ul>
          )}
          <Card>
            <CardHeader>
              <CardTitle>{t("crewdeskWeb.channel.ask")}</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void ask();
                }}
              >
                <label className="text-sm font-medium" htmlFor="channel-instruction">
                  {t("crewdeskWeb.channel.instruction")}
                </label>
                <Input
                  id="channel-instruction"
                  value={instruction}
                  onChange={(event) => setInstruction(event.currentTarget.value)}
                />
                <div>
                  <Button type="submit" variant="secondary" disabled={working !== null || instruction.trim() === ""}>
                    {working === "work" ? t("crewdeskWeb.working") : t("crewdeskWeb.channel.ask")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
          <div className="grid gap-3">
            <h2 className="text-lg font-semibold">{t("crewdeskWeb.channel.work")}</h2>
            {tasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("crewdeskWeb.channel.noWork")}</p>
            ) : (
              <ul className="grid gap-2">
                {tasks.map((task) => (
                  <li key={task.id} className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
                    <span>{task.instruction}</span>
                    <Badge>{workState(task.state)}</Badge>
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
