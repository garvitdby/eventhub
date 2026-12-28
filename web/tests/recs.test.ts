import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recommend } from '../src/lib/recs.ts';

const NOW = 1798443000; // Mon 28 Dec 2026, 13:00 IST
const DAY = 86400;
const ev = (id: string, category: string, o = {}) => ({ id, category, startsAt: NOW + 3 * DAY, priceMin: null as number | null, isFree: false, ...o });
const ids = (r: { event: { id: string } }[]) => r.map((x) => x.event.id);

test('liked categories come first and say why', () => {
	const r = recommend([ev('a', 'tech'), ev('b', 'music')], { interests: ['music'] }, [], NOW);
	assert.deepEqual(ids(r), ['b', 'a']);
	assert.equal(r[0].reason, 'Because you like Music');
	assert.equal(r[1].reason, undefined);
});

test('marked events teach a category and are not suggested again', () => {
	const r = recommend([ev('a', 'tech'), ev('b', 'comedy'), ev('c', 'comedy')], {}, [{ status: 'going', event: { id: 'c', category: 'comedy' } }], NOW);
	assert.deepEqual(ids(r), ['b', 'a']);
	assert.equal(r[0].reason, 'Like events you marked: Comedy');
});

test('budget counts only when the price is known', () => {
	const r = recommend([ev('dear', 'art', { priceMin: 900 }), ev('unknown', 'film'), ev('cheap', 'food', { priceMin: 400 })], { budget: ['under-500'] }, [], NOW);
	assert.deepEqual(ids(r), ['cheap', 'unknown', 'dear']);
	assert.deepEqual(ids(recommend([ev('dear', 'art', { priceMin: 900 }), ev('free', 'film', { isFree: true })], { budget: ['free'] }, [], NOW)), ['free', 'dear']);
});

test('day preference uses the IST weekday', () => {
	const fri = 1798828200 - 60; // Fri 1 Jan 2027, 23:59 IST
	const list = [ev('fri', 'art', { startsAt: fri }), ev('sat', 'film', { startsAt: fri + 60 })];
	assert.deepEqual(ids(recommend(list, { days: ['weekends'] }, [], NOW)), ['sat', 'fri']);
	assert.deepEqual(ids(recommend(list, { days: ['weekdays'] }, [], NOW)), ['fri', 'sat']);
});

test('one category cannot fill the page, and sooner wins ties', () => {
	const many = [...Array(40)].map((_, i) => ev(`m${i}`, 'music', { startsAt: NOW + (i + 1) * 3600 }));
	const r = recommend([...many, ev('t', 'tech')], { interests: ['music'] }, [], NOW, 20);
	assert.equal(r.length, 20);
	assert.equal(r[0].event.id, 'm0');
	assert.ok(ids(r).includes('t'));
	assert.deepEqual(recommend([], {}, [], NOW), []);
});
