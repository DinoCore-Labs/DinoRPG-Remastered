import { prisma } from '../../prisma.js';

export const ACCOUNT_SECURITY_CLEANUP_JOB_KEY = 'account-security-cleanup';

export const ACCOUNT_SECURITY_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

export async function accountSecurityCleanupJob() {
	const now = new Date();
	await prisma.$transaction([
		prisma.userSecurityToken.deleteMany({
			where: {
				expiresAt: {
					lte: now
				}
			}
		}),
		prisma.securityRateLimit.deleteMany({
			where: {
				expiresAt: {
					lte: now
				}
			}
		})
	]);
}
