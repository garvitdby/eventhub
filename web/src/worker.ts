import { handle } from '@astrojs/cloudflare/handler';
import { sendDigests } from './lib/telegram';

export default {
	fetch: handle,
	scheduled: () => sendDigests(),
} satisfies ExportedHandler<Env>;
