import { handle } from '@astrojs/cloudflare/handler';
import { alertOpenChats } from './lib/push';
import { startScrape } from './lib/scrape';
import { sendDigests } from './lib/telegram';

// Same strings as in cloudflare.config.ts (tests/crons.test.ts checks). Times are UTC.
const DIGEST_CRON = '30 2 * * *'; // 08:00 IST
const SCRAPE_CRON = '47 1,7,13,19 * * *'; // 07:17, 13:17, 19:17 and 01:17 IST; the first one feeds the digest
const CHAT_CRON = '45 2-15 * * *'; // hourly from 08:15 to 21:15 IST, so nobody is woken up

export default {
	fetch: handle,
	async scheduled({ cron }) {
		if (cron === DIGEST_CRON) await sendDigests();
		else if (cron === SCRAPE_CRON) await startScrape();
		else if (cron === CHAT_CRON) await alertOpenChats();
		else console.warn(`cron: nothing to run for "${cron}"`);
	},
} satisfies ExportedHandler<Env>;
