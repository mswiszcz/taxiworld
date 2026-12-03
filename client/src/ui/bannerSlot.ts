import { platform } from "../platform/index.ts";
import { el } from "./dom.ts";

const FULLY_VISIBLE = 0.99;

export interface BannerSlot {
  element: HTMLElement;
  dispose(): void;
}

export function bannerSlot(id: string, collapsed?: () => void): BannerSlot | undefined {
  if (import.meta.env.VITE_PLATFORM !== "crazygames" || platform.id !== "crazygames") {
    return undefined;
  }
  const element = el("div", { id, class: "banner-slot" });
  let shown = false;
  const collapse = () => {
    observer.disconnect();
    shown = false;
    element.hidden = true;
    collapsed?.();
  };
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry) return;
      if (!shown && entry.intersectionRatio >= FULLY_VISIBLE) {
        shown = true;
        void platform.showBanner(id).then((filled) => {
          if (!filled && shown) collapse();
        });
      } else if (shown && !entry.isIntersecting) {
        shown = false;
        platform.clearBanner(id);
      }
    },
    { threshold: [0, FULLY_VISIBLE] },
  );
  observer.observe(element);
  return {
    element,
    dispose: () => {
      observer.disconnect();
      if (shown) platform.clearBanner(id);
      shown = false;
    },
  };
}
