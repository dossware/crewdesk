import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { checkConnection, saveConnection } from "@/lib/api";
import { t } from "@/lib/text";

export function ConnectScreen(props: { notice: string | null; onReady: () => void }) {
  const [address, setAddress] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(props.notice);
  const [working, setWorking] = useState(false);

  const open = async () => {
    setWorking(true);
    setError(null);
    saveConnection(address, token);
    const result = await checkConnection();
    setWorking(false);
    if (result === "ok") {
      props.onReady();
      return;
    }
    setError(result === "unauthorized" ? t("crewdeskWeb.connect.unauthorized") : t("crewdeskWeb.connect.failed"));
  };

  return (
    <main className="grid min-h-screen min-w-[960px] place-items-center bg-background p-8">
      <Card className="w-full max-w-md">
        <CardHeader>
          <p className="text-sm font-medium text-muted-foreground">{t("crewdeskWeb.product")}</p>
          <CardTitle>{t("crewdeskWeb.connect.title")}</CardTitle>
          <CardDescription>{t("crewdeskWeb.connect.lead")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void open();
            }}
          >
            {error ? <Alert>{error}</Alert> : null}
            <div className="grid gap-2">
              <label className="text-sm font-medium" htmlFor="server-address">
                {t("crewdeskWeb.connect.address")}
              </label>
              <Input
                id="server-address"
                value={address}
                autoComplete="off"
                onChange={(event) => setAddress(event.currentTarget.value)}
              />
              <p className="text-sm text-muted-foreground">{t("crewdeskWeb.connect.addressHint")}</p>
            </div>
            <div className="grid gap-2">
              <label className="text-sm font-medium" htmlFor="access-token">
                {t("crewdeskWeb.connect.token")}
              </label>
              <Input
                id="access-token"
                type="password"
                value={token}
                autoComplete="off"
                onChange={(event) => setToken(event.currentTarget.value)}
              />
              <p className="text-sm text-muted-foreground">{t("crewdeskWeb.connect.tokenHint")}</p>
            </div>
            <Button type="submit" size="lg" disabled={working}>
              {working ? t("crewdeskWeb.working") : t("crewdeskWeb.connect.open")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
