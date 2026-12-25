import { createEffect, createSignal, flush, onCleanup } from "solid-js";
import logoUrl from "./assets/we-rent-thai-mark.png";
import lockupUrl from "./assets/we-rent-thai-logo.png";

export type AppLogoAnimation = "none" | "blink" | "look-around" | "surprised";
export type AppLogoVariant = "production" | "dev" | "preview";

export interface AppLogoProps {
  variant: AppLogoVariant;
  animation?: AppLogoAnimation;
  interactive?: boolean;
  pointerArea?: HTMLElement | undefined;
  /** Full lockup with wordmark (login). Default is the compact WE mark. */
  lockup?: boolean;
  class?: string;
}

export const BRAND_PRODUCT_NAME = "WE RENT THAI";

export function AppLogo(props: AppLogoProps) {
  const [clickReaction, setClickReaction] = createSignal(false);
  const className = () => ["app-logo", "app-logo-brand", props.class].filter(Boolean).join(" ");
  let clickReactionTimer: number | undefined;
  let logoElement: HTMLButtonElement | HTMLSpanElement | undefined;

  function shouldReduceMotion(): boolean {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  }

  function triggerClickReaction(): void {
    if (!props.interactive || shouldReduceMotion()) return;
    window.clearTimeout(clickReactionTimer);
    flush(() => setClickReaction(false));
    void logoElement?.getBoundingClientRect();
    flush(() => setClickReaction(true));
    clickReactionTimer = window.setTimeout(() => setClickReaction(false), 360);
  }

  function handleClick(): void {
    triggerClickReaction();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    triggerClickReaction();
  }

  createEffect(
    () => props.pointerArea,
    (area) => {
      if (!area) return;
      const handleAreaClick = (event: MouseEvent) => {
        if (event.target instanceof Node && logoElement?.contains(event.target)) return;
        handleClick();
      };
      area.addEventListener("click", handleAreaClick);
      return () => area.removeEventListener("click", handleAreaClick);
    },
  );

  onCleanup(() => {
    globalThis.clearTimeout(clickReactionTimer);
  });

  const image = (
    <img class="app-logo-image" src={props.lockup ? lockupUrl : logoUrl} alt="" draggable={false} />
  );

  if (props.interactive) {
    return (
      <button
        ref={(element) => {
          logoElement = element;
        }}
        type="button"
        class={className()}
        data-animation={props.animation ?? "none"}
        data-click-reaction={clickReaction() ? "wink" : undefined}
        data-interactive="true"
        data-variant={props.variant}
        aria-label={BRAND_PRODUCT_NAME}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
      >
        {image}
      </button>
    );
  }

  return (
    <span
      ref={(element) => {
        logoElement = element;
      }}
      class={className()}
      data-animation={props.animation ?? "none"}
      data-variant={props.variant}
      aria-hidden="true"
    >
      {image}
    </span>
  );
}
