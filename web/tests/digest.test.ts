import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Event } from '../src/lib/events.ts';
import { buildDigest } from '../src/lib/digest.ts';

const NOW = 1798425000; // Mon 28 Dec 2026, 08:00 IST
const HOUR = 3600;
const SITE = 'https://example.com/';
const ev = (id: string, o: Partial<Event> = {}) =>
	({ id, title: `Event ${id}`, startsAt: NOW + 10 * HOUR, endsAt: null, hasTime: true, city: 'mumbai', venue: 'Hall', locality: 'Mumbai', priceMin: null, isFree: false, ...o }) as Event;
const build = (events: Event[]) => buildDigest('mumbai', events, NOW, SITE);

test('nothing today means no post', () => {
	assert.equal(build([]), null);
	assert.equal(build([ev('a', { startsAt: NOW + 30 * HOUR })]), null);
});

test('timed events come first, then date-only, then running ones', () => {
	const t = build([
		ev('run', { startsAt: NOW - 48 * HOUR, endsAt: NOW + 48 * HOUR }),
		ev('day', { startsAt: NOW - 8 * HOUR, hasTime: false }),
		ev('late', { startsAt: NOW + 12 * HOUR }),
		ev('early', { startsAt: NOW + 2 * HOUR }),
		ev('tomorrow', { startsAt: NOW + 17 * HOUR }),
	])!;
	assert.deepEqual([...t.matchAll(/>Event (\w+)</g)].map((m) => m[1]), ['early', 'late', 'day', 'run']);
	assert.match(t, /^<b>Mumbai: Monday, 28 December,? 2026<\/b>/);
	assert.match(t, /10:00 am · Hall, Mumbai/);
	assert.match(t, /Already running · Hall/);
	assert.match(t, /https:\/\/example\.com\/e\/early-event-early"/);
});

test('titles and venues are escaped', () => {
	const t = build([ev('a', { title: 'Rock & <b>Roll</b>', venue: '<i>Bar</i>' })])!;
	assert.ok(t.includes('Rock &amp; &lt;b&gt;Roll&lt;/b&gt;') && t.includes('&lt;i&gt;Bar&lt;/i&gt;'));
});

test('price is shown only when known', () => {
	const t = build([ev('a'), ev('b', { priceMin: 1499 }), ev('c', { isFree: true, priceMin: 0 })])!;
	assert.equal(t.match(/From ₹1,499/g)?.length, 1);
	assert.equal(t.match(/· Free/g)?.length, 1);
	assert.doesNotMatch(t, /paid/i);
});

test('ten events at most, within the Telegram limit', () => {
	const t = build(Array.from({ length: 25 }, (_, i) => ev(`x${i}`, { title: '😀'.repeat(100) + 'y'.repeat(100), venue: 'v'.repeat(150) })))!;
	assert.equal(t.match(/\/e\/x/g)?.length, 10);
	assert.ok(t.includes('>See all 25 events today<') && t.includes('/mumbai?when=today'));
	assert.ok(t.replace(/<[^>]+>/g, '').length < 4096);
});
