export type SecurityLanguage = 'FR' | 'EN' | 'ES' | 'DE';

export interface AccountSecurity {
	enabled: boolean;
	email: string | null;
	emailVerifiedAt: string | null;
	pendingEmail: string | null;
	pendingEmailExpiresAt: string | null;
}
