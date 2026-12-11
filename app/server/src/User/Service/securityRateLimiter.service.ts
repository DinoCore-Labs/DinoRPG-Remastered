import { createHmac } from 'node:crypto';

import { loadConfig } from '../../config/config.js';
import { prisma } from '../../prisma.js';

export async function consumeSecurityRateLimit(
	scope: string,
	identifier: string,
	maxRequests: number,
	windowMs: number
): Promise<boolean> {
	const secret = loadConfig().accountSecurity.rateLimitSecret;
	if (secret.length < 32) {
		return false;
	}
	const now = Date.now();
	const windowStart = Math.floor(now / windowMs) * windowMs;
	const key = createHmac('sha256', secret)
		.update(JSON.stringify([scope, identifier, windowStart]))
		.digest('hex');
	const expiresAt = new Date(windowStart + windowMs);
	const result = await prisma.$queryRaw<{ count: number }[]>`
		INSERT INTO "SecurityRateLimit"
			("key", "count", "expiresAt")
		VALUES
			(${key}, 1, ${expiresAt})
		ON CONFLICT ("key")
		DO UPDATE SET
			"count" = "SecurityRateLimit"."count" + 1
		WHERE
			"SecurityRateLimit"."count" < ${maxRequests}
		RETURNING "count"
	`;
	return result.length > 0;
}
