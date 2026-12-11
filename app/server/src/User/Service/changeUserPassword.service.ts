import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import bcrypt from 'bcrypt';
import { FastifyReply, FastifyRequest } from 'fastify';

import { loadConfig } from '../../config/config.js';
import { ACCESS_TOKEN_COOKIE, authCookieBaseOptions } from '../../config/cookie.js';
import { sendSecurityMail } from '../../Mail/Service/securityMail.service.js';
import { prisma } from '../../prisma.js';
import { SALT_ROUNDS } from '../Controller/createUser.controller.js';
import { ChangeUserPasswordInput } from '../Schema/user.schema.js';
import { lockSecurityUser, replaceUserPassword } from './accountSecurityTransaction.service.js';

export async function changeUserPassword(
	request: FastifyRequest<{
		Body: ChangeUserPasswordInput;
	}>,
	reply: FastifyReply
) {
	const userId = request.user.id;
	const { oldPassword, newPassword } = request.body;
	const result = await prisma.$transaction(async tx => {
		const user = await lockSecurityUser(tx, userId);
		if (!user || user.sessionVersion !== (request.user.sessionVersion ?? 0)) {
			throw new ExpectedError('Invalid_credentials', {
				statusCode: 401
			});
		}
		const isValid = await bcrypt.compare(oldPassword, user.password);
		if (!isValid) {
			throw new ExpectedError('Ancien mot de passe incorrect');
		}
		const hashedPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);
		await replaceUserPassword(tx, userId, hashedPassword);
		return {
			email: user.email,
			language: user.profile?.language
		};
	});
	if (result.email && loadConfig().accountSecurity.enabled) {
		void sendSecurityMail(result.email, 'passwordChanged', result.language).catch(() => {
			request.log.warn('[security] Password change notification failed');
		});
	}
	reply.clearCookie(ACCESS_TOKEN_COOKIE, authCookieBaseOptions);
	return reply.status(204).send();
}
