import type { APIRoute } from 'astro';
import { textField, underLimit } from '../lib/guard';
import { addDevice, latestAlerts, removeDevice } from '../lib/push';
import { sessionHash } from '../lib/session';

/** What's new, for public/sw.js to show after a push. */
export const GET: APIRoute = async ({ locals }) => (locals.user ? Response.json(await latestAlerts(locals.user.id)) : new Response('Log in first.', { status: 401 }));

/** Turn circle notifications on or off for this device. Called by Notify.astro. */
export const POST: APIRoute = async ({ request, locals, cookies }) => {
	const tokenHash = await sessionHash(cookies);
	if (!locals.user || !tokenHash) return new Response('Log in first.', { status: 401 });
	const form = await request.formData();
	const action = form.get('action');
	// Turning off is never refused.
	if (action === 'off') {
		await removeDevice(tokenHash);
		return new Response(null, { status: 204 });
	}
	if (action !== 'on') return new Response('Bad request', { status: 400 });
	if (!(await underLimit(request, 'push', locals.user.id))) return new Response('Too many attempts.', { status: 429 });
	return (await addDevice(locals.user.id, tokenHash, textField(form, 'endpoint', 1001))) ? new Response(null, { status: 204 }) : new Response('Bad request', { status: 400 });
};
