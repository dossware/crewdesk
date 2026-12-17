import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { type Channel, createChannel, listChannels, problemMessage } from "@/lib/api";
import { t } from "@/lib/text";

export function ChannelsScreen(props: { onOpen: (channelId: string) => void }) {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void listChannels().then(
      (rows) => {
        if (active) setChannels(rows);
      },
      (reason: unknown) => {
        if (active) setError(problemMessage(reason));
      },
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="grid gap-6">
      <header className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("crewdeskWeb.channel.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("crewdeskWeb.channel.lead")}</p>
        </div>
        <Button type="button" onClick={() => setOpen(true)}>
          <Plus className="size-4" aria-hidden="true" />
          {t("crewdeskWeb.channel.new")}
        </Button>
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {channels === null ? (
        <p role="status">{t("crewdeskWeb.loading")}</p>
      ) : channels.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("crewdeskWeb.channel.emptyTitle")}</CardTitle>
            <CardDescription>{t("crewdeskWeb.channel.emptyBody")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" onClick={() => setOpen(true)}>
              {t("crewdeskWeb.channel.new")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-3">
          {channels.map((channel) => (
            <li key={channel.id}>
              <Button
                type="button"
                variant="outline"
                className="h-auto w-full justify-between px-4 py-4 text-left"
                onClick={() => props.onOpen(channel.id)}
              >
                <span className="grid gap-1">
                  <span className="text-base font-semibold">{channel.title || channel.name}</span>
                  <span className="text-sm font-normal text-muted-foreground">{channel.name}</span>
                </span>
                <span className="text-sm font-medium">{t("crewdeskWeb.channel.open")}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <NewChannelDialog
        open={open}
        onOpenChange={setOpen}
        onCreated={(channelId) => {
          setOpen(false);
          props.onOpen(channelId);
        }}
      />
    </section>
  );
}

function NewChannelDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (channelId: string) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setWorking(true);
    setError(null);
    try {
      const channel = await createChannel(trimmed);
      setName("");
      props.onCreated(channel.id);
    } catch (reason) {
      setError(problemMessage(reason));
    } finally {
      setWorking(false);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("crewdeskWeb.channel.new")}</DialogTitle>
          <DialogDescription>{t("crewdeskWeb.channel.lead")}</DialogDescription>
        </DialogHeader>
        <form
          className="mt-4 grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {error ? <Alert>{error}</Alert> : null}
          <div className="grid gap-2">
            <label className="text-sm font-medium" htmlFor="channel-name">
              {t("crewdeskWeb.channel.name")}
            </label>
            <Input
              id="channel-name"
              value={name}
              required
              autoFocus
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={working || name.trim() === ""}>
              {working ? t("crewdeskWeb.working") : t("crewdeskWeb.channel.create")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
