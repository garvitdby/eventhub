// Places one person in a group with plain rules. No Worker imports, so `node --test` can run it.
export const POD_MAX = 6;
const AGES = ['18-20', '21-24', '25-29', '30-39', '40+'];

export interface Person {
	ageBand: string;
	interests: string[];
	answers: { energy?: string[]; size?: string[] };
}
export interface Pod {
	id: string;
	createdAt: number;
	members: (Person & { personKey: string })[];
}

export const shared = (a: string[], b: string[]) => a.filter((x) => b.includes(x));

const closeInAge = (a: Person, b: Person) => {
	const [i, j] = [a, b].map((p) => AGES.indexOf(p.ageBand));
	return i >= 0 && j >= 0 && Math.abs(i - j) <= 1;
};

function score(me: Person, pod: Pod) {
	const n = pod.members.length;
	const fit = pod.members.reduce((sum, m) => {
		const energy = me.answers.energy?.[0];
		return sum + Math.min(shared(me.interests, m.interests).length, 3) + (energy && energy === m.answers.energy?.[0] ? 0.5 : 0);
	}, 0);
	// People who asked for 2 to 4 are moved past that size only when nothing else fits.
	const crowded = n + 1 > 4 ? [me, ...pod.members].filter((p) => p.answers.size?.[0] === 'small').length : 0;
	// Fuller groups win close calls, so groups fill up instead of staying at one or two people.
	return fit / n + n * 0.25 - crowded;
}

/** Groups this person can join, best first. `avoid` holds the keys of people blocked either way. */
export function rankPods(me: Person, pods: Pod[], avoid: Set<string>): Pod[] {
	return pods
		.filter((p) => p.members.length > 0 && p.members.length < POD_MAX && p.members.every((m) => !avoid.has(m.personKey) && closeInAge(me, m)))
		.map((p) => ({ p, s: score(me, p) }))
		.sort((a, b) => b.s - a.s || a.p.createdAt - b.p.createdAt)
		.map(({ p }) => p);
}

/** A display name, or nothing if it is empty or carries contact details. */
export function cleanName(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const name = raw.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
	if (!/\p{L}/u.test(name) || [...name].length > 30) return undefined;
	if (/[@/\\<>]|www\.|\.\p{L}{2,}/iu.test(name) || (name.match(/\p{Nd}/gu)?.length ?? 0) > 4) return undefined;
	return name;
}
