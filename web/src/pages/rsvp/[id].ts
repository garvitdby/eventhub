import type { APIRoute } from 'astro';
import { getEvent, isOver } from '../../lib/events';
import { leaveGroup } from '../../lib/groups';
import { underLimit } from '../../lib/guard';
import { isRsvp, removeRsvp, setRsvp } from '../../lib/rsvp';
import { eventPath } from '../../lib/site';
import { nowSec } from '../../lib/time';

/** Set or remove the signed-in user's RSVP, then return to the event. */
export const POST: APIRoute = async ({ params, request, locals, redirect }) => {
	const id = params.id ?? '';
	const ev = /^[a-f0-9]{8,32}$/.test(id) ? await getEvent(id) : undefined;
	if (!ev) return new Response('Event not found', { status: 404 });
	const { user } = locals;
	if (!user) return redirect(`/login?next=${encodeURIComponent(eventPath(ev))}`, 303);
	const status = (await request.formData()).get('status');
	if (status !== 'none' && !isRsvp(status)) return new Response('Bad request', { status: 400 });
	// Counted per event, so saving several events in a row is fine.
	if (!(await underLimit(request, `rsvp:${ev.id}`, user.id))) return new Response('Too many changes. Wait a minute, then go back and try again.', { status: 429 });
	// Groups are only for people who are going.
	if (status !== 'going') await leaveGroup(user.id, ev.id);
	if (status === 'none') await removeRsvp(user.id, ev.id);
	else if (!isOver(ev, nowSec())) await setRsvp(user.id, ev.id, status);
	return redirect(`${eventPath(ev)}#rsvp`, 303);
};
