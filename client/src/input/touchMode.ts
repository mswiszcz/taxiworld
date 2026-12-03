const TOUCH_CLASS = "touch";

export function isTouchMode(): boolean {
  return document.documentElement.classList.contains(TOUCH_CLASS);
}

export function setTouchMode(touch: boolean): void {
  document.documentElement.classList.toggle(TOUCH_CLASS, touch);
}

export function watchTouchMode(): void {
  if (window.matchMedia("(pointer: coarse)").matches) setTouchMode(true);
  const onPointer = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return;
    setTouchMode(true);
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
