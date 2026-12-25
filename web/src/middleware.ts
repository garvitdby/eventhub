import { defineMiddleware } from 'astro:middleware';
import { COOKIE, validSession } from './lib/admin';
import { currentUser } from './lib/session';

const under = (route: string, base: string) => route === base || route.startsWith(`${base}/`);

export const onRequest = defineMiddleware(async (ctx, next) => {
	// Match on the resolved route, not the raw URL, so encoded paths can't slip past.
	const route = ctx.routePattern;
	const admin = under(route, '/admin');
	if (!admin && !['/account', '/login', '/logout', '/auth'].some((r) => under(route, r))) return next();

	let res: Response;
	if (admin) {
		ctx.locals.admin = await validSession(ctx.cookies.get(COOKIE)?.value);
		res = ctx.locals.admin || route === '/admin/login' ? await next() : ctx.redirect('/admin/login', 303);
	} else {
		ctx.locals.user = await currentUser(ctx.cookies);
		res = await next();
	}
	res.headers.set('Cache-Control', 'no-store');
	res.headers.set('X-Robots-Tag', 'noindex');
	res.headers.set('X-Frame-Options', 'DENY');
	return res;
});
