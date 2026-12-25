// Google sign-in: authorization code flow with PKCE. No Worker imports, so node can test it.
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export interface Flow {
	state: string;
	nonce: string;
	verifier: string;
	next: string;
}
export interface GoogleUser {
	sub: string;
	email: string;
	name: string;
}

const base64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export const newFlow = (next: string): Flow => ({ state: randomToken(), nonce: randomToken(), verifier: randomToken(), next });

export async function authUrl(flow: Flow, clientId: string, redirectUri: string) {
	return `${AUTH_URL}?${new URLSearchParams({
		client_id: clientId,
		redirect_uri: redirectUri,
		response_type: 'code',
		scope: 'openid email profile',
		state: flow.state,
		nonce: flow.nonce,
		code_challenge: base64url(await sha256(flow.verifier)),
		code_challenge_method: 'S256',
		prompt: 'select_account',
	})}`;
}

/**
 * Check an ID token's claims. The signature is not checked, which Google allows only because the token
 * comes straight from its token endpoint over HTTPS. Never call this with a token from anywhere else.
 */
export function readIdToken(token: string, expect: { clientId: string; nonce: string; now: number }): GoogleUser {
	const bytes = Uint8Array.from(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
	const c = JSON.parse(new TextDecoder().decode(bytes));
	if (!ISSUERS.includes(c.iss)) throw new Error('id token: wrong issuer');
	if (c.aud !== expect.clientId) throw new Error('id token: wrong audience');
	if (!(c.exp > expect.now)) throw new Error('id token: expired');
	if (!c.nonce || c.nonce !== expect.nonce) throw new Error('id token: wrong nonce');
	if (typeof c.sub !== 'string' || !c.sub) throw new Error('id token: no subject');
	if (typeof c.email !== 'string' || !c.email || c.email_verified !== true) throw new Error('id token: email not verified');
	return { sub: c.sub, email: c.email, name: typeof c.name === 'string' && c.name ? c.name : c.email.split('@')[0] };
}

export async function exchange(
	code: string,
	flow: Flow,
	o: { clientId: string; clientSecret: string; redirectUri: string; tokenUrl: string; now: number },
): Promise<GoogleUser> {
	const r = await fetch(o.tokenUrl, {
		method: 'POST',
		body: new URLSearchParams({
			grant_type: 'authorization_code',
			code,
			client_id: o.clientId,
			client_secret: o.clientSecret,
			redirect_uri: o.redirectUri,
			code_verifier: flow.verifier,
		}),
		signal: AbortSignal.timeout(8000),
	});
	const body = (await r.json()) as { id_token?: string; error?: string };
	if (!r.ok || !body.id_token) throw new Error(`token exchange failed: ${r.status} ${body.error ?? ''}`);
	return readIdToken(body.id_token, { clientId: o.clientId, nonce: flow.nonce, now: o.now });
}

/** A path on this site to return to after sign-in, or /account for anything else. */
export function safeNext(raw: unknown): string {
	const fallback = '/account';
	if (typeof raw !== 'string' || !raw.startsWith('/') || raw.length > 500) return fallback;
	const base = 'https://site.invalid';
	let u: URL;
	try {
		u = new URL(raw, base);
	} catch {
		return fallback;
	}
	// "/.//evil.com" normalises to "//evil.com", which browsers read as another host.
	if (u.origin !== base || u.pathname.startsWith('//') || /^\/(login|logout|auth)(\/|$)/.test(u.pathname)) return fallback;
	return u.pathname + u.search;
}
