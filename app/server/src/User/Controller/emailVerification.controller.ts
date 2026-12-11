import type { FastifyReply, FastifyRequest } from 'fastify';

import { loadConfig } from '../../config/config.js';
import { sendSecurityMail } from '../../Mail/Service/securityMail.service.js';
import type {
	RemoveEmailInput,
	RequestEmailVerificationInput,
	VerifyEmailInput
} from '../Schema/accountSecurity.schema.js';
import {
	getAccountSecurity,
	removeVerifiedEmail,
	requestEmailVerification,
	verifyEmail
} from '../Service/emailVerification.service.js';

export async function getAccountSecurityController(req: FastifyRequest, reply: FastifyReply) {
	reply.header('Cache-Control', 'no-store');

	return reply.send(await getAccountSecurity(req.user.id));
}

export async function requestEmailVerificationController(
	req: FastifyRequest<{
		Body: RequestEmailVerificationInput;
	}>,
	reply: FastifyReply
) {
	if (!loadConfig().accountSecurity.enabled) {
		return reply.code(503).send({
			code: 'Security_operation_unavailable'
		});
	}

	const result = await requestEmailVerification(req.user.id, req.user.sessionVersion ?? 0, req.body);

	if (result) {
		try {
			await sendSecurityMail(result.email, 'verifyEmail', result.language, result.token);
		} catch {
			req.log.warn('[security] Email verification delivery failed');
		}
	}

	return reply.code(202).send({
		success: true
	});
}

export async function verifyEmailController(
	req: FastifyRequest<{
		Body: VerifyEmailInput;
	}>,
	reply: FastifyReply
) {
	if (!loadConfig().accountSecurity.enabled) {
		return reply.code(503).send({
			code: 'Security_operation_unavailable'
		});
	}

	const result = await verifyEmail(req.body.token);

	if (!result) {
		return reply.code(400).send({
			code: 'Security_invalid_token'
		});
	}

	if (result.oldEmail) {
		void sendSecurityMail(result.oldEmail, 'emailChanged', result.language).catch(() => {
			req.log.warn('[security] Email change notification failed');
		});
	}

	return reply.code(204).send();
}

export async function removeEmailController(
	req: FastifyRequest<{
		Body: RemoveEmailInput;
	}>,
	reply: FastifyReply
) {
	const result = await removeVerifiedEmail(req.user.id, req.user.sessionVersion ?? 0, req.body.password);

	if (result.oldEmail && loadConfig().accountSecurity.enabled) {
		void sendSecurityMail(result.oldEmail, 'emailChanged', result.language).catch(() => {
			req.log.warn('[security] Email removal notification failed');
		});
	}

	return reply.code(204).send();
}
