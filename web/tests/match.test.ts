import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanName, rankPods, type Person, type Pod } from '../src/lib/match.ts';

const p = (o: Partial<Person> = {}): Person => ({ ageBand: '25-29', interests: [], answers: {}, ...o });
const pod = (id: string, members: Partial<Person>[], createdAt = 0): Pod => ({ id, createdAt, members: members.map((m, i) => ({ ...p(m), personKey: `${id}${i}` })) });
const ids = (me: Person, pods: Pod[], avoid: string[] = []) => rankPods(me, pods, new Set(avoid)).map((x) => x.id);

test('full, empty and blocked groups are never offered', () => {
	const pods = [pod('full', Array(6).fill({})), pod('empty', []), pod('b', [{}, {}]), pod('ok', [{}])];
	assert.deepEqual(ids(p(), pods, ['b1']), ['ok']);
});

test('every member must be within one age band', () => {
	const pods = [pod('near', [{ ageBand: '21-24' }]), pod('mixed', [{}, { ageBand: '18-20' }]), pod('unknown', [{ ageBand: '' }])];
	assert.deepEqual(ids(p(), pods), ['near']);
	assert.deepEqual(ids(p({ ageBand: '40+' }), [pod('a', [{ ageBand: '30-39' }]), pod('b', [{}])]), ['a']);
	assert.deepEqual(ids(p({ ageBand: '' }), pods), []);
});

test('shared interests win, then fuller, then older groups', () => {
	const me = p({ interests: ['music', 'tech'] });
	assert.deepEqual(ids(me, [pod('none', [{}, {}]), pod('both', [{ interests: ['music', 'tech'] }])]), ['both', 'none']);
	assert.deepEqual(ids(p(), [pod('new', [{}], 2), pod('two', [{}, {}], 3), pod('old', [{}], 1)]), ['two', 'old', 'new']);
});

test('people who want a small group avoid big ones', () => {
	const pods = [pod('big', [{}, {}, {}, {}]), pod('small', [{}])];
	assert.deepEqual(ids(p(), pods), ['big', 'small']);
	assert.deepEqual(ids(p({ answers: { size: ['small'] } }), pods), ['small', 'big']);
});

test('display names', () => {
	assert.equal(cleanName('  Zoë   K.  '), 'Zoë K.');
	assert.equal(cleanName('आरव'), 'आरव');
	assert.equal(cleanName('A\u202Eb\n'), 'Ab');
	for (const bad of ['', '   ', '12', '<b>x', 'a@b', 'call 98765 43210', 'कॉल ९८७६५४३२१०', 'me.com', 'www.x', 'x'.repeat(31), null]) assert.equal(cleanName(bad), undefined, String(bad));
});
