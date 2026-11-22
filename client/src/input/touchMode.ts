const TOUCH_CLASS = "touch";

export function isTouchMode(): boolean {
  return document.documentElement.classList.contains(TOUCH_CLASS);
}

export function watchTouchMode(): void {
  const enable = () => document.documentElement.classList.add(TOUCH_CLASS);
  if (window.matchMedia("(pointer: coarse)").matches) enable();
  const onPointer = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return;
    enable();
    window.removeEventListener("pointerdown", onPointer, true);
  };
  window.addEventListener("pointerdown", onPointer, true);
}

export function buzz(milliseconds: number): void {
  if (isTouchMode() && "vibrate" in navigator) navigator.vibrate(milliseconds);
}

export function enterPlayMode(): void {
  if (!isTouchMode() || document.fullscreenElement) return;
  const root = document.documentElement;
  if (!("requestFullscreen" in root)) return;
  root
    .requestFullscreen({ navigationUI: "hide" })
    .then(() => screen.orientation.lock("landscape"))
    .catch(() => undefined);
}
