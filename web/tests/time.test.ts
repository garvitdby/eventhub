import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupIN } from '../src/lib/site.ts';
import { clock, longDate, month, weekday } from '../src/lib/time.ts';

test('dates read the same as Intl in en-IN', () => {
	const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...o });
	const [wd, mo, long, time] = [f({ weekday: 'short' }), f({ month: 'short' }), f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), f({ hour: 'numeric', minute: '2-digit', hour12: true })];
	// 2026 to 2028, with a leap year. The odd step reaches every hour and minute.
	for (let t = 1767205800; t < 1767205800 + 3 * 366 * 86400; t += 163 * 60) {
		const d = new Date(t * 1000);
		assert.equal(weekday(t), wd.format(d));
		assert.equal(month(t), mo.format(d));
		assert.equal(longDate(t), long.format(d));
		assert.equal(clock(t), time.format(d).replace(/\s/g, ' ').toLowerCase());
	}
});

test('numbers are grouped the Indian way', () => {
	for (const n of [0, 7, 99, 499, 999, 1000, 1499, 12500, 99999, 100000, 125000, 12345678]) assert.equal(groupIN(n), n.toLocaleString('en-IN'));
});
