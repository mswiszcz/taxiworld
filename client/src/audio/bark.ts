const WOOFS = [0, 0.17] as const;
const LEVEL = 0.16;

export function bark(context: AudioContext, out: AudioNode, volume: number): void {
  const now = context.currentTime;
  const pitch = 0.85 + Math.random() * 0.4;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 900 * pitch;
  filter.Q.value = 1.2;
  filter.connect(out);
  for (const delay of WOOFS) {
    const at = now + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sawtooth";
    oscillator.frequency.setValueAtTime(520 * pitch, at);
    oscillator.frequency.exponentialRampToValueAtTime(240 * pitch, at + 0.09);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(LEVEL * volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11);
    oscillator.connect(gain).connect(filter);
    oscillator.start(at);
    oscillator.stop(at + 0.13);
  }
}
