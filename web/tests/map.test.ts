import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cluster, isApproximate, mainArea } from '../src/lib/map.ts';

test('places that are only a city are approximate', () => {
	const at = { lat: 12.9, lng: 77.6 };
	for (const venue of [null, 'Bengaluru, India', 'New Delhi', 'Noida Delhi NCR', 'Bengaluru, Karnataka', 'Venue To Be Announced: Mumbai']) assert.ok(isApproximate({ venue, ...at }), String(venue));
	for (const venue of ['Prithvi Theatre', 'Oia: Bengaluru', 'Soho Club Delhi', 'Zorba The Buddha India', 'दिल्ली हाट']) assert.ok(!isApproximate({ venue, ...at }), venue);
});

test('a named venue on a city centre point is approximate', () => {
	assert.ok(isApproximate({ venue: 'Thoughtworks Office', lat: 28.459497, lng: 77.026642 }));
	assert.ok(!isApproximate({ venue: 'Thoughtworks Office', lat: 28.4935, lng: 77.0881 }));
});

test('near points share a pin, far ones do not, none are lost', () => {
	const p = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 10, y: 10 }, { x: 100, y: 0 }];
	assert.deepEqual(cluster(p, 44), [[0, 2], [1, 3]]);
	assert.deepEqual(cluster([], 44), []);
});

test('a few far-off venues do not widen the first view', () => {
	const p = Array.from({ length: 40 }, (_, i) => ({ lat: 19 + i / 1000, lng: 72.8 + i / 1000 }));
	const [w, s, e, n] = mainArea([...p, { lat: 25, lng: 80 }]);
	assert.ok(e < 73 && n < 20 && w >= 72.8 && s >= 19);
	assert.deepEqual(mainArea([{ lat: 19, lng: 72 }]), [72, 19, 72, 19]);
});
