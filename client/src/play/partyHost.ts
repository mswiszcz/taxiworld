import { el } from "../ui/dom.ts";
import { LoadingScreen } from "../ui/loadingScreen.ts";
import type { PartyHost } from "./partySession.ts";
import "./partyHost.css";

const JOINING = "Knocking on the party door…";

export class PartyStage implements PartyHost {
  readonly stage = el("div", { class: "match" });
  readonly root: HTMLElement;
  private readonly screen = el("div", { class: "party-host-screen" });
  private readonly layer = el("div", { class: "party-host-overlay", hidden: true });
  private loading: LoadingScreen | undefined;

  constructor(private readonly code: string) {
    this.root = el("div", { class: "party-host" }, this.stage, this.screen, this.layer);
    this.stage.hidden = true;
  }

  show(content: HTMLElement | "stage" | "connecting"): void {
    this.loading?.dispose();
    this.loading = undefined;
    this.stage.hidden = content !== "stage";
    this.screen.hidden = content === "stage";
    if (content === "stage") {
      this.screen.replaceChildren();
    } else if (content === "connecting") {
      this.loading = new LoadingScreen({ kicker: "Party", name: this.code });
      this.loading.progress(0, JOINING);
      this.screen.replaceChildren(this.loading.root);
    } else {
      this.screen.replaceChildren(content);
    }
  }

  overlay(content: HTMLElement | undefined): void {
    this.layer.hidden = !content;
    this.layer.replaceChildren(...(content ? [content] : []));
  }

  dispose(): void {
    this.loading?.dispose();
    this.root.replaceChildren();
  }
}
