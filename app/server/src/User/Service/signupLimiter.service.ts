import { isIP } from 'node:net';

import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import type { FastifyRequest } from 'fastify';

import type { Prisma } from '../../../../prisma/index.js';
import { joinTransaction } from '../../transaction.js';
import { addDays, endOfMonthUTC, getClientIp, hmacToken, monthKeyUTC } from '../../utils/signupLimits.js';

async function purgeExpired(tx: Prisma.TransactionClient, now: Date) {
	// nettoyage opportuniste (léger)
	await tx.signupDeviceMonthCounter.deleteMany({ where: { expiresAt: { lt: now } } });
	await tx.signupIpMonthCounter.deleteMany({ where: { expiresAt: { lt: now } } });
}

export async function enforceSignupLimits(req: FastifyRequest, transaction?: Prisma.TransactionClient) {
	const deviceId = req.deviceId;
	if (!deviceId) throw new ExpectedError('Missing_device_cookie', { statusCode: 400 });
	const ip = getClientIp(req);
	if (!ip || !isIP(ip)) throw new ExpectedError('Invalid_client_ip', { statusCode: 400 });

	const MAX_DEVICE = Number(process.env.MAX_ACCOUNTS_PER_DEVICE_PER_MONTH ?? 2);
	const MAX_IP = Number(process.env.MAX_ACCOUNTS_PER_IP_PER_MONTH ?? 3);
	const GRACE_DAYS = Number(process.env.SIGNUP_COUNTER_GRACE_DAYS ?? 7);

	const deviceSecret = process.env.DEVICE_TOKEN_SECRET;
	const ipSecret = process.env.IP_TOKEN_SECRET;

	if (!deviceSecret) throw new Error('Missing DEVICE_TOKEN_SECRET');
	if (!ipSecret) throw new Error('Missing IP_TOKEN_SECRET');

	const now = new Date();
	const monthKey = monthKeyUTC(now);
	const expiresAt = addDays(endOfMonthUTC(now), GRACE_DAYS);

	const deviceToken = hmacToken(deviceSecret, deviceId);
	const ipToken = hmacToken(ipSecret, ip);
	if (!Number.isSafeInteger(MAX_DEVICE) || MAX_DEVICE < 0 || !Number.isSafeInteger(MAX_IP) || MAX_IP < 0) {
		throw new Error('Invalid monthly signup limits');
	}

	// Les deux quotas sont réservés ensemble. Un refus réseau ne consomme pas le quota du navigateur.
	await joinTransaction(transaction, async tx => {
		await purgeExpired(tx, now);
		const device = await tx.signupDeviceMonthCounter.upsert({
			where: { monthKey_deviceToken: { monthKey, deviceToken } },
			create: { monthKey, deviceToken, count: 1, expiresAt },
			update: { count: { increment: 1 }, expiresAt },
			select: { count: true }
		});
		if (device.count > MAX_DEVICE) {
			throw new ExpectedError('Too_many_accounts_created_from_this_device_this_month', { statusCode: 429 });
		}

		const network = await tx.signupIpMonthCounter.upsert({
			where: { monthKey_ipToken: { monthKey, ipToken } },
			create: { monthKey, ipToken, count: 1, expiresAt },
			update: { count: { increment: 1 }, expiresAt },
			select: { count: true }
		});
		if (network.count > MAX_IP) {
			throw new ExpectedError('Too_many_accounts_created_from_this_network_this_month', { statusCode: 429 });
		}
	});
}

export function isLimitError(e: any): e is ExpectedError {
	return e && typeof e.statusCode === 'number';
}
