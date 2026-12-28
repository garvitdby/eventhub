import { env } from 'cloudflare:workers';
import type { User } from './session';

/** The one Google account that may moderate. An unset ADMIN_SUB matches nobody. */
export const isAdmin = (user: User | undefined) => !!env.ADMIN_SUB && user?.googleSub === env.ADMIN_SUB;
