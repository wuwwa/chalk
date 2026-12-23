import { BoardVoice } from './board-voice';
import { processorName, quiet, type SoundMessage } from './sound-messages';

declare const sampleRate: number;
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;
declare class AudioWorkletProcessor { readonly port: MessagePort }

class ChalkProcessor extends AudioWorkletProcessor {
  private readonly voice = new BoardVoice(sampleRate);
  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<SoundMessage>) => {
      if ('cue' in data) this.voice.hear(data.cue);
      else this.voice.rub('rub' in data ? data.rub : quiet);
    };
  }
  process(_: Float32Array[][], [output]: Float32Array[][]) {
    this.voice.fill(output[0]);
    return true;
  }
}

registerProcessor(processorName, ChalkProcessor);
