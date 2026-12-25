import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { exchange, safeNext, TOKEN_URL } from '../../lib/google';
import { underLimit } from '../../lib/guard';
import { signIn, takeFlow } from '../../lib/session';
import { nowSec } from '../../lib/time';

// Tests point this at a fake Google. The branch is compiled out of production builds.
const tokenUrl = import.meta.env.DEV ? (import.meta.env.GOOGLE_TOKEN_URL ?? TOKEN_URL) : TOKEN_URL;

export const GET: APIRoute = async ({ url, site, cookies, request, redirect }) => {
	const flow = takeFlow(cookies);
	const fail = (why: string) => redirect(`/login?error=${why}`, 303);
	if (!flow || url.searchParams.get('state') !== flow.state) return fail('expired');
	if (url.searchParams.get('error') === 'access_denied') return fail('cancelled');
	const code = url.searchParams.get('code');
	if (!code || !(await underLimit(request, 'callback'))) return fail('failed');
	try {
		const origin = import.meta.env.DEV ? url.origin : site!.origin;
		const user = await exchange(code, flow, {
			clientId: env.GOOGLE_CLIENT_ID,
			clientSecret: env.GOOGLE_CLIENT_SECRET,
			redirectUri: `${origin}/auth/callback`,
			tokenUrl,
			now: nowSec(),
		});
		await signIn(cookies, user);
	} catch (e) {
		console.error('sign-in failed', e);
		return fail('failed');
	}
	return redirect(safeNext(flow.next), 303);
};
