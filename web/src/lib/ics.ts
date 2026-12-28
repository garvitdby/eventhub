// One-event iCalendar file (RFC 5545). The .ts import lets `node --test` run it.
import { DAY, isoIST } from './time.ts';

const text = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[;,]/g, '\\$&').replace(/[\0-\x1f\x7f]/g, '');
const utc = (t: number) => `${new Date(t * 1000).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
const date = (t: number) => isoIST(t, false).replace(/-/g, '');

/** Lines may not exceed 75 bytes; a continuation starts with a space. Never splits a character. */
function fold(line: string) {
	const enc = new TextEncoder();
	let out = '';
	let size = 0;
	for (const ch of line) {
		const n = enc.encode(ch).length;
		if (size + n > 75) {
			out += '\r\n ';
			size = 1;
		}
		out += ch;
		size += n;
	}
	return out;
}

export function ics(e: { id: string; title: string; startsAt: number; endsAt: number | null; hasTime: boolean; updatedAt: number }, o: { url: string; where: string; source: string }) {
	const note = e.hasTime ? '' : `Check the start time on ${o.source}.\n`;
	const when = e.hasTime
		? [`DTSTART:${utc(e.startsAt)}`, ...(e.endsAt ? [`DTEND:${utc(e.endsAt)}`] : [])]
		: // An all-day end date is exclusive.
			[`DTSTART;VALUE=DATE:${date(e.startsAt)}`, `DTEND;VALUE=DATE:${date((e.endsAt ?? e.startsAt) + DAY)}`];
	return [
		'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//EventHub//Events//EN', 'BEGIN:VEVENT',
		`UID:${e.id}@${new URL(o.url).hostname}`,
		`DTSTAMP:${utc(e.updatedAt)}`,
		...when,
		`SUMMARY:${text(e.title)}`,
		`LOCATION:${text(o.where)}`,
		`DESCRIPTION:${text(`${note}Details: ${o.url}`)}`,
		`URL:${o.url}`,
		'END:VEVENT', 'END:VCALENDAR',
	].map((l) => `${fold(l)}\r\n`).join('');
}
