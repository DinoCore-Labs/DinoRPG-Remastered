import type { SecurityLanguage } from '@dinorpg/core/models/user/accountSecurity.js';

export function getSecurityLanguage(locale: string): SecurityLanguage {
	const value = locale.toUpperCase();
	if (value === 'EN' || value === 'ES' || value === 'DE') {
		return value;
	}
	return 'FR';
}

export function readSecurityToken(hash: string): string {
	const params = new URLSearchParams(hash.replace(/^#/, ''));
	const token = params.get('token') ?? '';
	return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : '';
}

export function isNewPasswordValid(password: string): boolean {
	return password.length >= 15 && new TextEncoder().encode(password).length <= 72;
}
