import { el, setText } from "./dom.ts";

export interface BubbleState {
  key: string;
  text: string;
  x: number;
  y: number;
  scale: number;
  tone: "hail" | "rider" | "emote";
}

export class SpeechBubbles {
  readonly root = el("div", { class: "speech-bubbles", "aria-hidden": "true" });
  private readonly nodes = new Map<string, HTMLElement>();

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
      setText(node.firstElementChild as HTMLElement, bubble.text);
      node.style.transform = `translate(${bubble.x.toFixed(0)}px, ${bubble.y.toFixed(0)}px) scale(${bubble.scale.toFixed(2)})`;
    }
    for (const [key, node] of this.nodes) {
      if (live.has(key)) continue;
      node.remove();
      this.nodes.delete(key);
    }
  }
}
