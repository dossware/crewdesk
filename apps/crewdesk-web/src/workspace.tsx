import { Hash, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { checkConnection } from "@/lib/api";
import { t } from "@/lib/text";
import { ChannelScreen } from "./screens/channel-screen";
import { ChannelsScreen } from "./screens/channels-screen";
import { EnterpriseLanding } from "./screens/enterprise-landing";
import { TeammateScreen } from "./screens/teammate-screen";
import { TeammatesScreen } from "./screens/teammates-screen";

type View =
  | { kind: "teammates" }
  | { kind: "teammate"; agentId: string }
  | { kind: "channels" }
  | { kind: "channel"; channelId: string };

export function Workspace() {
  const [ready, setReady] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: "teammates" });

  useEffect(() => {
    sessionStorage.removeItem("crewdesk.theme");
    document.documentElement.classList.add("dark");
    let active = true;
    void checkConnection().then((result) => {
      if (!active) return;
      if (result === "ok") setReady(true);
      else {
        setNotice(result === "unauthorized" ? t("crewdeskWeb.connect.unauthorized") : null);
        setReady(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (ready === null) {
    return (
      <main className="grid min-h-screen min-w-[960px] place-items-center">
        <p role="status">{t("crewdeskWeb.opening")}</p>
      </main>
    );
  }
  if (!ready) return <EnterpriseLanding notice={notice} onReady={() => setReady(true)} />;

  const section = view.kind === "channel" || view.kind === "channels" ? "channels" : "teammates";

  return (
    <div className="grid min-h-screen min-w-[960px] grid-cols-[240px_1fr] bg-background">
      <aside className="flex flex-col gap-4 border-r p-4">
        <p className="px-2 text-lg font-semibold tracking-tight">{t("crewdeskWeb.product")}</p>
        <nav aria-label={t("crewdeskWeb.nav.label")} className="grid gap-1">
          <Button
            type="button"
            variant={section === "teammates" ? "secondary" : "ghost"}
            className="justify-start"
            aria-current={section === "teammates" ? "page" : undefined}
            onClick={() => setView({ kind: "teammates" })}
          >
            <Users className="size-4" aria-hidden="true" />
            {t("crewdeskWeb.nav.teammates")}
          </Button>
          <Button
            type="button"
            variant={section === "channels" ? "secondary" : "ghost"}
            className="justify-start"
            aria-current={section === "channels" ? "page" : undefined}
            onClick={() => setView({ kind: "channels" })}
          >
            <Hash className="size-4" aria-hidden="true" />
            {t("crewdeskWeb.nav.channels")}
          </Button>
        </nav>
      </aside>
      <main className="p-8">
        {view.kind === "teammates" ? (
          <TeammatesScreen onOpen={(agentId) => setView({ kind: "teammate", agentId })} />
        ) : null}
        {view.kind === "teammate" ? (
          <TeammateScreen agentId={view.agentId} onBack={() => setView({ kind: "teammates" })} />
        ) : null}
        {view.kind === "channels" ? (
          <ChannelsScreen onOpen={(channelId) => setView({ kind: "channel", channelId })} />
        ) : null}
        {view.kind === "channel" ? (
          <ChannelScreen channelId={view.channelId} onBack={() => setView({ kind: "channels" })} />
        ) : null}
      </main>
    </div>
  );
}
