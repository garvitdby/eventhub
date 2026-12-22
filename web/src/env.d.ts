declare namespace App {
	interface Locals {
		/** Set by middleware after the admin cookie is verified. */
		admin?: boolean;
	}
}
