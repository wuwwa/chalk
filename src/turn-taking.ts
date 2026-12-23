const lockName = 'chalk board';

export async function holdBoard(whenLost: () => void): Promise<void> {
  if (!navigator.locks) return;
  if (document.hidden) await new Promise(resolve => document.addEventListener('visibilitychange', resolve, { once: true }));
  await new Promise<void>(resolve => {
    navigator.locks.request(lockName, { steal: true }, () => { resolve(); return new Promise<void>(() => {}); }).catch(() => { resolve(); whenLost(); });
  });
}
