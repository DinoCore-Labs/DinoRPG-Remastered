import { describe, expect, it } from 'vitest';

import {
	EMAIL_VERIFICATION_TTL_MS,
	generateSecurityToken,
	hashSecurityToken,
	PASSWORD_RESET_TTL_MS
} from '../../src/User/Service/securityToken.service.js';

describe('security tokens', () => {
	it('generates a cryptographically random token', () => {
		const { token } = generateSecurityToken();
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
	});

	it('stores a SHA-256 hash instead of the raw token', () => {
		const { token, tokenHash } = generateSecurityToken();
		expect(tokenHash).not.toBe(token);
		expect(tokenHash).toHaveLength(64);
		expect(hashSecurityToken(token)).toBe(tokenHash);
	});

	it('generates different tokens', () => {
		const first = generateSecurityToken();
		const second = generateSecurityToken();
		expect(first.token).not.toBe(second.token);
		expect(first.tokenHash).not.toBe(second.tokenHash);
	});

	it('expires reset tokens after 30 minutes', () => {
		expect(PASSWORD_RESET_TTL_MS).toBe(1_800_000);
	});

	it('expires verification tokens after 24 hours', () => {
		expect(EMAIL_VERIFICATION_TTL_MS).toBe(86_400_000);
	});
});
