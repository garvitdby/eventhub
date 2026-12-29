import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildEvent, parseDate, parseLink, readFields, toFields, validate, type Fields } from '../src/lib/submission.ts';

const NOW = 1797840000; // 2026-12-21 IST
const base: Fields = {
	title: "Rock'n'Roll Night — 2nd Edition!", link: 'https://lu.ma/abc123/?ref=x', date: '2026-12-22', endDate: '', start: '15:30', end: '18:00',
	city: 'bengaluru', locality: 'bangalore', venue: 'Autonomize AI', category: 'music', priceType: 'free', price: '', description: '',
};

// Expected values are also asserted against normalize.py in scrapers/tests/test_pipeline.py.
test('id and dedupe key match the Python scraper', async () => {
	const e = await buildEvent(base);
	assert.equal(e.sourceUrl, 'https://luma.com/abc123');
	assert.equal(e.id, 'b39c0e4ac84a84fa');
	assert.equal(e.dedupeKey, 'bengaluru|2026-12-22|rock n roll night 2nd edition');
	assert.equal(e.startsAt, 1797933600);
	assert.equal(e.locality, 'Bengaluru');
});

test('new cities are accepted and old names are normalized', async () => {
	const f = { ...base, city: 'mumbai', locality: 'bombay' };
	assert.deepEqual(validate(f, NOW), {});
	const e = await buildEvent(f);
	assert.equal(e.locality, 'Mumbai');
	assert.equal(e.dedupeKey, 'mumbai|2026-12-22|rock n roll night 2nd edition');
	assert.deepEqual(validate({ ...base, city: 'hyderabad', locality: '' }, NOW), {});
});

test('valid fields pass and round-trip through the editor', async () => {
	assert.deepEqual(validate(base, NOW), {});
	for (const f of [
		base,
		{ ...base, start: '22:00', end: '02:00' },
		{ ...base, start: '', end: '', endDate: '2026-12-24' },
		{ ...base, priceType: 'paid', price: '499' },
	]) {
		const e = await buildEvent(f);
		const again = toFields(e);
		assert.deepEqual(validate(again, NOW), {});
		assert.deepEqual(await buildEvent(again), e);
	}
});

test('end time before start means past midnight', async () => {
	const e = await buildEvent({ ...base, start: '22:00', end: '02:00' });
	assert.equal(e.endsAt! - e.startsAt, 4 * 3600);
});

test('date-only event is valid on its own day only', () => {
	const f = { ...base, start: '', end: '' };
	assert.deepEqual(validate(f, parseDate('2026-12-22')! + 20 * 3600), {});
	assert.ok(validate(f, parseDate('2026-12-22')! + 86401).date);
});

test('bad input is rejected', () => {
	const bad: [Partial<Fields>, keyof Fields][] = [
		[{ title: '' }, 'title'],
		[{ title: '🎉🎉🎉🎉' }, 'title'],
		[{ link: 'javascript:alert(1)' }, 'link'],
		[{ link: 'data:text/html,x' }, 'link'],
		[{ link: 'https://user:pw@evil.com/' }, 'link'],
		[{ date: '2026-02-30' }, 'date'],
		[{ date: '2020-01-01' }, 'date'],
		[{ date: '2029-01-01' }, 'date'],
		[{ endDate: '2026-12-20' }, 'endDate'],
		[{ start: '25:00' }, 'start'],
		[{ start: '' }, 'start'],
		[{ city: 'pune' }, 'city'],
		[{ category: 'constructor' }, 'category'],
		[{ priceType: 'paid', price: '-5' }, 'price'],
		[{ priceType: '' }, 'priceType'],
		[{ description: 'x'.repeat(2001) }, 'description'],
	];
	for (const [change, field] of bad) assert.ok(validate({ ...base, ...change }, NOW)[field], JSON.stringify(change).slice(0, 80));
});

test('community links keep their query, lose the fragment', () => {
	assert.deepEqual(parseLink('https://forms.example.com/e?id=5#top'), { source: 'community', sourceUrl: 'https://forms.example.com/e?id=5' });
	assert.equal(parseLink('https://notluma.com/x')!.source, 'community');
});

test('readFields ignores files and trims', () => {
	const f = readFields((k) => (k === 'title' ? '  A \n B ' : k === 'venue' ? { file: 1 } : null));
	assert.equal(f.title, 'A B');
	assert.equal(f.venue, '');
});
