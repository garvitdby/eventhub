import { defineMiddleware } from 'astro:middleware';
import { COOKIE, isAdmin, validSession } from './lib/admin';
import { currentUser } from './lib/session';

const under = (route: string, base: string) => route === base || route.startsWith(`${base}/`);

export const onRequest = defineMiddleware(async (ctx, next) => {
	// Match on the resolved route, not the raw URL, so encoded paths can't slip past.
	const route = ctx.routePattern;
	const admin = under(route, '/admin');
	if (!admin && !['/account', '/login', '/logout', '/auth'].some((r) => under(route, r))) return next();

	ctx.locals.user = await currentUser(ctx.cookies);
	// The key login stays until Google admin login is confirmed in production.
	if (admin) ctx.locals.admin = isAdmin(ctx.locals.user) || (await validSession(ctx.cookies.get(COOKIE)?.value));
	const res = admin && !ctx.locals.admin && route !== '/admin/login' ? ctx.redirect('/admin/login', 303) : await next();
	res.headers.set('Cache-Control', 'no-store');
	res.headers.set('X-Robots-Tag', 'noindex');
	res.headers.set('X-Frame-Options', 'DENY');
	return res;
});
