// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  site: 'https://eventhub.garvitdubey.me',
  output: 'server',
  devToolbar: { enabled: false },
  redirects: { '/toli': '/circle' }, // the page's first name
  // Event images are hotlinked: no Cloudflare Images binding. Auth sessions live in D1: no KV session store.
  session: /** @type {any} */ (false),
  adapter: cloudflare({ imageService: 'passthrough' }),
});
