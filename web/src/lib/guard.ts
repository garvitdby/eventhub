import { env } from 'cloudflare:workers';

/** Cloudflare's public always-pass key in dev; the real widget in production. Empty = forms closed. */
export const SITE_KEY: string = import.meta.env.DEV ? '1x00000000000000000000AA' : env.TURNSTILE_SITE_KEY;

const MAX_BODY = 32_000;

/** 5 requests a minute per purpose and user ID, or IP when signed out. The IP is only a counter key; it is never stored. */
export async function underLimit(request: Request, purpose: string, userId?: string) {
	const who = userId ?? request.headers.get('cf-connecting-ip') ?? 'local';
	return (await env.FORM_LIMIT.limit({ key: `${purpose}:${who}` })).success;
}

/** A looser limit than forms: 15 a minute, counted separately for messages and for blocks and reports. */
export const chatLimit = async (purpose: 'send' | 'safety', userId: string) => (await env.CHAT_LIMIT.limit({ key: `${purpose}:${userId}` })).success;

async function human(token: unknown) {
	if (typeof token !== 'string' || !token || !env.TURNSTILE_SECRET) return false;
	try {
		const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
			method: 'POST',
			body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token }),
			signal: AbortSignal.timeout(8000),
		});
		return ((await r.json()) as { success?: boolean }).success === true;
	} catch (e) {
		console.error('turnstile check failed', e);
		return false;
	}
}

type Guarded = { form: FormData; error?: undefined } | { form?: FormData; error: string; status: number };

/** Read a public form post, or explain why it was refused. */
export async function readPublicForm(request: Request): Promise<Guarded> {
	const size = Number(request.headers.get('content-length') ?? Number.NaN);
	if (!(size <= MAX_BODY)) return { error: 'That was too long to send. Shorten the text and try again.', status: 413 };
	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		return { error: 'The form could not be read. Try again.', status: 400 };
	}
	if (!(await underLimit(request, 'form'))) return { form, error: 'Too many attempts. Wait a minute and try again.', status: 429 };
	if (!(await human(form.get('cf-turnstile-response'))))
		return { form, error: "We couldn't confirm you're human. Complete the check above the button and try again.", status: 403 };
	return { form };
}

/** Trimmed text field capped at `max` characters. */
export const textField = (form: FormData | undefined, name: string, max: number) => {
	const v = form?.get(name);
	return typeof v === 'string' ? v.replace(/\0/g, '').trim().slice(0, max) : '';
};
