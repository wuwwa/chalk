export type HapticEvent = 'contact' | 'detent' | 'release' | 'selection' | 'pop' | 'snap';
export type HapticSignal = (event: HapticEvent, strength?: number) => void;

const durations: Readonly<Record<HapticEvent, readonly [number, number]>> = {
  contact: [8, 18], detent: [6, 9], release: [6, 8], selection: [7, 7], pop: [22, 26], snap: [24, 26],
};
const restBetween = 12;

export function browserHaptics(): HapticSignal | undefined {
  if (typeof navigator.vibrate !== 'function' || !matchMedia('(any-pointer: coarse)').matches) return undefined;
  let quietUntil = 0;
  return (event, strength = 0.5) => {
    const now = performance.now();
    if (now < quietUntil || navigator.userActivation?.hasBeenActive === false) return;
    const [low, high] = durations[event], duration = Math.round(low + (high - low) * Math.min(1, Math.max(0, strength)));
    if (navigator.vibrate(duration)) quietUntil = now + duration + restBetween;
  };
}
