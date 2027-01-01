// Chat rules. No Worker imports, so `node --test` can run it.
export const CHAT_MIN = 3;
export const TEXT_MAX = 500;
const HOUR = 3600;
export const OPENS_BEFORE = 72 * HOUR;

export type ChatState = 'early' | 'few' | 'open' | 'closed';

/** Open from 72 hours before the event until 48 hours after it. A chat that has started stays open if people leave. */
export function chatState(ev: { startsAt: number; endsAt: number | null; hasTime: boolean }, people: number, started: boolean, now: number): ChatState {
	const end = (ev.endsAt ?? ev.startsAt) + (ev.hasTime ? 0 : 24 * HOUR);
	if (now >= end + 48 * HOUR) return 'closed';
	if (now < ev.startsAt - OPENS_BEFORE) return 'early';
	return people >= CHAT_MIN || started ? 'open' : 'few';
}

const LINK = /https?:|www\.|(?<![\p{L}\p{N}])[\p{L}\p{N}-]+\.(?:com|in|org|net|io|me|co|app|link|ly|gg|xyz|info|biz|site|online|shop|dev|ai)(?![\p{L}\p{N}])/iu;
const HANDLE = /@\s?[\p{L}\p{N}_]/u; // emails and social handles
// An email's domain is not a link, unless a path follows it.
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+(?![\p{L}\p{N}/:?#-])/gu;
const PHONE = /(?:\p{Nd}[\s().+-]*){10,}/u;
// Whole words only, so ordinary words that contain one of these are fine.
const ABUSE = /(?<![\p{L}\p{N}])(?:fuck\w*|motherfuck\w*|cunts?|sluts?|whores?|bitch(?:es)?|faggots?|niggers?|retards?|rape|rapist|chutiya\w*|madar\s?chod\w*|bhen\s?chod\w*|behen\s?chod\w*|bhosdi\w*|randi|gaandu?|kill yourself)(?![\p{L}\p{N}])/iu;

/** The cleaned message, or why it was refused. Contact details are fine in a 1:1 chat (`direct`), where both people waved. */
export function readMessage(raw: unknown, direct = false): { text: string; error?: undefined } | { text: string; error: string } {
	const text = (typeof raw === 'string' ? raw : '')
		.normalize('NFKC')
		.replace(/\r\n?/g, '\n')
		.replace(/[^\P{Cc}\n]|[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu, '')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
	if (!text) return { text, error: 'Write a message first.' };
	if (text.length > TEXT_MAX) return { text: text.slice(0, TEXT_MAX), error: `Keep it under ${TEXT_MAX} characters.` };
	if (direct) {
		if (LINK.test(text.replace(EMAIL, ' '))) return { text, error: "Links can't be sent here." };
	} else if (LINK.test(text) || HANDLE.test(text) || PHONE.test(text)) return { text, error: "Links, emails, handles and phone numbers can't be sent here." };
	if (ABUSE.test(text)) return { text, error: 'Take out the abusive word and send it again.' };
	return { text };
}
