import { platform } from "../platform/index.ts";
import { el } from "./dom.ts";

let active = 0;
let blocker: HTMLElement | undefined;

const swallow = (event: Event): void => {
  event.preventDefault();
  event.stopImmediatePropagation();
};

function block(): void {
  if (blocker) return;
  blocker = el(
    "div",
    { class: "ad-blocker", role: "status" },
    el("span", { class: "sr-only" }, "Ad break"),
  );
  document.body.append(blocker);
  window.addEventListener("keydown", swallow, true);
}

function unblock(): void {
  blocker?.remove();
  blocker = undefined;
  window.removeEventListener("keydown", swallow, true);
}

export function adBreakActive(): boolean {
  return active > 0;
}

export async function adBreak<T>(request: () => Promise<T>): Promise<T> {
  active += 1;
  platform.gameplayStop();
  block();
  try {
    return await request();
  } finally {
    active -= 1;
    if (active === 0) unblock();
  }
}

export function midgameThen(show: () => void): void {
  if (import.meta.env.VITE_PLATFORM !== "crazygames" || platform.id === "web") {
    show();
    return;
  }
  void adBreak(() => platform.midgame()).then(show);
}
