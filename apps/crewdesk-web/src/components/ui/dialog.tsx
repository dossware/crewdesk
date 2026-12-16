import { createContext, type ReactNode, useContext, useEffect, useId } from "react";
import { t } from "@/lib/text";
import { cn } from "@/lib/utils";

interface DialogValue {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  titleId: string;
  descriptionId: string;
}

const DialogContext = createContext<DialogValue | null>(null);

function useDialog(): DialogValue {
  const value = useContext(DialogContext);
  if (!value) throw new Error("Dialog parts belong inside Dialog");
  return value;
}

export function Dialog(props: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <DialogContext.Provider
      value={{
        open: props.open,
        onOpenChange: props.onOpenChange,
        titleId,
        descriptionId,
      }}
    >
      {props.children}
    </DialogContext.Provider>
  );
}

export function DialogContent(props: { children: ReactNode; className?: string }) {
  const dialog = useDialog();
  useEffect(() => {
    if (!dialog.open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dialog.onOpenChange(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dialog.open, dialog.onOpenChange]);
  if (!dialog.open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-6">
      <button
        type="button"
        aria-label={t("common.close")}
        className="absolute inset-0 bg-black/40"
        onClick={() => dialog.onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={dialog.titleId}
        aria-describedby={dialog.descriptionId}
        className={cn(
          "relative z-10 w-full max-w-lg rounded-xl border bg-card p-6 text-card-foreground shadow-lg",
          props.className,
        )}
      >
        {props.children}
      </div>
    </div>
  );
}

export function DialogHeader(props: { children: ReactNode }) {
  return <div className="flex flex-col gap-1.5">{props.children}</div>;
}

export function DialogTitle(props: { children: ReactNode }) {
  const dialog = useDialog();
  return (
    <h2 id={dialog.titleId} className="text-lg font-semibold tracking-tight">
      {props.children}
    </h2>
  );
}

export function DialogDescription(props: { children: ReactNode }) {
  const dialog = useDialog();
  return (
    <p id={dialog.descriptionId} className="text-sm text-muted-foreground">
      {props.children}
    </p>
  );
}

export function DialogFooter(props: { children: ReactNode }) {
  return <div className="mt-6 flex justify-end gap-2">{props.children}</div>;
}
