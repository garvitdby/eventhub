// Picks events for one user with plain rules. The .ts imports let `node --test` run it.
import type { Answers } from './quiz.ts';
import { CATEGORIES } from './site.ts';
import { DAY, isWeekend, istDayStart } from './time.ts';

interface Candidate {
	id: string;
	category: string;
	startsAt: number;
	priceMin: number | null;
	isFree: boolean;
}
type Marked = { status: 'going' | 'interested' | 'saved'; event: { id: string; category: string } };

const MARK = { going: 1, interested: 0.75, saved: 0.5 };
const BUDGET: Record<string, number> = { free: 0, 'under-500': 500, 'under-1500': 1500 };
/** Each pick from a category makes the next one from it worth less, so one category can't fill the page. */
const REPEAT = 0.4;

export function recommend<T extends Candidate>(events: T[], answers: Answers, marked: Marked[], now: number, limit = 30): { event: T; reason?: string }[] {
	const likes = new Set(answers.interests);
	const history: Record<string, number> = {};
	for (const m of marked) if (m.event.category !== 'other') history[m.event.category] = (history[m.event.category] ?? 0) + MARK[m.status];
	const seen = new Set(marked.map((m) => m.event.id));
	const budget = BUDGET[answers.budget?.[0] ?? ''];
	const days = answers.days?.[0];
	const today = istDayStart(now);

	const pool = events
		.filter((e) => !seen.has(e.id))
		.map((event) => {
			const liked = likes.has(event.category);
			const past = Math.min(history[event.category] ?? 0, 2);
			let score = (liked ? 3 : 0) + past;
			// An unknown price or an event already running says nothing either way.
			const price = event.isFree ? 0 : event.priceMin;
			if (budget != null && price != null) score += price <= budget ? 1 : -2;
			if ((days === 'weekends' || days === 'weekdays') && event.startsAt >= today) score += isWeekend(event.startsAt) === (days === 'weekends') ? 1 : -1;
			score += Math.max(0, 1 - Math.max(0, event.startsAt - now) / (21 * DAY));
			const name = CATEGORIES[event.category];
			const reason = liked ? `Because you like ${name}` : past ? `Like events you marked: ${name}` : undefined;
			return { event, score, reason };
		});

	const picks: { event: T; reason?: string }[] = [];
	const used: Record<string, number> = {};
	while (picks.length < limit && pool.length) {
		const worth = (p: (typeof pool)[number]) => p.score - REPEAT * (used[p.event.category] ?? 0);
		let best = 0;
		for (let i = 1; i < pool.length; i++) if (worth(pool[i]) > worth(pool[best])) best = i;
		const [{ event, reason }] = pool.splice(best, 1);
		used[event.category] = (used[event.category] ?? 0) + 1;
		picks.push({ event, reason });
	}
	return picks;
}
