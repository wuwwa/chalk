const lockName = 'chalk board';

export async function holdBoard(whenLost: () => void): Promise<void> {
  if (!navigator.locks) return;
  if (document.hidden) await new Promise(resolve => document.addEventListener('visibilitychange', resolve, { once: true }));
  await new Promise<void>(resolve => {
    let isHeld = false;
    const hold = () => { isHeld = true; resolve(); return new Promise<void>(() => {}); };
    navigator.locks.request(lockName, { steal: true }, hold).catch(() => { resolve(); if (isHeld) whenLost(); });
  });
}
