// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

/**
 * Astro's logger makes a date formatter as the Worker loads, which takes tens of ms of CPU (see src/lib/time.ts). Swap it for plain code,
 * and stop the build if any formatter is left, such as after an Astro update.
 * @type {any}
 */
const noDateFormatters = {
  name: 'no-date-formatters',
  /** @param {string} code @param {string} id */
  transform(code, id) {
    if (/astro\/dist\/core\/logger\/core\.js/.test(id)) return { code: code.replace(/new Intl\.DateTimeFormat\(\[\], \{[^}]*\}\)/, '{ format: (d) => d.toTimeString().slice(0, 8) }'), map: null };
  },
  /** @param {unknown} _ @param {Record<string, any>} bundle */
  generateBundle(_, bundle) {
    if (this.environment.config.consumer !== 'server') return;
    for (const f of Object.values(bundle)) if (f.code?.includes('Intl.DateTimeFormat(')) this.error(`${f.fileName} makes an Intl.DateTimeFormat: see noDateFormatters in astro.config.mjs`);
  },
};

export default defineConfig({
  site: 'https://eventhub.garvitdubey.me',
  output: 'server',
  vite: { plugins: [noDateFormatters] },
  devToolbar: { enabled: false },
  redirects: { '/toli': '/circle' }, // the page's first name
  // Event images are hotlinked: no Cloudflare Images binding. Auth sessions live in D1: no KV session store.
  session: /** @type {any} */ (false),
  adapter: cloudflare({ imageService: 'passthrough' }),
});
