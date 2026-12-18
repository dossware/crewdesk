import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from "react";
import {
  CLOUD_ORIGIN,
  CrewdeskApiError,
  checkConnection,
  clearToken,
  type LoginMode,
  loadConnection,
  saveConnection,
  setUnauthorizedHandler,
} from "@/utils/api";

type AuthCtx = {
  connected: boolean;
  loading: boolean;
  mode: LoginMode;
  origin: string;
  token: string;
  authorName: string;
  connect: (mode: LoginMode, origin: string, token: string, authorName: string) => Promise<void>;
  disconnect: () => Promise<void>;
};

const Ctx = createContext<AuthCtx>({
  connected: false,
  loading: true,
  mode: "cloud",
  origin: CLOUD_ORIGIN,
  token: "",
  authorName: "Owner",
  connect: async () => {},
  disconnect: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<LoginMode>("cloud");
  const [origin, setOrigin] = useState(CLOUD_ORIGIN);
  const [token, setToken] = useState("");
  const [authorName, setAuthorName] = useState("Owner");

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void clearToken().catch(() => {});
      setToken("");
      setConnected(false);
    });
    void (async () => {
      try {
        const conn = await loadConnection();
        setMode(conn.mode);
        setOrigin(conn.origin);
        setToken(conn.token);
        setAuthorName(conn.authorName);
        if (conn.token) {
          const status = await checkConnection();
          setConnected(status === "ok");
        }
      } catch {
        setConnected(false);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const connect = useCallback(
    async (nextMode: LoginMode, nextOrigin: string, nextToken: string, nextAuthor: string) => {
      const saved = await saveConnection(nextMode, nextOrigin, nextToken, nextAuthor);
      setMode(nextMode);
      setOrigin(saved.origin);
      setToken(saved.token);
      setAuthorName(nextAuthor.trim() || "Owner");
      const status = await checkConnection();
      if (status === "unauthorized") {
        setConnected(false);
        throw new CrewdeskApiError("unauthorized", "Invalid or expired API token");
      }
      if (status === "offline") {
        setConnected(false);
        throw new CrewdeskApiError("offline", "Cannot reach Crewdesk server");
      }
      setConnected(true);
    },
    [],
  );

  const disconnect = useCallback(async () => {
    await clearToken();
    setToken("");
    setConnected(false);
  }, []);

  const value = useMemo(
    () => ({ connected, loading, mode, origin, token, authorName, connect, disconnect }),
    [connected, loading, mode, origin, token, authorName, connect, disconnect],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  return use(Ctx);
}
