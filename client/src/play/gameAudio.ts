import { Sound } from "../audio/sound.ts";

export class GameAudio {
  readonly sound = new Sound();
  private container: HTMLElement | undefined;

  listen(container: HTMLElement): void {
    this.container = container;
    container.addEventListener("click", this.onClick);
  }

  dispose(): void {
    this.container?.removeEventListener("click", this.onClick);
    this.sound.dispose();
  }

  private readonly onClick = (event: MouseEvent): void => {
    if (event.target instanceof Element && event.target.closest("button")) this.sound.cue("click");
  };
}
