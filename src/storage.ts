export type StoreName = 'board' | 'notes';
const version = 2, stores: readonly StoreName[] = ['board', 'notes'], patience = 5000;
let opened: Promise<IDBDatabase> | null = null, shelfName = 'chalk';

export function useShelf(name: string) { shelfName = name; }

export function settled<Result>(request: IDBRequest<Result>) {
  return new Promise<Result>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
}

function forget() { opened = null; }

async function open() {
  const opening = indexedDB.open(shelfName, version);
  opening.onupgradeneeded = () => {
    for (const name of stores) if (!opening.result.objectStoreNames.contains(name)) opening.result.createObjectStore(name);
  };
  const shelf = await Promise.race([
    settled(opening), new Promise<never>((_, reject) => { setTimeout(() => reject(new Error('Storage did not answer.')), patience); }),
  ]);
  shelf.onversionchange = () => { shelf.close(); forget(); };
  shelf.onclose = forget;
  return shelf;
}

function shelf() {
  opened ??= open().catch(error => { forget(); throw error; });
  return opened;
}

async function begin(name: StoreName, mode: IDBTransactionMode) {
  try { return (await shelf()).transaction(name, mode); }
  catch (error) {
    if (!(error instanceof DOMException && error.name === 'InvalidStateError')) throw error;
    forget();
    return (await shelf()).transaction(name, mode);
  }
}

export async function readAll(name: StoreName): Promise<Map<IDBValidKey, any>> {
  const store = (await begin(name, 'readonly')).objectStore(name);
  const [keys, values] = await Promise.all([settled(store.getAllKeys()), settled(store.getAll())]);
  return new Map(keys.map((key, index) => [key, values[index]]));
}

export async function change(name: StoreName, work: (store: IDBObjectStore) => void) {
  const changing = await begin(name, 'readwrite');
  work(changing.objectStore(name));
  await new Promise<void>((resolve, reject) => { changing.oncomplete = () => resolve(); changing.onabort = changing.onerror = () => reject(changing.error); });
}

export async function glimpse(name: string, store: StoreName, key: string): Promise<unknown> {
  const opening = indexedDB.open(name);
  opening.onupgradeneeded = () => opening.transaction?.abort();
  const other = await settled(opening).catch(() => null);
  if (!other) return undefined;
  other.onversionchange = () => other.close();
  try { return other.objectStoreNames.contains(store) ? await settled(other.transaction(store, 'readonly').objectStore(store).get(key)) : undefined; }
  finally { other.close(); }
}
