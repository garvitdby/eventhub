// Pure quiz definition and validation. The .ts import lets `node --test` run it.
// Option ids are stored and read by the recommender: never reuse or rename one. Bump QUIZ_VERSION when questions change.
import { CATEGORIES, CITIES, CITY_SLUGS } from './site.ts';

export const QUIZ_VERSION = 1;

interface Question {
	label: string;
	/** Name in the account summary. */
	short: string;
	options: Record<string, string>;
	required?: boolean;
	many?: boolean;
}

const { other: _, ...interests } = CATEGORIES;

export const QUESTIONS = {
	city: { label: 'Which city are you in?', short: 'City', required: true, options: Object.fromEntries(CITY_SLUGS.map((c) => [c, CITIES[c].name])) },
	age: { label: 'How old are you?', short: 'Age', required: true, options: { '18-20': '18 to 20', '21-24': '21 to 24', '25-29': '25 to 29', '30-39': '30 to 39', '40+': '40 or older' } },
	intent: { label: 'What are you here for?', short: 'Here for', required: true, options: { friends: 'Making friends', networking: 'Professional networking' } },
	interests: { label: 'What kinds of events do you like?', short: 'Interests', many: true, options: interests },
	energy: { label: 'What kind of event suits you?', short: 'Energy', options: { chill: 'Chill', balanced: 'Somewhere in between', loud: 'Loud and lively' } },
	social: { label: 'How are you around new people?', short: 'Social style', options: { introvert: 'I take time to open up', ambivert: 'It depends on the day', extrovert: 'I start the conversation' } },
	budget: { label: 'What do you usually spend on a ticket?', short: 'Budget', options: { free: 'Free events only', 'under-500': 'Up to ₹500', 'under-1500': 'Up to ₹1,500', any: 'Any price' } },
	days: { label: 'When do you go out?', short: 'Days', options: { weekdays: 'Weekdays', weekends: 'Weekends', both: 'Any day' } },
	company: { label: 'How do you like to go?', short: 'Going', options: { solo: 'On my own', group: 'With a group', both: 'Either way' } },
	size: { label: 'What group size do you prefer?', short: 'Group size', options: { small: '2 to 4 people', medium: '5 to 8 people', large: '9 or more' } },
} satisfies Record<string, Question>;

export type QuestionId = keyof typeof QUESTIONS;
export const QUIZ = Object.entries(QUESTIONS) as [QuestionId, Question][];
export type Answers = Partial<Record<QuestionId, string[]>>;
export type QuizErrors = Partial<Record<QuestionId, string>>;

/** Keep only known options. A skipped question is left out. */
export function readAnswers(getAll: (k: string) => unknown[]): { answers: Answers; errors: QuizErrors } {
	const answers: Answers = {};
	const errors: QuizErrors = {};
	for (const [id, q] of QUIZ) {
		const sent = getAll(id);
		const picked = Object.keys(q.options).filter((o) => sent.includes(o));
		if (picked.length && (q.many || picked.length === 1)) answers[id] = picked;
		else if (q.required) errors[id] = 'Choose one option.';
	}
	return { answers, errors };
}
