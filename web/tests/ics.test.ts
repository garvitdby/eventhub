import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ics } from '../src/lib/ics.ts';

const ev = { id: 'abc12345', title: 'Rock, Roll; more\\', startsAt: 1797933600, endsAt: 1797942600, hasTime: true, updatedAt: 1797840000 };
const o = { url: 'https://example.com/e/abc12345-rock', where: 'Hall 1, Delhi', source: 'Luma' };
const lines = (s: string) => s.replace(/\r\n /g, '').split('\r\n');

test('a timed event uses UTC and escapes text', () => {
	const l = lines(ics(ev, o));
	for (const want of ['UID:abc12345@example.com', 'DTSTART:20261222T100000Z', 'DTEND:20261222T123000Z', 'SUMMARY:Rock\\, Roll\\; more\\\\', 'LOCATION:Hall 1\\, Delhi'])
		assert.ok(l.includes(want), want);
	assert.ok(!ics({ ...ev, endsAt: null }, o).includes('DTEND'));
});

test('a date-only event is all day in IST with an exclusive end', () => {
	const day = { ...ev, hasTime: false, startsAt: 1797877800, endsAt: null }; // 22 Dec 00:00 IST
	const l = lines(ics(day, o));
	assert.ok(l.includes('DTSTART;VALUE=DATE:20261222') && l.includes('DTEND;VALUE=DATE:20261223'));
	assert.ok(l.some((x) => x.startsWith('DESCRIPTION:Check the start time on Luma.\\nDetails')));
	assert.ok(lines(ics({ ...day, endsAt: day.startsAt + 2 * 86400 }, o)).includes('DTEND;VALUE=DATE:20261225'));
});

test('long and hostile titles stay valid', () => {
	const title = `${'संगीत 🎵 '.repeat(30)}\r\nATTENDEE:x`;
	const out = ics({ ...ev, title }, o);
	for (const l of out.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l);
	assert.ok(!lines(out).some((l) => l.startsWith('ATTENDEE')));
	assert.ok(lines(out).some((l) => l.includes('संगीत 🎵 '.repeat(30).trim())));
});
