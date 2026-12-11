import type { QuickChatId } from "@taxiworld/shared";
import { el, setText } from "./dom.ts";
import { quickChatIcon } from "./quickChatIcons.ts";

export interface BubbleState {
  key: string;
  text: string;
  emote?: QuickChatId;
  side?: "left" | "right";
  x: number;
  y: number;
  scale: number;
  tone: "hail" | "rider" | "driver" | "emote";
}

export class SpeechBubbles {
  readonly root = el("div", { class: "speech-bubbles", "aria-hidden": "true" });
  private readonly nodes = new Map<string, HTMLElement>();
  private readonly renderedEmotes = new Map<string, QuickChatId>();

  update(bubbles: readonly BubbleState[]): void {
    const live = new Set<string>();
    for (const bubble of bubbles) {
      live.add(bubble.key);
      let node = this.nodes.get(bubble.key);
      if (!node) {
        node = el("div", { class: `speech-bubble tone-${bubble.tone}` }, el("span", {}));
        this.nodes.set(bubble.key, node);
        this.root.append(node);
      }
      if (bubble.side) node.setAttribute("data-side", bubble.side);
      const span = node.firstElementChild as HTMLElement;
      if (bubble.emote !== undefined) {
        if (this.renderedEmotes.get(bubble.key) !== bubble.emote) {
          span.replaceChildren(quickChatIcon(bubble.emote, "speech-bubble-glyph"));
          this.renderedEmotes.set(bubble.key, bubble.emote);
        }
      } else {
        this.renderedEmotes.delete(bubble.key);
        setText(span, bubble.text);
      }
      node.style.transform = `translate(${bubble.x.toFixed(0)}px, ${bubble.y.toFixed(0)}px) scale(${bubble.scale.toFixed(2)})`;
    }
    for (const [key, node] of this.nodes) {
      if (live.has(key)) continue;
      node.remove();
      this.nodes.delete(key);
      this.renderedEmotes.delete(key);
    }
  }
}
