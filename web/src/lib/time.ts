// All times are unix seconds. All cities are in IST, which has no DST.
const IST = 19800;
export const DAY = 86400;

export const nowSec = () => Math.floor(Date.now() / 1000);
export const istDayStart = (t: number) => Math.floor((t + IST) / DAY) * DAY - IST;
const ist = (t: number) => new Date((t + IST) * 1000); // read it with the getUTC methods
const istWeekday = (t: number) => ist(t).getUTCDay(); // 0 = Sunday
export const isWeekend = (t: number) => istWeekday(t) % 6 === 0;

// No Intl here: the first formatter takes tens of ms of CPU, and a request gets 10. tests/time.test.ts checks these against Intl.
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = MONTHS.map((m) => (m === 'September' ? 'Sept' : m.slice(0, 3)));

export const weekday = (t: number) => DAYS[istWeekday(t)].slice(0, 3);
export const month = (t: number) => SHORT[ist(t).getUTCMonth()];
export const dayNum = (t: number) => ist(t).getUTCDate();
export const longDate = (t: number) => `${DAYS[istWeekday(t)]}, ${dayNum(t)} ${MONTHS[ist(t).getUTCMonth()]} ${ist(t).getUTCFullYear()}`;
export function clock(t: number) {
	const h = ist(t).getUTCHours();
	return `${h % 12 || 12}:${String(ist(t).getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

export function relativeDay(day: number, now: number) {
	const diff = Math.round((day - istDayStart(now)) / DAY);
	return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : weekday(day);
}

/** "Fri 2 Jan, 7:00 pm", or only the time where the date is shown elsewhere. Null = nothing to say. */
export function eventWhen(e: { startsAt: number; endsAt: number | null; hasTime: boolean }, now: number, dated = true) {
	if (e.startsAt < istDayStart(now)) return e.endsAt ? `Until ${dayNum(e.endsAt)} ${month(e.endsAt)}` : 'Now on';
	const time = e.hasTime ? clock(e.startsAt) : null;
	return dated ? [`${weekday(e.startsAt)} ${dayNum(e.startsAt)} ${month(e.startsAt)}`, time].filter(Boolean).join(', ') : time;
}

/** ISO 8601 in IST; date-only listings get a plain date. */
export function isoIST(t: number, hasTime: boolean) {
	const s = ist(t).toISOString();
	return hasTime ? `${s.slice(0, 19)}+05:30` : s.slice(0, 10);
}

export const WHEN = { today: 'Today', tonight: 'Tonight', weekend: 'This weekend', week: 'Next 7 days' } as const;
export type When = keyof typeof WHEN;
export const isWhen = (s: string | null): s is When => !!s && Object.hasOwn(WHEN, s);

/** [from, to) start-time window for a filter. Tonight is 5 pm to 4 am. */
export function whenWindow(when: When, now: number): [number, number] {
	const today = istDayStart(now);
	switch (when) {
		case 'today':
			return [today, today + DAY];
		case 'tonight':
			return [today + 17 * 3600, today + 28 * 3600];
		case 'week':
			return [today, today + 7 * DAY];
		case 'weekend': {
			const dow = istWeekday(now);
			const sat = dow === 0 ? today - DAY : today + (6 - dow) * DAY;
			return [sat, sat + 2 * DAY];
		}
	}
}
