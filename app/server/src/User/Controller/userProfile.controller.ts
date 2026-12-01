import { AVATAR_MAX_UPLOAD_BYTES } from '@dinorpg/core/models/user/userProfile.js';
import { ExpectedError } from '@dinorpg/core/models/utils/expectedError.js';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { updateUserProfileSchema } from '../Schema/user.schema.js';
import { processAvatarImage } from '../Service/avatarImage.service.js';
import {
	getOwnProfileService,
	getUserProfileService,
	updateAvatarService,
	updateProfileService
} from '../Service/userProfile.service.js';

export async function getOwnProfileController(req: FastifyRequest, reply: FastifyReply) {
	const profile = await getOwnProfileService(req.user.id);
	if (!profile) return reply.code(404).send({ message: 'Profile not found' });
	reply.send(profile);
}

export async function getUserProfileController(req: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
	const { id } = req.params;
	const profile = await getUserProfileService(id);
	if (!profile) return reply.code(404).send({ message: 'User not found' });
	reply.send(profile);
}

export async function updateProfileController(req: FastifyRequest, reply: FastifyReply) {
	const parsed = updateUserProfileSchema.safeParse(req.body);
	if (!parsed.success) return reply.code(400).send(parsed.error);
	const updated = await updateProfileService(req.user.id, parsed.data);
	return reply.send({
		success: true,
		profile: updated
	});
}

export async function uploadAvatarController(req: FastifyRequest, reply: FastifyReply) {
	if (!req.isMultipart()) {
		throw new ExpectedError('avatar.invalidUpload');
	}

	let input: Buffer | undefined;
	try {
		for await (const part of req.parts({
			limits: {
				fileSize: AVATAR_MAX_UPLOAD_BYTES + 1,
				files: 1,
				fields: 1,
				parts: 2,
				fieldSize: 1024,
				headerPairs: 100
			},
			throwFileSizeLimit: true
		})) {
			if (part.type !== 'file') {
				throw new ExpectedError('avatar.invalidUpload');
			}
			const buffer = await part.toBuffer();
			if (part.file.truncated || buffer.length > AVATAR_MAX_UPLOAD_BYTES) {
				throw new ExpectedError('avatar.tooLarge', { statusCode: 413 });
			}
			if (part.fieldname !== 'avatar' || input) {
				throw new ExpectedError('avatar.invalidUpload');
			}
			input = buffer;
		}
	} catch (error) {
		if (error instanceof ExpectedError) throw error;
		if ((error as { code?: string })?.code === 'FST_REQ_FILE_TOO_LARGE') {
			throw new ExpectedError('avatar.tooLarge', { statusCode: 413 });
		}
		throw new ExpectedError('avatar.invalidUpload');
	}

	if (!input) {
		throw new ExpectedError('avatar.invalidUpload');
	}

	const output = await processAvatarImage(input);
	await updateAvatarService(req.user.id, output);
	return reply.send({ success: true });
}
