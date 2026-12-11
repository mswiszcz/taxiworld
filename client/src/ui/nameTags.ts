import { LIVE_EVENT_CONFIG, type CabTier } from "@taxiworld/shared";
import { el } from "./dom.ts";
import { crownIcon } from "./icons.ts";

export interface TagState {
  net: number;
  name: string;
  bot: boolean;
  crown: boolean;
  revenge?: boolean;
  hotPotatoJackpot?: number;
  hotPotatoBadge?: string;
  tourBusCount?: number;
  bashPrompt?: string;
  bashWarning?: boolean;
  tier: CabTier;
  x: number;
  y: number;
  opacity: number;
  scale: number;
}

interface Tag {
  element: HTMLElement;
  key: string;
}

export class NameTags {
  readonly root = el("div", { class: "name-tags", "aria-hidden": "true" });
  private readonly tags = new Map<number, Tag>();
  private readonly spare: HTMLElement[] = [];

  update(states: readonly TagState[]): void {
    const seen = new Set<number>();
    for (const state of states) {
      seen.add(state.net);
      const tag = this.tagFor(state);
      const style = tag.element.style;
      style.transform = `translate(${state.x.toFixed(1)}px, ${state.y.toFixed(1)}px) translate(-50%, -100%) scale(${state.scale.toFixed(3)})`;
      style.opacity = state.opacity.toFixed(2);
    }
    for (const [net, tag] of this.tags) {
      if (seen.has(net)) continue;
      tag.element.hidden = true;
      this.spare.push(tag.element);
      this.tags.delete(net);
    }
  }

  private tagFor(state: TagState): Tag {
    const hotLabel =
      state.hotPotatoBadge ??
      (state.hotPotatoJackpot !== undefined ? `🔥 £${state.hotPotatoJackpot}` : "");
    const key = `${state.name}|${state.bot}|${state.crown}|${Boolean(state.revenge)}|${hotLabel}|${state.tourBusCount ?? ""}|${state.bashPrompt ?? ""}|${Boolean(state.bashWarning)}|${state.tier}`;
    let tag = this.tags.get(state.net);
    if (!tag) {
      const element = this.spare.pop() ?? this.root.appendChild(el("div", { class: "name-tag" }));
      element.hidden = false;
      tag = { element, key: "" };
      this.tags.set(state.net, tag);
    }
    if (tag.key !== key) {
      tag.key = key;
      tag.element.className = `name-tag tier-${state.tier}${state.revenge ? " is-revenge" : ""}${hotLabel ? " is-hot-potato" : ""}${state.tourBusCount ? " is-tour-bus" : ""}${state.bashPrompt ? " is-bash-lock" : ""}${state.bashWarning ? " is-bash-threat" : ""}`;
      tag.element.replaceChildren(
        ...(state.crown ? [crownIcon("name-tag-crown")] : []),
        el("span", { class: "name-tag-name" }, state.name),
        ...(state.bot ? [el("span", { class: "name-tag-bot" }, "BOT")] : []),
        ...(hotLabel ? [el("span", { class: "name-tag-hot-potato" }, hotLabel)] : []),
        ...(state.tourBusCount
          ? [
              el(
                "span",
                { class: "name-tag-tour-bus" },
                `🚌 ${state.tourBusCount}/${LIVE_EVENT_CONFIG.tourBusCapacity}`,
              ),
            ]
          : []),
        ...(state.revenge ? [el("span", { class: "name-tag-revenge" }, "REVENGE +£25")] : []),
        ...(state.bashPrompt ? [el("span", { class: "name-tag-bash" }, state.bashPrompt)] : []),
        ...(state.bashWarning ? [el("span", { class: "name-tag-threat" }, "! BASH !")] : []),
      );
    }
    return tag;
  }
}
