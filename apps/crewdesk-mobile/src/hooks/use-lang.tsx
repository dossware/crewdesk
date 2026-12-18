import * as SecureStore from "expo-secure-store";
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";

export type Lang = "th" | "en";

const LANG_KEY = "crewdesk_lang";
let activeLang: Lang = "th";

export function currentLang(): Lang {
  return activeLang;
}

type LangCtx = {
  lang: Lang;
  setLang: (next: Lang) => void;
  t: (th: string, en: string) => string;
};

const Ctx = createContext<LangCtx>({
  lang: "th",
  setLang: () => {},
  t: (th) => th,
});

async function readLang(): Promise<string | null> {
  if (Platform.OS === "web") {
    return typeof localStorage !== "undefined" ? localStorage.getItem(LANG_KEY) : null;
  }
  return SecureStore.getItemAsync(LANG_KEY);
}

async function writeLang(next: Lang): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.setItem(LANG_KEY, next);
    return;
  }
  await SecureStore.setItemAsync(LANG_KEY, next);
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("th");

  useEffect(() => {
    void readLang()
      .then((v) => {
        if (v === "th" || v === "en") {
          activeLang = v;
          setLangState(v);
        }
      })
      .catch(() => {});
  }, []);

  const setLang = useCallback((next: Lang) => {
    activeLang = next;
    setLangState(next);
    void writeLang(next).catch(() => {});
  }, []);

  const t = useCallback((th: string, en: string) => (lang === "th" ? th : en), [lang]);

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLang(): LangCtx {
  return use(Ctx);
}
