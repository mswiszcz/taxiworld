import { audioEngine } from "../audio/audioEngine.ts";
import { Sound } from "../audio/sound.ts";

export class GameAudio {
  readonly sound = new Sound();
  private container: HTMLElement | undefined;

  get playerMuted(): boolean {
    return audioEngine.playerMuted;
  }

  start(): void {
    audioEngine.unlock();
  }

  listen(container: HTMLElement): void {
    this.container = container;
    window.addEventListener("keydown", this.onFirstGesture);
    window.addEventListener("pointerdown", this.onFirstGesture);
    container.addEventListener("click", this.onClick);
  }

  setPlayerMuted(muted: boolean): string {
    return audioEngine.setPlayerMuted(muted);
  }

  dispose(): void {
    this.removeGestureListeners();
    this.container?.removeEventListener("click", this.onClick);
    this.sound.dispose();
  }

  private removeGestureListeners(): void {
    window.removeEventListener("keydown", this.onFirstGesture);
    window.removeEventListener("pointerdown", this.onFirstGesture);
  }

  private readonly onFirstGesture = (): void => {
    audioEngine.unlock();
    this.removeGestureListeners();
  };

  private readonly onClick = (event: MouseEvent): void => {
    if (event.target instanceof Element && event.target.closest("button")) this.sound.cue("click");
  };
}
