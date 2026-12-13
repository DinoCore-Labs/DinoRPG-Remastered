import type { FastifyReply, FastifyRequest } from 'fastify';

import { loadConfig } from '../../config/config.js';
import { ACCESS_TOKEN_COOKIE, authCookieBaseOptions } from '../../config/cookie.js';
import { sendSecurityMail } from '../../Mail/Service/securityMail.service.js';
import { enqueueSecurityTask } from '../../Mail/Service/securityMailQueue.service.js';
import type { ForgotPasswordInput, ResetPasswordInput } from '../Schema/accountSecurity.schema.js';
import { requestPasswordReset, resetPassword } from '../Service/passwordRecovery.service.js';

export async function forgotPasswordController(
	req: FastifyRequest<{
		Body: ForgotPasswordInput;
	}>,
	reply: FastifyReply
) {
	reply.header('Cache-Control', 'no-store');

	if (!loadConfig().accountSecurity.enabled) {
		return reply.code(503).send({
			code: 'Security_operation_unavailable'
		});
	}
	const input = {
		...req.body
	};
	const logger = req.log;
	const queued = enqueueSecurityTask(async () => {
		try {
			const result = await requestPasswordReset(input);
			if (!result) {
				return;
			}
			await sendSecurityMail(result.email, 'resetPassword', result.language, result.token);
		} catch {
			logger.warn('[security] Password recovery request failed');
		}
	});
	if (!queued) {
		return reply.code(503).send({
			code: 'Security_operation_unavailable'
		});
	}
	return reply.code(202).send({
		success: true
	});
}

export async function resetPasswordController(
	req: FastifyRequest<{
		Body: ResetPasswordInput;
	}>,
	reply: FastifyReply
) {
	reply.header('Cache-Control', 'no-store');
	if (!loadConfig().accountSecurity.enabled) {
		return reply.code(503).send({
			code: 'Security_operation_unavailable'
		});
	}
	const result = await resetPassword(req.body);
	if (!result) {
		return reply.code(400).send({
			code: 'Security_invalid_token'
		});
	}
	void sendSecurityMail(result.email, 'passwordChanged', result.language).catch(() => {
		req.log.warn('[security] Password reset notification failed');
	});
	reply.clearCookie(ACCESS_TOKEN_COOKIE, authCookieBaseOptions);
	return reply.code(204).send();
}
