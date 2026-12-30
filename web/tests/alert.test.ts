import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alertText, changeText, MAX_ALERTS } from '../src/lib/alert.ts';

const now = Date.UTC(2026, 11, 30, 6, 10) / 1000; // 11:40 IST

test('an alert has only the kind of item and the queue link', () => {
	assert.equal(alertText('person', 1, now, 'https://example.com/'), 'New report about a person.\nhttps://example.com/admin');
});

test('the last alert of the hour says when they resume, then they stop', () => {
	assert.match(alertText('claim', MAX_ALERTS, now, 'https://example.com')!, /No more alerts about claims until 12:30 pm, so check the queue\.\nhttps/);
	assert.equal(alertText('claim', MAX_ALERTS + 1, now, 'https://example.com'), null);
});

test('a change alert links to the event in the admin editor', () => {
	assert.equal(changeText('edit', 'abc123', 'https://example.com/'), 'An organizer edited their event.\nhttps://example.com/admin/event/abc123');
});
