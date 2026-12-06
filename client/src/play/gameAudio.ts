import { loadMuted, saveMuted } from "../app/storage.ts";
import { effectiveMute, muteNotice, type MuteSources } from "../audio/mute.ts";
import { Sound } from "../audio/sound.ts";
import { platform, type Unsubscribe } from "../platform/index.ts";

export class GameAudio {
  private readonly mute: MuteSources = {
    player: loadMuted(import.meta.env.DEV),
    platform: platform.muted,
    ad: false,
  };
  readonly sound = new Sound(effectiveMute(this.mute));
  private readonly unsubscribes: Unsubscribe[] = [];
  private container: HTMLElement | undefined;

  get playerMuted(): boolean {
    return this.mute.player;
  }

  start(): void {
    this.update({ platform: platform.muted });
    this.unsubscribes.push(
      platform.onMutedChange((muted) => this.update({ platform: muted })),
      platform.onAdPlaying((ad) => this.update({ ad })),
    );
    this.sound.resume();
  }

  listen(container: HTMLElement): void {
    this.container = container;
    window.addEventListener("keydown", this.onFirstGesture);
    window.addEventListener("pointerdown", this.onFirstGesture);
    container.addEventListener("click", this.onClick);
  }

  setPlayerMuted(muted: boolean): string {
    this.update({ player: muted });
    saveMuted(muted);
    return muteNotice(this.mute);
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribes.splice(0)) unsubscribe();
    window.removeEventListener("keydown", this.onFirstGesture);
    window.removeEventListener("pointerdown", this.onFirstGesture);
    this.container?.removeEventListener("click", this.onClick);
    this.sound.dispose();
  }

  private update(change: Partial<MuteSources>): void {
    Object.assign(this.mute, change);
    this.sound.setMuted(effectiveMute(this.mute));
  }

  private readonly onFirstGesture = (): void => {
    this.sound.resume();
    window.removeEventListener("keydown", this.onFirstGesture);
    window.removeEventListener("pointerdown", this.onFirstGesture);
  };

  private readonly onClick = (event: MouseEvent): void => {
    if (event.target instanceof Element && event.target.closest("button")) this.sound.cue("click");
  };
}
