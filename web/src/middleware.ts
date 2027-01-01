import { defineMiddleware } from 'astro:middleware';
import { isAdmin } from './lib/admin';
import { currentUser } from './lib/session';

const under = (route: string, base: string) => route === base || route.startsWith(`${base}/`);

export const onRequest = defineMiddleware(async (ctx, next) => {
	// Match on the resolved route, not the raw URL, so encoded paths can't slip past.
	const route = ctx.routePattern;
	const admin = under(route, '/admin');
	// Event pages and /circle are public but show the visitor's own RSVP and groups.
	if (under(route, '/e') || under(route, '/rsvp') || under(route, '/circle')) {
		ctx.locals.user = await currentUser(ctx.cookies);
		return next();
	}
	if (!admin && !['/account', '/for-you', '/group', '/chat', '/push', '/login', '/logout', '/auth'].some((r) => under(route, r))) return next();

	ctx.locals.user = await currentUser(ctx.cookies);
	if (admin) ctx.locals.admin = isAdmin(ctx.locals.user);
	const res = admin && !ctx.locals.admin && route !== '/admin/login' ? ctx.redirect('/admin/login', 303) : await next();
	res.headers.set('Cache-Control', 'no-store');
	res.headers.set('X-Robots-Tag', 'noindex');
	res.headers.set('X-Frame-Options', 'DENY');
	return res;
});
