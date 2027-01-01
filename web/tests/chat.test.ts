import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatState, readMessage } from '../src/lib/chat.ts';

const H = 3600;
const T = 1_800_000_000;
const ev = { startsAt: T, endsAt: T + 2 * H, hasTime: true };

test('chat opens 72 hours before and closes 48 hours after', () => {
	assert.equal(chatState(ev, 3, false, T - 72 * H - 1), 'early');
	assert.equal(chatState(ev, 3, false, T - 72 * H), 'open');
	assert.equal(chatState(ev, 3, true, T + 50 * H - 1), 'open');
	assert.equal(chatState(ev, 3, true, T + 50 * H), 'closed');
	// A date-only event lasts until the end of its day.
	assert.equal(chatState({ startsAt: T, endsAt: null, hasTime: false }, 3, true, T + 72 * H - 1), 'open');
	assert.equal(chatState({ startsAt: T, endsAt: null, hasTime: false }, 3, true, T + 72 * H), 'closed');
});

test('chat needs three people to start, not to continue', () => {
	assert.equal(chatState(ev, 2, false, T), 'few');
	assert.equal(chatState(ev, 2, true, T), 'open');
});

test('ordinary messages pass', () => {
	for (const ok of ['Meet at gate 2 at 7:30?', 'Doors 19:00-22:30 on 30/12/2026', 'I am 5.5 km away. In ten minutes.', 'Tickets were ₹1,499', 'मैं पहुँच गया', 'Scunthorpe grape', 'See you there...me too', 'a\nb'])
		assert.equal(readMessage(ok).error, undefined, ok);
	assert.equal(readMessage('  hi\u202E \r\n\r\n\r\n\r\nthere ').text, 'hi \n\nthere');
});

test('contact details, abuse, empty and long messages are refused', () => {
	for (const bad of ['', '  \n ', 'http://x', 'www.foo', 'go to wa.me/91', 'site.com', 'a@b.c', 'insta @zoe', '98765 43210', '+91-98765-43210', '९८७६५४३२१०', '９８７６５４３２１０', '9\u200B876543210', 'fuck off', 'x'.repeat(501), undefined])
		assert.ok(readMessage(bad).error, String(bad));
});

test('a 1:1 chat allows contact details, but not links or abuse', () => {
	for (const ok of ['98765 43210', '+91-98765-43210', 'zoe.k@gmail.com', 'Mail zoe@mail.co.in.', 'insta @zoe'])
		assert.equal(readMessage(ok, true).error, undefined, ok);
	for (const bad of ['http://x', 'site.com', 'wa.me/919876543210', 'x@evil.com/phish', 'zoe@gmail.com or site.com', 'https://a@evil.com', 'fuck off', '', 'x'.repeat(501)])
		assert.ok(readMessage(bad, true).error, bad);
});
