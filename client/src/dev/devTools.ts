import { mixStore } from "../audio/mix.ts";
import { music } from "../audio/musicPlayer.ts";
import { Sound } from "../audio/sound.ts";
import { audioMixerPanel } from "./audioMixerPanel.ts";
import { mountDevPanel } from "./devPanel.ts";

export function mountDevTools(): void {
  let preview: Sound | undefined;
  const audio = audioMixerPanel(mixStore, {
    sound: () => (preview ??= new Sound()),
    sting: (id) => music.sting(id),
  });
  mountDevPanel([{ label: "Audio", element: audio }]);
}
