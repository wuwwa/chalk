declare const buildFiles: readonly string[];
declare const buildName: string;
declare const pageDigest: string;

const worker = self as unknown as ServiceWorkerGlobalScope;
const page = worker.registration.scope, family = `chalk ${page} `, shelfName = family + buildName;
const addresses = new Set(buildFiles.map(file => new URL(file, page).href));
const patience = 4000;

async function stockShelf() {
  const shelf = await caches.open(shelfName);
  await shelf.addAll([new Request(page, { cache: 'reload', integrity: pageDigest }), ...addresses]);
}

async function clearOldShelves() {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith(family) && name !== shelfName).map(name => caches.delete(name)));
}

async function kept(address: string) {
  return (await caches.open(shelfName)).match(address, { ignoreVary: true });
}

function givingUp() {
  return new Promise<undefined>(resolve => setTimeout(resolve, patience));
}

async function freshPage(request: Request) {
  const fetching = fetch(request);
  const answer = await Promise.race([fetching.catch(() => undefined), givingUp()]);
  if (answer && answer.status < 500) return answer;
  return await kept(page) ?? fetching;
}

async function buildFile(request: Request) {
  return await kept(request.url) ?? fetch(request);
}

function isPage({ mode, url }: Request) {
  const { origin, pathname } = new URL(url), address = origin + pathname;
  return mode === 'navigate' && (address === page || address === `${page}index.html`);
}

worker.addEventListener('install', event => event.waitUntil(stockShelf()));
worker.addEventListener('activate', event => event.waitUntil(clearOldShelves().then(() => worker.clients.claim())));
worker.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (isPage(event.request)) event.respondWith(freshPage(event.request));
  else if (addresses.has(event.request.url)) event.respondWith(buildFile(event.request));
});
