declare namespace App {
	interface Locals {
		/** Set by middleware after the admin cookie is verified. */
		admin?: boolean;
		/** Signed-in user, set by middleware on account and login routes only. */
		user?: import('./lib/session').User;
	}
}
