import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import bcrypt from 'bcrypt';
import { FastifyReply, FastifyRequest } from 'fastify';

import { GameLogType } from '../../../../prisma/index.js';
import { ACCESS_TOKEN_COOKIE, authCookieOptions } from '../../config/cookie.js';
import gameConfig from '../../config/game.config.js';
import { safeCreateGameLog } from '../../Gamelog/Controller/gamelog.controller.js';
import { addItemToInventory } from '../../Inventory/Controller/addItem.controller.js';
import { prisma } from '../../prisma.js';
import { CreateUserInput } from '../Schema/user.schema.js';
import { enforceSignupLimits } from '../Service/signupLimiter.service.js';

export const SALT_ROUNDS = 10;

export async function createUser(
	req: FastifyRequest<{
		Body: CreateUserInput;
	}>,
	reply: FastifyReply
) {
	const { password, name, gameRulesVersion } = req.body;
	try {
		if (!req.deviceId) return reply.code(400).send({ message: 'Missing_device_cookie' });
		// Hash before taking locks on the monthly counters.
		const hash = await bcrypt.hash(password, SALT_ROUNDS);
		const { user, token } = await prisma.$transaction(async tx => {
			await enforceSignupLimits(req, tx);
			// Let the unique index arbitrate simultaneous registrations of the same name.
			const [user] = await tx.user.createManyAndReturn({
				data: [{ password: hash, name, gameRulesAcceptedVersion: gameRulesVersion, gameRulesAcceptedAt: new Date() }],
				skipDuplicates: true,
				select: { id: true, name: true, role: true, gameRulesAcceptedVersion: true, sessionVersion: true }
			});
			if (!user) throw new ExpectedError('User already exists with this name', { statusCode: 401 });
			const userId = user.id;
			await tx.userWallet.createMany({
				data: [
					{ userId, type: 'GOLD', amount: gameConfig.general.initialMoney },
					{ userId, type: 'TREASURE_TICKET', amount: gameConfig.general.initialTreasureTicket },
					{ userId, type: 'DEMON_TICKET', amount: 0 }
				]
			});
			await tx.ranking.create({ data: { userId } });
			await tx.userProfile.create({ data: { userId, language: null } });
			for (const starterItem of gameConfig.general.starterPack) {
				await addItemToInventory(userId, starterItem.itemId, starterItem.quantity, tx);
			}
			await tx.userScenario.create({ data: { userId, scenarioKey: 'tutorial', progression: 0 } });
			return { user, token: req.jwt.sign(user, { expiresIn: '7d' }) };
		});
		safeCreateGameLog(
			{
				type: GameLogType.PlayerCreated,
				userId: user.id,
				userNameSnapshot: user.name,
				metadata: {
					ip: req.ip,
					userAgent: req.headers['user-agent'] ?? null,
					deviceId: req.deviceId
				}
			},
			req.log
		);

		reply.setCookie(ACCESS_TOKEN_COOKIE, token, authCookieOptions);
		return reply.code(201).send({ id: user.id, name: user.name });
	} catch (error) {
		if (error instanceof ExpectedError) return reply.code(error.statusCode ?? 400).send({ message: error.message });
		req.log.error({ err: error }, 'Account creation failed');
		return reply.code(500).send({ message: 'Internal Server Error' });
	}
}
