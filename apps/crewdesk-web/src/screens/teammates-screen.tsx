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
import { NativeSelect } from "@/components/ui/native-select";
import { type Agent, createAgent, listAgents, problemMessage } from "@/lib/api";
import { providerName, t } from "@/lib/text";

const PROVIDERS = [
  { id: "codex", model: "gpt-5.5" },
  { id: "claude", model: "claude-opus-5" },
  { id: "grok", model: "grok-5" },
  { id: "gemini", model: "gemini-2.5-pro" },
  { id: "cursor", model: "composer-2.5" },
] as const;

export function TeammatesScreen(props: { onOpen: (agentId: string) => void }) {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void listAgents().then(
      (rows) => {
        if (active) setAgents(rows);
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
          <h1 className="text-2xl font-semibold tracking-tight">{t("crewdeskWeb.home.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("crewdeskWeb.home.lead")}</p>
        </div>
        <Button type="button" onClick={() => setOpen(true)}>
          <Plus className="size-4" aria-hidden="true" />
          {t("crewdeskWeb.home.add")}
        </Button>
      </header>
      {error ? <Alert>{error}</Alert> : null}
      {agents === null ? (
        <p role="status">{t("crewdeskWeb.loading")}</p>
      ) : agents.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("crewdeskWeb.home.emptyTitle")}</CardTitle>
            <CardDescription>{t("crewdeskWeb.home.emptyBody")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" onClick={() => setOpen(true)}>
              {t("crewdeskWeb.home.add")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-3">
          {agents.map((agent) => (
            <li key={agent.id}>
              <Button
                type="button"
                variant="outline"
                className="h-auto w-full justify-between px-4 py-4 text-left"
                onClick={() => props.onOpen(agent.id)}
              >
                <span className="grid gap-1">
                  <span className="text-base font-semibold">{agent.name}</span>
                  <span className="text-sm font-normal text-muted-foreground">
                    {agent.title ? `${agent.title} · ` : ""}
                    {providerName(agent.provider)} · {agent.model}
                  </span>
                </span>
                <span className="text-sm font-medium">{t("crewdeskWeb.teammate.open")}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <NewTeammateDialog
        open={open}
        onOpenChange={setOpen}
        onCreated={(agentId) => {
          setOpen(false);
          props.onOpen(agentId);
        }}
      />
    </section>
  );
}

function NewTeammateDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (agentId: string) => void;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [provider, setProvider] = useState<(typeof PROVIDERS)[number]["id"]>("codex");
  const [model, setModel] = useState<string>(PROVIDERS[0].model);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const save = async () => {
    const trimmed = name.trim();
    const chosen = model.trim();
    if (!trimmed || !chosen) return;
    setWorking(true);
    setError(null);
    try {
      const agent = await createAgent({ name: trimmed, title: role.trim(), provider, model: chosen });
      setName("");
      setRole("");
      props.onCreated(agent.id);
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
          <DialogTitle>{t("crewdeskWeb.teammate.addTitle")}</DialogTitle>
          <DialogDescription>{t("crewdeskWeb.teammate.addLead")}</DialogDescription>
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
            <label className="text-sm font-medium" htmlFor="teammate-name">
              {t("crewdeskWeb.teammate.name")}
            </label>
            <Input
              id="teammate-name"
              value={name}
              required
              autoFocus
              onChange={(event) => setName(event.currentTarget.value)}
            />
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium" htmlFor="teammate-role">
              {t("crewdeskWeb.teammate.role")}
            </label>
            <Input id="teammate-role" value={role} onChange={(event) => setRole(event.currentTarget.value)} />
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium" htmlFor="teammate-provider">
              {t("crewdeskWeb.teammate.provider")}
            </label>
            <NativeSelect
              id="teammate-provider"
              value={provider}
              onChange={(event) => {
                const next = PROVIDERS.find((item) => item.id === event.currentTarget.value);
                if (!next) return;
                setProvider(next.id);
                setModel(next.model);
              }}
            >
              <option value="codex">{t("crewdeskWeb.provider.codex")}</option>
              <option value="claude">{t("crewdeskWeb.provider.claude")}</option>
              <option value="grok">{t("crewdeskWeb.provider.grok")}</option>
              <option value="gemini">{t("crewdeskWeb.provider.gemini")}</option>
              <option value="cursor">{t("crewdeskWeb.provider.cursor")}</option>
            </NativeSelect>
          </div>
          <div className="grid gap-2">
            <label className="text-sm font-medium" htmlFor="teammate-model">
              {t("crewdeskWeb.teammate.model")}
            </label>
            <Input
              id="teammate-model"
              value={model}
              required
              onChange={(event) => setModel(event.currentTarget.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={working || name.trim() === "" || model.trim() === ""}>
              {working ? t("crewdeskWeb.working") : t("crewdeskWeb.teammate.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
