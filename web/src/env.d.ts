declare namespace App {
	interface Locals {
		/** Set by middleware on /admin routes for the admin's Google account. */
		admin?: boolean;
		/** Signed-in user, set by middleware on account, For you, login, admin, event and RSVP routes only. */
		user?: import('./lib/session').User;
	}
}
