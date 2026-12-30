import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildStats, LATE, type ClickCount, type EventCount } from '../src/lib/stats.ts';

const AT = 1798425000;
const ev = (o: Partial<EventCount> = {}): EventCount => ({ city: 'mumbai', source: 'luma', category: 'tech', n: 1, seen: AT, ...o });
const click = (id: string, o: Partial<ClickCount> = {}): ClickCount => ({ id, title: `Event ${id}`, city: 'mumbai', source: 'luma', n: 1, open: true, ...o });
const build = (events: EventCount[], clicks: ClickCount[] = []) => buildStats({ events, clicks, at: AT });

test('adds up events and clicks by city, source and category', () => {
	const s = build([ev({ n: 3 }), ev({ n: 2, category: 'music', source: 'meetup' }), ev({ n: 4, city: 'bengaluru', category: 'music' })], [click('a', { n: 5 }), click('b', { n: 2, city: 'bengaluru', source: 'meetup' })]);
	assert.equal(s.events, 9);
	assert.equal(s.clicks, 7);
	const city = (slug: string) => s.cities.find((c) => c.slug === slug)!;
	assert.deepEqual([city('mumbai').events, city('mumbai').clicks, city('bengaluru').events, city('hyderabad').events], [5, 5, 4, 0]);
	assert.deepEqual(s.sources.map((r) => [r.name, r.events, r.clicks]), [['Luma', 7, 5], ['Meetup', 2, 2], ['AllEvents', 0, 0]]);
	assert.deepEqual(s.categories.map((c) => [c.name, c.events]), [['Music', 6], ['Tech', 3]]);
});

test('a scraper is late after two missed runs or with nothing listed', () => {
	const s = build([ev({ seen: AT - LATE - 1 }), ev({ source: 'meetup', seen: AT - LATE }), ev({ source: 'meetup', seen: null }), ev({ source: 'community', seen: AT - 9 * LATE })]);
	assert.deepEqual(s.sources.map((r) => [r.name, r.late]), [['Luma', true], ['Meetup', false], ['AllEvents', true], ['Submitted by people', false]]);
	assert.equal(s.sources[2].seen, null);
});

test('the top list has ten open events, but totals keep the ended ones', () => {
	const s = build([], [click('over', { n: 99, open: false }), ...Array.from({ length: 12 }, (_, i) => click(`e${i}`, { n: i + 1 }))]);
	assert.equal(s.top.length, 10);
	assert.deepEqual(s.top[0], { title: 'Event e11', path: '/e/e11-event-e11', city: 'Mumbai', clicks: 12 });
	assert.equal(s.clicks, 99 + 78);
});
