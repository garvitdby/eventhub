import { defineMiddleware } from 'astro:middleware';
import { COOKIE, validSession } from './lib/admin';

export const onRequest = defineMiddleware(async (ctx, next) => {
	// Match on the resolved route, not the raw URL, so encoded paths can't slip past.
	const route = ctx.routePattern;
	if (route !== '/admin' && !route.startsWith('/admin/')) return next();

	ctx.locals.admin = await validSession(ctx.cookies.get(COOKIE)?.value);
	const res = ctx.locals.admin || route === '/admin/login' ? await next() : ctx.redirect('/admin/login', 303);
	res.headers.set('Cache-Control', 'no-store');
	res.headers.set('X-Robots-Tag', 'noindex');
	res.headers.set('X-Frame-Options', 'DENY');
	return res;
});
