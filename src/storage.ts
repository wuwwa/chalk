export type StoreName = 'board' | 'notes';
const version = 2, stores: readonly StoreName[] = ['board', 'notes'];
let opened: Promise<IDBDatabase> | null = null;

export function settled<Result>(request: IDBRequest<Result>) {
  return new Promise<Result>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
}

async function open() {
  const opening = indexedDB.open('chalk', version);
  opening.onupgradeneeded = () => {
    for (const name of stores) if (!opening.result.objectStoreNames.contains(name)) opening.result.createObjectStore(name);
  };
  const shelf = await settled(opening);
  shelf.onversionchange = () => shelf.close();
  return shelf;
}

export async function readAll(name: StoreName): Promise<Map<IDBValidKey, any>> {
  const store = (await (opened ??= open())).transaction(name).objectStore(name);
  const [keys, values] = await Promise.all([settled(store.getAllKeys()), settled(store.getAll())]);
  return new Map(keys.map((key, index) => [key, values[index]]));
}

export async function change(name: StoreName, work: (store: IDBObjectStore) => void) {
  const changing = (await (opened ??= open())).transaction(name, 'readwrite');
  work(changing.objectStore(name));
  await new Promise<void>((resolve, reject) => { changing.oncomplete = () => resolve(); changing.onabort = changing.onerror = () => reject(changing.error); });
}
