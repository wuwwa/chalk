import { processorName, type SoundMessage } from './chalk/sound-messages';
import workletUrl from './chalk/voice.worklet?worker&url';

const level = 0.45, fade = 0.02;
const wakingEvents = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const;

export class Speaker {
  isMuffled = false;
  private hasBeenTouched = false;
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private node: AudioWorkletNode | null = null;
  private readonly listening = new AbortController();

  constructor(private isEnabled: boolean) {
    const { signal } = this.listening;
    for (const name of wakingEvents) document.addEventListener(name, () => this.wake(), { signal, capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.rest(); else if (this.hasBeenTouched) this.wake(); }, { signal });
  }

  send(message: SoundMessage) { if (this.isEnabled && !this.isMuffled && this.context?.state === 'running') this.node?.port.postMessage(message); }
  hush() { this.node?.port.postMessage({ hush: true } satisfies SoundMessage); }

  setEnabled(isEnabled: boolean) {
    this.isEnabled = isEnabled;
    if (isEnabled) this.wake(); else this.hush();
    this.settle();
  }

  dispose() { this.listening.abort(); void this.context?.close(); }

  private rest() { this.hush(); void this.context?.suspend().catch(() => {}); }

  private wake() {
    this.hasBeenTouched = true;
    if (!this.isEnabled) return;
    allowPlaybackOnSilent();
    this.prepare();
    if (this.context && this.context.state !== 'running') void this.context.resume().catch(() => {});
  }

  prepare() {
    if (this.context || !this.isEnabled) return;
    this.context = new AudioContext({ latencyHint: 'interactive' });
    void this.build(this.context).catch(error => { console.error(error); this.startAfresh(); });
  }

  private startAfresh() { void this.context?.close().catch(() => {}); this.context = this.gain = this.node = null; }

  private async build(context: AudioContext) {
    await context.audioWorklet.addModule(workletUrl);
    this.gain = new GainNode(context, { gain: 0 });
    this.node = new AudioWorkletNode(context, processorName, { numberOfInputs: 0, outputChannelCount: [1] });
    const floor = new BiquadFilterNode(context, { type: 'highpass', frequency: 80 }), air = new BiquadFilterNode(context, { type: 'highshelf', frequency: 6000, gain: -3 });
    this.node.connect(floor).connect(air).connect(this.gain).connect(context.destination);
    this.settle();
  }

  private settle() {
    if (this.gain && this.context) this.gain.gain.setTargetAtTime(this.isEnabled ? level : 0, this.context.currentTime, fade);
  }
}

function allowPlaybackOnSilent() {
  const { audioSession } = navigator as { audioSession?: { type: string } };
  if (audioSession) audioSession.type = 'playback';
}
