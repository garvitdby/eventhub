import assert from 'node:assert/strict';
import { test } from 'node:test';
import { organizerEdit, toFields } from '../src/lib/submission.ts';

const NOW = 1798425000; // Mon 28 Dec 2026, 08:00 IST
const ev = {
	title: '夜', sourceUrl: 'https://allevents.in/mumbai/x', startsAt: NOW + 36000, endsAt: null, hasTime: true, city: 'mumbai', locality: null,
	venue: 'Hall', category: 'music', isFree: false, priceMin: 500, description: 'One\r\nTwo  words',
};
const edit = (o: Record<string, string> = {}) => organizerEdit(ev, (k) => ({ ...toFields(ev), ...o })[k as 'title'], NOW);

test('saving an untouched form changes nothing, even with an odd scraped name', () => {
	const r = edit();
	assert.deepEqual(r.errors, {});
	assert.equal(r.changed, false);
});

test('the name, link and city are ignored', () => {
	const r = edit({ title: 'Other event', link: 'https://evil.example/', city: 'bengaluru' });
	assert.deepEqual([r.values.title, r.values.link, r.values.city, r.changed], [ev.title, ev.sourceUrl, 'mumbai', false]);
});

test('details can change, but not to a past date', () => {
	const r = edit({ venue: 'Big Hall', start: '19:30' });
	assert.deepEqual([r.errors, r.changed, r.values.venue], [{}, true, 'Big Hall']);
	assert.equal(edit({ date: '2026-12-20' }).errors.date, 'This date has passed.');
	assert.ok(edit({ venue: '' }).errors.venue);
});
