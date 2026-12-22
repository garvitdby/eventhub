import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from '@astrojs/cloudflare/entrypoints/server' with { type: 'cf-worker' };

// Local dev uses a fixed placeholder ID; production resolves the database by name.
const LOCAL_D1_ID = '00000000-0000-4000-8000-000000000001';

export default defineConfig(({ mode }) => ({
	worker: {
		name: 'eventhub',
		compatibilityDate: '2026-12-17',
		compatibilityFlags: ['global_fetch_strictly_public'],
		entrypoint,
		env: {
			ASSETS: bindings.assets(),
			DB: bindings.d1({ name: 'eventhub-db', ...(mode === 'production' ? {} : { id: LOCAL_D1_ID }) }),
			SITE_NAME: bindings.text('EventHub'),
		},
		domains: ['eventhub.garvitdubey.me'],
		observability: { enabled: true },
	},
}));
