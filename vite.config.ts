import { defineConfig, loadEnv, transformWithEsbuild, type HtmlTagDescriptor, type Plugin } from 'vite';

const offlineWorker = 'src/offline.worker.ts';
const contentPolicy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' blob:", "connect-src 'self'",
  "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');

async function digestOf(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

function lockedDown(): Plugin {
  return {
    name: 'chalk-content-policy', apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: contentPolicy }, injectTo: 'head-prepend' }],
  };
}

function looksBeforeDrawing(): Plugin {
  return {
    name: 'chalk-first-look', apply: 'build',
    transformIndexHtml: { order: 'post', handler: html => html.replace('<script type="module"', '<script type="module" blocking="render"') },
  };
}

function shareAddress(site: string | undefined): Plugin {
  return {
    name: 'chalk-share-address', apply: 'build',
    transformIndexHtml(html) {
      if (!site) return html;
      const home = new URL(site.endsWith('/') ? site : `${site}/`).href;
      const address: HtmlTagDescriptor = { tag: 'meta', attrs: { property: 'og:url', content: home }, injectTo: 'head' };
      return { html: html.replace('content="./share.jpg"', `content="${home}share.jpg"`), tags: [address] };
    },
  };
}

function worksOffline(): Plugin {
  return {
    name: 'chalk-offline', apply: 'build', enforce: 'post',
    generateBundle: {
      order: 'post',
      async handler(_, bundle) {
        const page = bundle['index.html'];
        if (page?.type !== 'asset') throw new Error('The page is missing from the build.');
        const digest = await digestOf(String(page.source)), files = Object.keys(bundle).filter(file => file !== 'index.html');
        const source = await this.fs.readFile(offlineWorker, { encoding: 'utf8' });
        const { code } = await transformWithEsbuild(source, offlineWorker, {
          minify: true, sourcemap: false, format: 'iife',
          define: { buildFiles: JSON.stringify(files), buildName: JSON.stringify(digest), pageDigest: JSON.stringify(`sha256-${digest}`) },
        });
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: code });
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  server: { port: 5190, strictPort: true },
  plugins: [lockedDown(), looksBeforeDrawing(), shareAddress(loadEnv(mode, '.', 'CHALK_').CHALK_URL), worksOffline()],
}));
