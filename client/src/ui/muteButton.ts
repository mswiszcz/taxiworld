import type { Unsubscribe } from "../platform/index.ts";
import { el } from "./dom.ts";
import "./muteButton.css";

export interface MuteControl {
  readonly playerMuted: boolean;
  setPlayerMuted(muted: boolean): string;
  onMuteChange(listener: (playerMuted: boolean) => void): Unsubscribe;
}

const SVG_NS = "http://www.w3.org/2000/svg";
const SPEAKER = "M4 9h4l5-4v14l-5-4H4z";
const SOUND_WAVES = "M16 8.5a5 5 0 0 1 0 7M19 5.5a9 9 0 0 1 0 13";
const SLASH = "M3 3l18 18";

function svgPath(d: string): SVGPathElement {
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", d);
  return path;
}

function speakerIcon(muted: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.append(svgPath(SPEAKER), svgPath(muted ? SLASH : SOUND_WAVES));
  return svg;
}

export function createMuteButton(control: MuteControl): {
  element: HTMLButtonElement;
  dispose(): void;
} {
  const element = el("button", {
    type: "button",
    class: "mute-toggle",
    "aria-label": "Mute sound",
  });

  const render = (muted: boolean): void => {
    element.setAttribute("aria-pressed", String(muted));
    element.replaceChildren(speakerIcon(muted));
  };

  const onClick = (): void => {
    control.setPlayerMuted(!control.playerMuted);
  };

  render(control.playerMuted);
  element.addEventListener("click", onClick);
  let unsubscribe: Unsubscribe | undefined = control.onMuteChange(render);

  return {
    element,
    dispose() {
      unsubscribe?.();
      unsubscribe = undefined;
      element.removeEventListener("click", onClick);
    },
  };
}
