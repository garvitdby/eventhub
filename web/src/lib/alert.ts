// Pure text for the admin's Telegram alerts. The .ts import lets `node --test` run it.
import { clock } from './time.ts';

export const HOUR = 3600;
export const MAX_ALERTS = 5; // an hour for each kind, so form spam can't mute reports about people

export const ALERTS = {
	submission: { one: 'New event submission', many: 'submissions' },
	report: { one: 'New event report', many: 'event reports' },
	claim: { one: 'New organizer claim', many: 'claims' },
	person: { one: 'New report about a person', many: 'reports about people' },
} as const;
export type AlertKind = keyof typeof ALERTS;

const CHANGES = { edit: 'An organizer edited their event', takedown: 'An organizer took down their event' } as const;
export type ChangeKind = keyof typeof CHANGES;

/** The alert for a change that is already live. No hourly cap: only approved organizers can cause one, and the form limit applies. */
export const changeText = (kind: ChangeKind, eventId: string, site: string) => `${CHANGES[kind]}.\n${site.replace(/\/$/, '')}/admin/event/${eventId}`;

/** The alert for the nth item of its kind this hour, or null over the cap. Never add names or what people wrote. */
export function alertText(kind: AlertKind, nth: number, now: number, site: string): string | null {
	if (nth > MAX_ALERTS) return null;
	const { one, many } = ALERTS[kind];
	const next = (Math.floor(now / HOUR) + 1) * HOUR;
	const paused = nth === MAX_ALERTS ? `\nThat's ${nth} this hour. No more alerts about ${many} until ${clock(next)}, so check the queue.` : '';
	return `${one}.${paused}\n${site.replace(/\/$/, '')}/admin`;
}
