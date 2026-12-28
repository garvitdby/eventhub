import { eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { QUIZ_VERSION, type Answers } from './quiz';
import { nowSec } from './time';

const { profiles } = schema;
export type Profile = typeof profiles.$inferSelect;

export async function getProfile(userId: string): Promise<Profile | undefined> {
	const [row] = await db().select().from(profiles).where(eq(profiles.userId, userId)).limit(1);
	return row;
}

/** Save answers that passed readAnswers() without errors. */
export async function saveProfile(userId: string, { city, age, intent, interests = [], ...answers }: Answers) {
	const row = { city: city![0], ageBand: age![0], intent: intent![0], interests, answers, quizVersion: QUIZ_VERSION, updatedAt: nowSec() };
	await db().insert(profiles).values({ userId, ...row }).onConflictDoUpdate({ target: profiles.userId, set: row });
}

export const clearProfile = (userId: string) => db().delete(profiles).where(eq(profiles.userId, userId));

/** Stored profile back to quiz answers. */
export const toAnswers = (p: Profile): Answers => ({ city: [p.city], age: [p.ageBand], intent: [p.intent], interests: p.interests, ...p.answers });
