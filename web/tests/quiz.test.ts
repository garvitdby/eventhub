import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUIZ, readAnswers } from '../src/lib/quiz.ts';

const read = (o: Record<string, string[]>) => readAnswers((k) => o[k] ?? []);
const base = { city: ['bengaluru'], age: ['25-29'], intent: ['friends'] };

test('only city, age and intent are required', () => {
	assert.deepEqual(read(base), { answers: base, errors: {} });
	assert.deepEqual(Object.keys(read({}).errors), ['city', 'age', 'intent']);
});

test('every option is accepted', () => {
	for (const [id, q] of QUIZ) for (const o of Object.keys(q.options)) assert.deepEqual(read({ ...base, [id]: [o] }).answers[id], [o]);
});

test('unknown, repeated and skipped values are dropped', () => {
	assert.deepEqual(read({ ...base, energy: [''], budget: ['x'], days: ['weekdays', 'weekends'], interests: ['tech', 'nope', 'music', 'tech'] }), {
		answers: { ...base, interests: ['tech', 'music'] },
		errors: {},
	});
	assert.ok(read({ ...base, city: ['constructor'] }).errors.city);
	assert.ok(read({ ...base, age: ['under-18'] }).errors.age);
});
