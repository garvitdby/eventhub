import type { APIRoute } from 'astro';
import { exportUser } from '../../lib/session';

export const GET: APIRoute = async ({ locals, redirect }) => {
	if (!locals.user) return redirect('/login?next=/account', 303);
	return new Response(JSON.stringify(await exportUser(locals.user), null, 2), {
		headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="eventhub-data.json"' },
	});
};
