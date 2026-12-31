import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './src/worker.ts' with { type: 'cf-worker' };

const D1_ID = '7c08e72c-94bf-45f8-bb1a-e19f65550a65'; // not a secret

export default defineConfig({
	worker: {
		name: 'eventhub',
		compatibilityDate: '2026-12-17',
		compatibilityFlags: ['global_fetch_strictly_public'],
		entrypoint,
		env: {
			ASSETS: bindings.assets(),
			DB: bindings.d1({ name: 'eventhub-db', id: D1_ID }),
			SITE_NAME: bindings.text('EventHub'),
			// Cloudflare Web Analytics site token (public, free). Empty = no beacon.
			CF_BEACON_TOKEN: bindings.text('82947f8620a5446a900f7ea79c6051f8'),
			// Turnstile site key (public). Empty = forms stay closed.
			TURNSTILE_SITE_KEY: bindings.text('0x4AAAAAAG844t9R9PmrqXcw'),
			TURNSTILE_SECRET: bindings.secret(),
			ADMIN_SUB: bindings.secret(), // Google account ID of the admin
			GOOGLE_CLIENT_ID: bindings.secret(),
			GOOGLE_CLIENT_SECRET: bindings.secret(),
			TELEGRAM_BOT_TOKEN: bindings.secret(),
			TELEGRAM_ADMIN_CHAT: bindings.secret(), // the admin's private chat with the bot, for queue alerts
			GITHUB_DISPATCH_TOKEN: bindings.secret(), // starts the scrape job; Actions permission on this repo only
			VAPID_KEY: bindings.secret(), // signs circle notifications; made by scripts/vapid.mjs, never replace it
			FORM_LIMIT: bindings.rateLimit({ namespace: '1001', simple: { limit: 5, period: 60 } }),
			CHAT_LIMIT: bindings.rateLimit({ namespace: '1002', simple: { limit: 15, period: 60 } }),
		},
		// UTC. src/worker.ts matches these exact strings; the dev server can't load a file shared with this config.
		triggers: [triggers.scheduled({ schedule: '30 2 * * *' }), triggers.scheduled({ schedule: '47 1,7,13,19 * * *' }), triggers.scheduled({ schedule: '45 2-15 * * *' })],
		domains: ['eventhub.garvitdubey.me'],
		observability: { enabled: true },
	},
});
