export type Moment = 'landed' | 'lifted' | 'skipped' | 'caught' | 'snapped' | 'bloomed' | 'crumbBroke' | 'crumbFell' | 'feltLanded' | 'feltLifted'
  | 'pickedUp' | 'stickHome' | 'eraserHome' | 'settled' | 'turned' | 'crossed' | 'dotted' | 'brokeAway' | 'jointPassed' | 'rollStopped';
export interface Cue { moment: Moment; strength: number; pitch: number; silk: number }
export interface Rub {
  speed: number; weight: number; press: number; side: number; felt: number; silk: number;
  push: number; settled: number; coat: number; film: number; across: number; up: number;
}
export type SoundMessage = { cue: Cue } | { rub: Rub } | { hush: true };
export const quiet: Rub = { speed: 0, weight: 0, press: 0, side: 0, felt: 0, silk: 0, push: 0, settled: 0, coat: 0, film: 0, across: 0, up: 0 };
export const processorName = 'chalk-voice';
